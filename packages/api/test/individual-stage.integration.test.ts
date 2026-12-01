/**
 * RN-19 — fase em outro modo de jogo, contra um Postgres de verdade (`TEST_DATABASE_URL`).
 * Squads jogam Battle Royale (3 por kill, 5 pelo Booyah); os 2 melhores avançam e os JOGADORES deles disputam,
 * no mesmo campeonato, uma fase individual. Confere prévia sem gravar, ids estáveis, vagas e listas intactas,
 * tabela por jogador e pódio com um jogador.
 */
import { AdvancePreview, Bracket, Podium, Registration, Standings, StageConfig } from '@nova/schemas';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { BR_TB, createHarness, type Harness } from './fixtures/arena';
import { z } from 'zod';

const url = process.env.TEST_DATABASE_URL;
const RULES = [
  { type: 'PER_UNIT', stat: 'kills', points: 3 },
  { type: 'TABLE', stat: 'placement', table: { '1': 5 } },
];

describe.skipIf(!url)('fase individual a partir de squads (Postgres)', { timeout: 90_000 }, () => {
  let h: Harness;

  const bracketOf = async (stageId: string) => Bracket.parse((await h.call('dono', `/stages/${stageId}/bracket`)).data);
  async function playLobbies(stageId: string, kills: (index: number) => number): Promise<void> {
    for (const m of (await bracketOf(stageId)).matches.filter((x) => x.kind === 'LOBBY')) {
      const res = await h.call('dono', `/matches/${m.id}/result`, { method: 'PUT', body: { entries: m.participants.map((p, i) => ({ registrationId: p.registrationId as string, placement: i + 1, kills: kills(i) })) } });
      expect(res.status, res.detail).toBe(200);
    }
  }

  beforeAll(async () => {
    h = await createHarness(url as string, 'in');
    await h.user('dono', ['ORGANIZER', 'PARTICIPANT']);
    for (let i = 1; i <= 15; i += 1) await h.user(`p${i}`, ['PARTICIPANT']);
  }, 120_000);
  afterAll(async () => {
    await h.db.$disconnect();
  });

  it('da abertura ao fim: a tabela pontua a cada queda lançada (sem esperar a fase acabar) e o início do campeonato muda o status', async () => {
    const game = await h.db.game.create({
      data: {
        slug: `in-live-${Date.now().toString(36)}`,
        name: 'Jogo ao vivo',
        icon: '🔥',
        modes: { create: { name: 'Squad', teamSize: 4, matchType: 'BATTLE_ROYALE', maxLobbySize: 12 } },
        scoringModels: { create: { name: 'FF 3/5', matchType: 'BATTLE_ROYALE', rules: RULES as never, tiebreakers: BR_TB as never, isDefault: true } },
      },
      include: { modes: true, scoringModels: true },
    });
    const t = await h.db.tournament.create({
      data: {
        slug: `in-live-${Date.now().toString(36)}-t`,
        name: 'Copa ao vivo',
        gameId: game.id,
        gameModeId: game.modes[0]?.id as string,
        ownerId: h.id('dono'),
        status: 'REGISTRATION_CLOSED',
        participantType: 'SOLO',
        maxParticipants: 12,
        checkInConfig: { enabled: false, opensMinutesBefore: 30, closesMinutesBefore: 10, requireAllMembers: false },
      },
    });
    const stage = await h.db.stage.create({
      data: { tournamentId: t.id, order: 1, name: 'Quedas', format: 'BATTLE_ROYALE', scoringModelId: game.scoringModels[0]?.id as string, config: StageConfig.parse({ drops: 3, lobbySize: 12 }) as never, tiebreakers: BR_TB as never, seeding: 'RANDOM' },
    });
    await h.register(t.id, ['A', 'B', 'C', 'D'].map((name) => ({ name: `Squad ${name}` })));

    // Antes de gerar a chave, a tabela ainda não tem partidas jogadas.
    expect((await h.call('dono', `/stages/${stage.id}/generate`, { method: 'POST', body: { seeding: 'RANDOM', seed: 'live' } })).status).toBe(200);
    // Prévia: o campeonato ainda não começou.
    expect(((await h.call('dono', `/organizer/tournaments/${t.id}`)).data as { status: string }).status).toBe('REGISTRATION_CLOSED');
    expect((await h.call('dono', `/stages/${stage.id}/confirm`, { method: 'POST' })).status).toBe(200);
    // Confirmar a chave inicia o campeonato.
    expect(((await h.call('dono', `/organizer/tournaments/${t.id}`)).data as { status: string }).status).toBe('IN_PROGRESS');

    const standings = async () => Standings.parse((await h.call(null, `/stages/${stage.id}/standings`)).data);
    const before = await standings();
    expect(before.overall.every((r) => r.points === 0 && r.played === 0)).toBe(true);

    const drops = (await bracketOf(stage.id)).matches.filter((m) => m.kind === 'LOBBY').sort((a, b) => a.round - b.round || a.position - b.position);
    expect(drops).toHaveLength(3);
    const total = new Map<string, number>();
    for (const [index, drop] of drops.entries()) {
      // Cada vaga recebe 4 - i kills e a colocação i + 1 (a vaga 1 é Booyah).
      const entries = drop.participants.map((p, i) => ({ registrationId: p.registrationId as string, placement: i + 1, kills: 4 - i }));
      expect((await h.call('dono', `/matches/${drop.id}/result`, { method: 'PUT', body: { entries } })).status).toBe(200);
      for (const [i, p] of drop.participants.entries()) total.set(p.registrationId as string, (total.get(p.registrationId as string) ?? 0) + (4 - i) * 3 + (i === 0 ? 5 : 0));

      // A tabela já reflete a queda que acabou de ser lançada (nada de esperar as outras).
      const table = await standings();
      expect(table.overall.every((r) => r.played === index + 1), `queda ${index + 1}`).toBe(true);
      for (const row of table.overall) expect(row.points, `${row.name} após a queda ${index + 1}`).toBe(total.get(row.registrationId) ?? 0);
      // A ordem é por pontos, do maior para o menor.
      const pts = table.overall.map((r) => r.points);
      expect(pts).toEqual([...pts].sort((a, b) => b - a));
    }
    // Corrigir um resultado já lançado (com o motivo) recalcula a tabela na hora: a 3ª queda passa a ser de ponta-cabeça.
    const fix = drops[2] as (typeof drops)[number];
    const swapped = [...fix.participants].reverse().map((p, i) => ({ registrationId: p.registrationId as string, placement: i + 1, kills: 4 - i }));
    const redo = await h.call('dono', `/matches/${fix.id}/result`, { method: 'PUT', body: { entries: swapped, correctionReason: 'Resultado lançado de ponta-cabeça' } });
    expect(redo.status, redo.detail).toBe(200);
    const corrected = new Map<string, number>();
    for (const [index, drop] of drops.entries()) {
      const entries = index === 2 ? swapped : drop.participants.map((p, i) => ({ registrationId: p.registrationId as string, placement: i + 1, kills: 4 - i }));
      for (const [i, e] of entries.entries()) corrected.set(e.registrationId, (corrected.get(e.registrationId) ?? 0) + e.kills * 3 + (i === 0 ? 5 : 0));
    }
    for (const row of (await standings()).overall) expect(row.points, `${row.name} após a correção`).toBe(corrected.get(row.registrationId));
  });

  it('squads classificados viram jogadores: prévia sem gravar, avanço grava, tabela e pódio por jogador', async () => {
    const game = await h.db.game.create({
      data: {
        slug: `in-${Date.now().toString(36)}`,
        name: 'Jogo individual',
        icon: '🔥',
        modes: { create: [{ name: 'Squad', teamSize: 4, matchType: 'BATTLE_ROYALE', maxLobbySize: 12 }, { name: 'Solo', teamSize: 1, matchType: 'BATTLE_ROYALE', maxLobbySize: 48 }] },
        scoringModels: { create: { name: 'FF 3/5', matchType: 'BATTLE_ROYALE', rules: RULES as never, tiebreakers: BR_TB as never, isDefault: true } },
      },
      include: { modes: true, scoringModels: true },
    });
    const squadMode = game.modes.find((m) => m.name === 'Squad') as (typeof game.modes)[number];
    const soloMode = game.modes.find((m) => m.name === 'Solo') as (typeof game.modes)[number];
    const model = game.scoringModels[0]?.id as string;

    const t = await h.db.tournament.create({
      data: {
        slug: `in-${Date.now().toString(36)}-t`,
        name: 'Copa Individual',
        gameId: game.id,
        gameModeId: squadMode.id,
        ownerId: h.id('dono'),
        status: 'REGISTRATION_CLOSED',
        participantType: 'TEAM',
        maxParticipants: 12,
        checkInConfig: { enabled: false, opensMinutesBefore: 30, closesMinutesBefore: 10, requireAllMembers: false },
      },
    });
    const stage1 = await h.db.stage.create({
      data: { tournamentId: t.id, order: 1, name: 'Squads em BR', format: 'BATTLE_ROYALE', scoringModelId: model, config: StageConfig.parse({ drops: 2, lobbySize: 12 }) as never, qualification: { type: 'TOP_N_OVERALL', n: 2, repechage: 0 }, tiebreakers: BR_TB as never, seeding: 'RANDOM' },
    });
    const stage2 = await h.db.stage.create({
      data: { tournamentId: t.id, order: 2, name: 'Final individual', format: 'BATTLE_ROYALE', scoringModelId: model, config: StageConfig.parse({ drops: 2, lobbySize: 12, gameModeId: soloMode.id }) as never, tiebreakers: BR_TB as never, seeding: 'RANKED' },
    });

    // 4 squads: o primeiro tem 3 jogadores com conta + 1 convidado; os outros, 4 com conta (p4..p15). Uma reserva no 1º squad.
    const squads: { name: string; users: string[]; guests: string[]; sub?: string }[] = [
      { name: 'Alfa', users: ['p1', 'p2', 'p3'], guests: ['Convidado Zé'], sub: 'p13' },
      { name: 'Beta', users: ['p4', 'p5', 'p6', 'p7'], guests: [] },
      { name: 'Gama', users: ['p8', 'p9', 'p10', 'p11'], guests: [] },
      { name: 'Delta', users: ['p12', 'p14', 'p15'], guests: ['Convidada Lu'] },
    ];
    const regIds: string[] = [];
    for (const [i, s] of squads.entries()) {
      const team = await h.db.team.create({ data: { name: s.name, tag: `T${i}${Date.now().toString(36).slice(-2)}`.slice(0, 5).toUpperCase(), captainId: h.id(s.users[0] as string) } });
      const reg = await h.db.registration.create({ data: { tournamentId: t.id, teamId: team.id, status: 'CONFIRMED', createdAt: new Date(Date.now() + i) } });
      for (const [k, u] of s.users.entries()) await h.db.registrationMember.create({ data: { registrationId: reg.id, tournamentId: t.id, userId: h.id(u), confirmedAt: new Date(), isCaptain: k === 0 } });
      if (s.sub) await h.db.registrationMember.create({ data: { registrationId: reg.id, tournamentId: t.id, userId: h.id(s.sub), confirmedAt: new Date(), isSub: true } });
      for (const g of s.guests) await h.db.registrationGuest.create({ data: { registrationId: reg.id, tournamentId: t.id, name: g } });
      regIds.push(reg.id);
    }

    expect((await h.call('dono', `/stages/${stage1.id}/generate`, { method: 'POST', body: { seeding: 'RANDOM', seed: 'in-1' } })).status).toBe(200);
    expect((await h.call('dono', `/stages/${stage1.id}/confirm`, { method: 'POST' })).status).toBe(200);
    // 4 squads numa sala: o 1º colocado da lista (vaga 1) vence e faz mais kills.
    await playLobbies(stage1.id, (i) => 8 - i);

    // Prévia: 2 squads classificados, 8 jogadores na fase seguinte e NADA gravado ainda.
    const preview = AdvancePreview.parse((await h.call('dono', `/stages/${stage1.id}/advance`)).data);
    expect(preview.qualified).toHaveLength(2);
    expect(preview.eliminated).toHaveLength(2);
    expect(preview.next.entrants).toHaveLength(8);
    expect(preview.next.entrants.every((e) => /\(.+\)$/.test(e.name))).toBe(true);
    expect(await h.db.registration.count({ where: { tournamentId: t.id, status: 'STAGE_ENTRANT' } })).toBe(0);
    // Reserva não joga a fase individual; o convidado sem conta joga.
    expect(preview.next.entrants.some((e) => e.name.includes('Convidado Zé') || e.name.includes('Convidada Lu'))).toBe(true);

    // Avançar grava os jogadores da fase com os MESMOS ids da prévia.
    const advanced = await h.call('dono', `/stages/${stage1.id}/advance`, { method: 'POST' });
    expect(advanced.status, advanced.detail).toBe(200);
    const stored = await h.db.registration.findMany({ where: { tournamentId: t.id, status: 'STAGE_ENTRANT' }, select: { id: true, parentRegistrationId: true, userId: true } });
    expect(stored).toHaveLength(8);
    expect(new Set(stored.map((r) => r.id))).toEqual(new Set(preview.next.entrants.map((e) => e.registrationId)));
    expect(stored.every((r) => r.parentRegistrationId !== null && regIds.includes(r.parentRegistrationId))).toBe(true);

    // Inscrições do campeonato intactas: só os 4 squads, sem vagas ocupadas a mais e sem aparecer na lista.
    const listed = z.array(Registration).parse((await h.call('dono', `/tournaments/${t.id}/registrations`)).data);
    expect(listed).toHaveLength(4);
    expect(listed.every((r) => r.teamId !== null)).toBe(true);
    expect((await h.call('dono', `/tournaments/${t.id}`)).data).toMatchObject({ takenSlots: 4 });

    // Fase individual: confirma, joga duas quedas; a tabela é por jogador e os pontos saem do motor (3 por kill + 5).
    expect((await h.call('dono', `/stages/${stage2.id}/confirm`, { method: 'POST' })).status).toBe(200);
    await playLobbies(stage2.id, (i) => 4 - Math.min(i, 3));
    const table = Standings.parse((await h.call(null, `/stages/${stage2.id}/standings`)).data);
    expect(table.overall).toHaveLength(8);
    const first = table.overall[0];
    // Vaga 1: 4 kills + Booyah em cada queda = 2 × (4 × 3 + 5) = 34.
    expect(first?.points).toBe(34);
    expect(first?.booyahs).toBe(2);

    // Pódio com um jogador.
    const finish = await h.call('dono', `/tournaments/${t.id}/finish`, { method: 'POST', body: { first: first?.registrationId, second: table.overall[1]?.registrationId, third: null } });
    expect(finish.status, finish.detail).toBe(200);
    expect(Podium.parse(finish.data).places[0]?.name).toBe(first?.name);
  });
  it('avanço refeito: a fase seguinte vira semifinal (MD1) e final (MD3) em Contra Squad 4v4 e os jogadores solo saem', async () => {
    const game = await h.db.game.create({
      data: {
        slug: `in-redo-${Date.now().toString(36)}`,
        name: 'Jogo refeito',
        icon: '🔥',
        modes: {
          create: [
            { name: 'Squad', teamSize: 4, matchType: 'BATTLE_ROYALE', maxLobbySize: 12 },
            { name: 'Solo', teamSize: 1, matchType: 'BATTLE_ROYALE', maxLobbySize: 48 },
            { name: 'Contra Squad 4v4', teamSize: 4, maxSubs: 1, matchType: 'TEAM_VS_TEAM' },
          ],
        },
        scoringModels: {
          create: [
            { name: 'FF 3/5', matchType: 'BATTLE_ROYALE', rules: RULES as never, tiebreakers: BR_TB as never, isDefault: true },
            { name: 'CS vitória 3', matchType: 'TEAM_VS_TEAM', rules: [{ type: 'OUTCOME', win: 3, draw: 0, loss: 0 }] as never, tiebreakers: ['points', 'wins', 'scoreDiff', 'headToHead', 'draw'] as never, isDefault: true },
          ],
        },
      },
      include: { modes: true, scoringModels: true },
    });
    const mode = (name: string) => game.modes.find((m) => m.name === name) as (typeof game.modes)[number];
    const model = (matchType: string) => game.scoringModels.find((m) => m.matchType === matchType) as (typeof game.scoringModels)[number];

    const t = await h.db.tournament.create({
      data: {
        slug: `in-redo-${Date.now().toString(36)}-t`,
        name: 'Copa refeita',
        gameId: game.id,
        gameModeId: mode('Squad').id,
        ownerId: h.id('dono'),
        status: 'REGISTRATION_CLOSED',
        participantType: 'TEAM',
        maxParticipants: 12,
        checkInConfig: { enabled: false, opensMinutesBefore: 30, closesMinutesBefore: 10, requireAllMembers: false },
      },
    });
    const stage1 = await h.db.stage.create({
      data: { tournamentId: t.id, order: 1, name: 'Squads em BR', format: 'BATTLE_ROYALE', scoringModelId: model('BATTLE_ROYALE').id, config: StageConfig.parse({ drops: 2, lobbySize: 12 }) as never, qualification: { type: 'TOP_N_OVERALL', n: 4, repechage: 0 }, tiebreakers: BR_TB as never, seeding: 'RANDOM' },
    });
    const stage2 = await h.db.stage.create({
      data: { tournamentId: t.id, order: 2, name: 'Final solo', format: 'BATTLE_ROYALE', scoringModelId: model('BATTLE_ROYALE').id, config: StageConfig.parse({ drops: 2, lobbySize: 16, gameModeId: mode('Solo').id }) as never, tiebreakers: BR_TB as never, seeding: 'RANDOM' },
    });

    // 5 squads de convidados (4 titulares cada): os 4 melhores avançam.
    const regIds = await h.register(t.id, ['A', 'B', 'C', 'D', 'E'].map((n) => ({ name: `Squad ${n}` })));
    for (const [i, id] of regIds.entries()) for (let k = 1; k <= 4; k += 1) await h.db.registrationGuest.create({ data: { registrationId: id, tournamentId: t.id, name: `S${i}J${k}` } });
    expect((await h.call('dono', `/stages/${stage1.id}/generate`, { method: 'POST', body: { seeding: 'RANDOM', seed: 'redo' } })).status).toBe(200);
    expect((await h.call('dono', `/stages/${stage1.id}/confirm`, { method: 'POST' })).status).toBe(200);
    await playLobbies(stage1.id, (i) => 8 - i);

    // 1º avanço: a fase 2 é solo, com os 16 jogadores gravados.
    expect((await h.call('dono', `/stages/${stage1.id}/advance`, { method: 'POST' })).status).toBe(200);
    expect(await h.db.registration.count({ where: { tournamentId: t.id, status: 'STAGE_ENTRANT' } })).toBe(16);

    // A organização troca a fase 2: semifinal em Contra Squad 4v4 (MD1) e uma final (MD3).
    const detail = (await h.call('dono', `/organizer/tournaments/${t.id}`)).data as { stages: Record<string, unknown>[] };
    const semi = { ...detail.stages[1], name: 'Semifinal', format: 'TEAM_VS_TEAM', scoringModelId: model('TEAM_VS_TEAM').id, config: { ...StageConfig.parse({ bestOf: 1, gameModeId: mode('Contra Squad 4v4').id }) }, qualification: { type: 'WINNERS', n: 2, repechage: 0 }, tiebreakers: ['points', 'wins', 'scoreDiff', 'headToHead', 'draw'], seeding: 'RANDOM' };
    const final = { name: 'Final', format: 'TEAM_VS_TEAM', scoringModelId: model('TEAM_VS_TEAM').id, config: StageConfig.parse({ bestOf: 3, gameModeId: mode('Contra Squad 4v4').id }), qualification: null, tiebreakers: ['points', 'wins', 'scoreDiff', 'headToHead', 'draw'], seeding: 'RANDOM' };
    const edit = await h.call('dono', `/tournaments/${t.id}`, { method: 'PATCH', body: { stages: [detail.stages[0], semi, final] } });
    expect(edit.status, edit.detail).toBe(200);

    // Sem o avanço refeito, a semifinal ainda guardaria a prévia solo antiga.
    const again = await h.call('dono', `/stages/${stage1.id}/advance`, { method: 'POST' });
    expect(again.status, again.detail).toBe(200);
    const next = AdvancePreview.parse(again.data).next;
    expect(next.entrants.map((e) => e.name).sort()).toEqual(AdvancePreview.parse(again.data).qualified.map((q) => q.name).sort());
    expect(next.entrants).toHaveLength(4);
    // Os jogadores individuais da vez anterior saíram; ninguém dos 4 squads (nem dos 5) mudou.
    expect(await h.db.registration.count({ where: { tournamentId: t.id, status: 'STAGE_ENTRANT' } })).toBe(0);
    expect(await h.db.registration.count({ where: { tournamentId: t.id, status: 'CONFIRMED' } })).toBe(5);
    // 4 squads, mata-mata: 2 semifinais jogadas em MD1.
    const duels = next.matches.filter((m) => m.kind === 'DUEL');
    expect(duels).toHaveLength(2);
    expect(duels.every((m) => m.bestOf === 1)).toBe(true);
    const stages = await h.db.stage.findMany({ where: { tournamentId: t.id }, orderBy: { order: 'asc' }, select: { name: true, format: true, config: true, status: true } });
    expect(stages.map((s) => s.name)).toEqual(['Squads em BR', 'Semifinal', 'Final']);
    expect((stages[2]?.config as { bestOf: number }).bestOf).toBe(3);
    expect(stages[0]?.status).toBe('COMPLETED');

    // Depois que a semifinal é confirmada, o avanço não refaz mais.
    expect((await h.call('dono', `/stages/${stage2.id}/confirm`, { method: 'POST' })).status).toBe(200);
    const late = await h.call('dono', `/stages/${stage1.id}/advance`, { method: 'POST' });
    expect(late.status).toBe(409);
  });
});
