import type { Page } from '@playwright/test';
import { expect, isRealApi, loginAs, mid, test, waitForApp, type DemoUser } from './fixtures';

/**
 * Primeiro campeonato real da Nova Arena, ponta a ponta (1440 px e 360 px):
 *
 *  1. Free Fire Squad: eliminatórias 4v4 (Contra Squad) que terminam quando restam 4 squads e,
 *     depois, esses 4 jogam em Battle Royale valendo 3 pontos por kill e 5 pelo Booyah.
 *  2. Clash Royale individual no mesmo evento.
 *
 * Cada squad se inscreve sozinho: o capitão cria o squad, convida pelo link, os membros aceitam,
 * o capitão inscreve o squad e cada membro confirma a participação. Só a organização opera a chave.
 */
test.describe.configure({ timeout: 240_000 });

interface Match {
  id: string;
  kind: 'DUEL' | 'LOBBY';
  round: number;
  status: string;
  roundLabel: string;
  waitingPrevious: boolean;
  participants: { registrationId: string | null; name: string }[];
}
interface Bracket {
  state: string;
  complete: boolean;
  matches: Match[];
}
interface TournamentDetail {
  id: string;
  slug: string;
  status: string;
  stages: { id: string; format: string; qualification: { type: string; n: number } | null; scoringModelId: string }[];
}

async function api<T = unknown>(page: Page, path: string, init?: { method?: string; body?: unknown }): Promise<{ status: number; data: T }> {
  return page.evaluate(
    async ({ path: p, init: i }) => {
      const res = await fetch(`/api/v1${p}`, {
        method: i?.method ?? 'GET',
        headers: i?.body === undefined ? undefined : { 'Content-Type': 'application/json' },
        body: i?.body === undefined ? undefined : JSON.stringify(i.body),
      });
      const text = await res.text();
      let data: unknown = null;
      try {
        data = text ? JSON.parse(text) : null;
      } catch {
        data = text;
      }
      return { status: res.status, data: data as never };
    },
    { path, init },
  );
}

async function ok<T = unknown>(page: Page, path: string, init?: { method?: string; body?: unknown }): Promise<T> {
  const res = await api<T>(page, path, init);
  expect(res.status, `${init?.method ?? 'GET'} ${path} → ${JSON.stringify(res.data)}`).toBeLessThan(300);
  return res.data;
}

const stepTitle = (page: Page) => page.getByTestId('wizard-step-title');
const continuar = (page: Page) => page.getByRole('button', { name: 'Continuar', exact: true });
const bracketOf = (page: Page, stageId: string) => ok<Bracket>(page, `/stages/${stageId}/bracket`);
const pendingDuels = (b: Bracket) => b.matches.filter((m) => m.kind === 'DUEL' && !['VALIDATED', 'WALKOVER', 'CANCELLED'].includes(m.status) && !m.waitingPrevious);

async function expectNoHorizontalScroll(page: Page): Promise<void> {
  const overflow = await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
  expect(overflow, `rolagem horizontal em ${page.url()}`).toBeLessThanOrEqual(0);
}

async function confirmBracket(page: Page): Promise<void> {
  await page.getByRole('button', { name: 'Confirmar chave' }).click();
  await page.getByRole('dialog', { name: 'Confirmar a chave?' }).getByRole('button', { name: 'Confirmar chave' }).click();
  await expect(page.getByRole('dialog', { name: 'Confirmar a chave?' })).toHaveCount(0);
}

/** Cada squad é de uma casa diferente: com a API real, o limite de tentativas de código é por IP. */
let nextIp = 1;
async function anotherDevice(page: Page): Promise<void> {
  if (!isRealApi) return;
  nextIp += 1;
  await page.context().setExtraHTTPHeaders({ ...(test.info().project.use.extraHTTPHeaders ?? {}), 'x-forwarded-for': `198.19.${nextIp % 250}.${Math.floor(Math.random() * 250) + 1}` });
}

const pad = (n: number) => String(n).padStart(2, '0');
const user = (n: number) => `u_p${pad(n)}` as DemoUser;

/** Joga os duelos prontos até a fase acabar: a primeira vaga vence por 1 a 0 (melhor de 1). */
async function playDuels(page: Page, stageId: string, score = 1): Promise<void> {
  for (let guard = 0; guard < 20; guard += 1) {
    const ready = pendingDuels(await bracketOf(page, stageId));
    if (ready.length === 0) return;
    for (const m of ready) {
      await ok(page, `/matches/${m.id}/result`, {
        method: 'PUT',
        body: { entries: [{ registrationId: m.participants[0]?.registrationId, score }, { registrationId: m.participants[1]?.registrationId, score: 0 }] },
      });
    }
  }
}

const SQUADS = [
  { name: 'Lobos da Arena', tag: 'LOB' },
  { name: 'Falcões BR', tag: 'FAL' },
  { name: 'Tigres Noturnos', tag: 'TIG' },
  { name: 'Dragões do Norte', tag: 'DRA' },
  { name: 'Águias de Aço', tag: 'AGU' },
  { name: 'Panteras Rápidas', tag: 'PAN' },
  { name: 'Corujas Ninja', tag: 'COR' },
  { name: 'Raposas Velozes', tag: 'RAP' },
];

test.describe('Copa Free Fire: mata-mata 4v4 até restarem 4 squads → Battle Royale 3/5', () => {
  test('squads se inscrevem sozinhos, o mata-mata para em 4 e a final BR soma 3 por kill + 5 pelo Booyah', async ({ page }) => {
    // 1. Pontuação própria da organizadora: 3 pontos por kill e 5 pelo Booyah.
    await loginAs(page, 'u_camila');
    const model = await ok<{ id: string }>(page, '/organizer/scoring-models', {
      method: 'POST',
      body: {
        gameId: mid('g_freefire'),
        name: 'FF Copa · kill 3 e Booyah 5',
        matchType: 'BATTLE_ROYALE',
        rules: [
          { type: 'PER_UNIT', stat: 'kills', points: 3 },
          { type: 'TABLE', stat: 'placement', table: { '1': 5 } },
        ],
        tiebreakers: ['points', 'booyahs', 'kills', 'avgPlacement', 'lastDropKills', 'draw'],
      },
    });

    // 2. Assistente: mata-mata 4v4 → Battle Royale.
    await page.goto('/organizador/novo');
    await page.getByRole('button', { name: 'Começar do zero' }).click();
    await page.getByLabel('Nome do campeonato').fill('Copa Nova Arena 1');
    await page.getByRole('textbox', { name: 'Descrição' }).fill('Eliminatórias 4v4 e semifinal/final em Battle Royale.');
    await continuar(page).click();
    await expect(stepTitle(page)).toHaveText('Jogo e modo');
    await expect(page).toHaveURL(/\/organizador\/campeonatos\/[^/]+\/editar$/);
    const id = /campeonatos\/([^/]+)\/editar/.exec(page.url())?.[1] as string;
    await page.getByRole('radio', { name: /Free Fire/ }).check();
    await page.getByRole('radio', { name: /^Squad/ }).check();
    await continuar(page).click();
    await expect(stepTitle(page)).toHaveText('Inscrições');
    await continuar(page).click();

    await expect(stepTitle(page)).toHaveText('Fases');
    const first = page.getByTestId('stage-card-0');
    await first.getByLabel('Nome da fase').fill('Eliminatórias 4v4');
    await first.getByRole('radio', { name: /Equipe x Equipe/ }).check();
    await first.getByLabel('Série de cada confronto').selectOption('1');
    await first.getByLabel('Quantos vencedores avançam').selectOption('4');
    await expect(page.getByText(/2 fases · configuração válida/)).toBeVisible();
    await continuar(page).click();

    await expect(stepTitle(page)).toHaveText('Pontuação');
    await page.getByLabel('Modelo de pontuação').nth(1).selectOption(model.id);
    await continuar(page).click();
    await expect(stepTitle(page)).toHaveText('Regras');
    await continuar(page).click();
    await expect(stepTitle(page)).toHaveText('Revisão e publicar');
    await page.getByRole('button', { name: 'Publicar campeonato' }).click();
    await expect(page).toHaveURL(new RegExp(`/organizador/campeonatos/${id}$`));
    const detail = await ok<TournamentDetail>(page, `/tournaments/${id}`);
    expect(detail.status).toBe('REGISTRATION_OPEN');
    expect(detail.stages.map((s) => s.format)).toEqual(['TEAM_VS_TEAM', 'BATTLE_ROYALE']);
    expect(detail.stages[0]?.qualification).toMatchObject({ type: 'WINNERS', n: 4 });
    expect(detail.stages[1]?.scoringModelId).toBe(model.id);
    const [s1, s2] = detail.stages as [TournamentDetail['stages'][0], TournamentDetail['stages'][0]];

    // 3. Os 8 squads se inscrevem por conta própria.
    const registrationIds: string[] = [];
    for (const [index, squad] of SQUADS.entries()) {
      const players = [0, 1, 2, 3].map((k) => user(20 + index * 4 + k));
      const [captain, ...members] = players as [DemoUser, ...DemoUser[]];

      await anotherDevice(page);
      await loginAs(page, captain);
      const team = await ok<{ id: string }>(page, '/teams', { method: 'POST', body: { name: squad.name, tag: squad.tag } });
      const invite = await ok<{ code: string }>(page, `/teams/${team.id}/invites`, { method: 'POST', body: { kind: 'link' } });
      for (const member of members) {
        await loginAs(page, member);
        await ok(page, `/team-invites/${invite.code}/accept`, { method: 'POST' });
      }

      await loginAs(page, captain);
      if (index === 0) {
        // O primeiro squad se inscreve pela tela, como o jogador faria.
        await page.goto(`/c/${detail.slug}`);
        await waitForApp(page);
        const panel = page.getByRole('region', { name: 'Inscrição', exact: true });
        await panel.getByLabel('Squad que vai jogar').selectOption({ label: `${squad.name} [${squad.tag}] · 4 jogadores` });
        await panel.getByRole('checkbox', { name: /Li e aceito o regulamento/ }).check();
        await panel.getByRole('button', { name: 'Inscrever squad' }).click();
        await expect(panel.getByText('Aguardando membros')).toBeVisible();
        const mine = await ok<{ id: string }>(page, `/tournaments/${id}/my-registration`);
        registrationIds.push(mine.id);
      } else {
        const reg = await ok<{ id: string }>(page, `/tournaments/${id}/registrations`, { method: 'POST', body: { teamId: team.id, acceptRules: true } });
        registrationIds.push(reg.id);
      }
      const regId = registrationIds[index] as string;

      // Cada membro confirma a participação; o último confirma pela tela no primeiro squad.
      for (const [k, who] of players.entries()) {
        await loginAs(page, who);
        if (index === 0 && k === 3) {
          await page.goto(`/c/${detail.slug}`);
          await waitForApp(page);
          const panel = page.getByRole('region', { name: 'Inscrição', exact: true });
          await panel.getByRole('button', { name: 'Confirmar participação' }).click();
          await expect(panel.getByText('Confirmada', { exact: true })).toBeVisible();
          await expectNoHorizontalScroll(page);
        } else {
          await ok(page, `/registrations/${regId}/confirm`, { method: 'POST' });
        }
      }
      const mine = await ok<{ status: string }>(page, `/tournaments/${id}/my-registration`);
      expect(mine.status, `${squad.name} deveria estar confirmado`).toBe('CONFIRMED');
    }

    // 4. Eliminatórias: a chave tem só as quartas (4 jogos) — não existe semifinal nem final no mata-mata.
    await loginAs(page, 'u_camila');
    await page.goto(`/organizador/campeonatos/${id}?aba=fases`);
    await page.getByRole('button', { name: 'Fechar inscrições' }).click();
    await page.getByRole('form', { name: 'Gerar chave' }).getByRole('button', { name: 'Gerar chave' }).click();
    await expect(page.getByTestId('seeding-board')).toBeVisible();
    await confirmBracket(page);
    const knockout = await bracketOf(page, s1.id);
    expect(knockout.matches).toHaveLength(4);
    expect(new Set(knockout.matches.map((m) => m.round)).size).toBe(1);
    await playDuels(page, s1.id);
    // Sem o tempo real (local), a tela só atualiza a cada 10 s: recarrega para conferir o progresso.
    await page.reload();
    await expect(page.getByTestId('stage-progress')).toContainText('Todas as partidas desta fase têm resultado.');

    // 5. Avançar: 4 squads classificados, 4 eliminados.
    await page.getByRole('button', { name: 'Avançar fase' }).click();
    const advance = page.getByRole('dialog', { name: /Avançar de/ });
    await expect(advance.getByTestId('advance-qualified').locator('li')).toHaveCount(4);
    await expect(advance.getByRole('heading', { name: 'Eliminados (4)' })).toBeVisible();
    await advance.getByRole('button', { name: 'Confirmar avanço' }).click();
    await expect(page.getByText('Prévia da chave.')).toBeVisible();
    await confirmBracket(page);

    // 6. Battle Royale: 4 squads numa sala, 3 quedas. Pontos = 3 por kill + 5 pelo 1º lugar.
    const lobby = await bracketOf(page, s2.id);
    const lobbies = lobby.matches.filter((m) => m.kind === 'LOBBY');
    expect(lobbies.length).toBeGreaterThanOrEqual(3);
    expect(lobbies[0]?.participants).toHaveLength(4);
    const drops = [
      [7, 4, 2, 0], // 1º, 2º, 3º, 4º lugar: kills de cada vaga na queda
      [3, 6, 1, 2],
      [5, 5, 0, 1],
    ];
    const expected = [0, 0, 0, 0];
    for (const [dropIndex, match] of lobbies.entries()) {
      const kills = drops[dropIndex % drops.length] as number[];
      await ok(page, `/matches/${match.id}/result`, {
        method: 'PUT',
        body: { entries: match.participants.map((p, i) => ({ registrationId: p.registrationId, placement: i + 1, kills: kills[i] })) },
      });
      kills.forEach((k, i) => {
        expected[i] = (expected[i] as number) + k * 3 + (i === 0 ? 5 : 0);
      });
    }
    const standings = await ok<{ overall: { entrantId?: string; registrationId?: string; name: string; points: number }[] }>(page, `/stages/${s2.id}/standings`);
    const names = lobbies[0]?.participants.map((p) => p.name) as string[];
    names.forEach((name, i) => {
      expect(standings.overall.find((r) => r.name === name)?.points, `pontos de ${name}`).toBe(expected[i]);
    });

    // 7. Encerra com o pódio sugerido; o campeão é quem tem mais pontos.
    await page.reload();
    await page.getByRole('button', { name: 'Encerrar campeonato' }).click();
    const finish = page.getByRole('dialog', { name: 'Encerrar campeonato' });
    await expect(finish.getByLabel(/1º lugar/)).not.toHaveValue('');
    const best = names[expected.indexOf(Math.max(...expected))] as string;
    await expect(finish.getByLabel(/1º lugar/).locator('option:checked')).toContainText(best);
    await finish.getByRole('button', { name: 'Encerrar com este pódio' }).click();
    await expect(page.getByTestId('closing-card').getByTestId('podium')).toContainText('Campeão');
    expect((await ok<{ status: string }>(page, `/organizer/tournaments/${id}`)).status).toBe('FINISHED');
    await expectNoHorizontalScroll(page);
  });
});

test.describe('Clash Royale individual no mesmo evento', () => {
  test('8 jogadores se inscrevem sozinhos, jogam a chave e o campeão é coroado', async ({ page }) => {
    await loginAs(page, 'u_camila');
    await page.goto('/organizador/novo');
    await page.getByRole('button', { name: 'Usar o modelo CR 1v1 — Mata-mata MD3' }).click();
    await page.getByLabel('Nome do campeonato').fill('Clash Nova Arena 1');
    await continuar(page).click();
    await expect(page).toHaveURL(/\/organizador\/campeonatos\/[^/]+\/editar$/);
    const id = /campeonatos\/([^/]+)\/editar/.exec(page.url())?.[1] as string;
    for (const title of ['Inscrições', 'Fases', 'Pontuação', 'Regras']) {
      await continuar(page).click();
      await expect(stepTitle(page)).toHaveText(title);
    }
    await continuar(page).click();
    await expect(stepTitle(page)).toHaveText('Revisão e publicar');
    await page.getByRole('button', { name: 'Publicar campeonato' }).click();
    await expect(page).toHaveURL(new RegExp(`/organizador/campeonatos/${id}$`));
    const detail = await ok<TournamentDetail>(page, `/tournaments/${id}`);
    expect(detail.status).toBe('REGISTRATION_OPEN');
    const stage = detail.stages[0] as TournamentDetail['stages'][0];

    for (let n = 1; n <= 8; n += 1) {
      await anotherDevice(page);
      await loginAs(page, user(n));
      const reg = await ok<{ status: string }>(page, `/tournaments/${id}/registrations`, { method: 'POST', body: { acceptRules: true } });
      expect(['CONFIRMED', 'PENDING_APPROVAL'], `jogador ${n}`).toContain(reg.status);
    }
    // A tela do jogador mostra a inscrição.
    await page.goto(`/c/${detail.slug}`);
    await waitForApp(page);
    await expect(page.getByRole('region', { name: 'Inscrição', exact: true })).toBeVisible();

    await loginAs(page, 'u_camila');
    await ok(page, `/tournaments/${id}/close-registration`, { method: 'POST' });
    await ok(page, `/stages/${stage.id}/generate`, { method: 'POST', body: { seeding: 'RANDOM', seed: 'clash-1' } });
    await ok(page, `/stages/${stage.id}/confirm`, { method: 'POST' });
    await playDuels(page, stage.id, 2);
    expect((await bracketOf(page, stage.id)).complete).toBe(true);
    await page.goto(`/organizador/campeonatos/${id}?aba=fases`);
    await page.getByRole('button', { name: 'Encerrar campeonato' }).click();
    const finish = page.getByRole('dialog', { name: 'Encerrar campeonato' });
    await expect(finish.getByLabel(/1º lugar/)).not.toHaveValue('');
    await finish.getByRole('button', { name: 'Encerrar com este pódio' }).click();
    await expect(page.getByTestId('closing-card').getByTestId('podium')).toContainText('Campeão');
    expect((await ok<{ status: string }>(page, `/organizer/tournaments/${id}`)).status).toBe('FINISHED');
  });
});

/** Inscreve `count` squads de 4, cada um por conta própria (API), e deixa todos confirmados. */
async function enrollSquadsByApi(page: Page, tournamentId: string, count: number): Promise<void> {
  for (const [index, squad] of SQUADS.slice(0, count).entries()) {
    const players = [0, 1, 2, 3].map((k) => user(20 + index * 4 + k));
    const [captain, ...members] = players as [DemoUser, ...DemoUser[]];
    await anotherDevice(page);
    await loginAs(page, captain);
    const team = await ok<{ id: string }>(page, '/teams', { method: 'POST', body: { name: squad.name, tag: squad.tag } });
    const invite = await ok<{ code: string }>(page, `/teams/${team.id}/invites`, { method: 'POST', body: { kind: 'link' } });
    const reg = await ok<{ id: string }>(page, `/tournaments/${tournamentId}/registrations`, { method: 'POST', body: { teamId: team.id, acceptRules: true } });
    for (const member of members) {
      await loginAs(page, member);
      await ok(page, `/team-invites/${invite.code}/accept`, { method: 'POST' });
    }
    await loginAs(page, captain);
    await ok(page, `/registrations/${reg.id}/confirm`, { method: 'POST' }).catch(() => undefined);
    const mine = await ok<{ status: string }>(page, `/tournaments/${tournamentId}/my-registration`);
    expect(mine.status, `${squad.name} deveria estar confirmado`).toBe('CONFIRMED');
  }
}

test.describe('Free Fire: squads em Battle Royale → os 4 melhores viram jogadores solo no mesmo campeonato (RN-19)', () => {
  test('a fase seguinte troca o modo de jogo, os jogadores dos squads classificados jogam sozinhos e a tabela é por jogador', async ({ page }) => {
    await loginAs(page, 'u_camila');
    const model = await ok<{ id: string }>(page, '/organizer/scoring-models', {
      method: 'POST',
      body: {
        gameId: mid('g_freefire'),
        name: 'FF Copa · kill 3 e Booyah 5',
        matchType: 'BATTLE_ROYALE',
        rules: [
          { type: 'PER_UNIT', stat: 'kills', points: 3 },
          { type: 'TABLE', stat: 'placement', table: { '1': 5 } },
        ],
        tiebreakers: ['points', 'booyahs', 'kills', 'avgPlacement', 'lastDropKills', 'draw'],
      },
    });

    // Assistente: fase 1 = Battle Royale de squads (os 4 melhores avançam); fase 2 = Solo, no mesmo campeonato.
    await page.goto('/organizador/novo');
    await page.getByRole('button', { name: 'Começar do zero' }).click();
    await page.getByLabel('Nome do campeonato').fill('Copa Squads e Solo');
    await continuar(page).click();
    await expect(stepTitle(page)).toHaveText('Jogo e modo');
    await expect(page).toHaveURL(/\/organizador\/campeonatos\/[^/]+\/editar$/);
    const id = /campeonatos\/([^/]+)\/editar/.exec(page.url())?.[1] as string;
    await page.getByRole('radio', { name: /Free Fire/ }).check();
    await page.getByRole('radio', { name: /^Squad/ }).check();
    await continuar(page).click();
    await expect(stepTitle(page)).toHaveText('Inscrições');
    await continuar(page).click();

    await expect(stepTitle(page)).toHaveText('Fases');
    const first = page.getByTestId('stage-card-0');
    await first.getByLabel('Nome da fase').fill('Squads em BR');
    await first.getByRole('radio', { name: /Battle Royale/ }).check();
    await first.getByLabel('Quem avança').selectOption('TOP_N_OVERALL');
    await first.getByLabel('Quantos avançam', { exact: true }).fill('4');
    // A fase 2 troca o modo: a opção só existe a partir da 2ª fase.
    await expect(first.getByLabel('Modo de jogo desta fase')).toHaveCount(0);
    await page.getByTestId('stage-card-1').getByRole('button', { name: /Fase 2/ }).click();
    const second = page.getByTestId('stage-card-1');
    await second.getByLabel('Modo de jogo desta fase').selectOption({ label: 'Solo (os jogadores dos squads classificados)' });
    await expect(second.getByText(/Cada titular dos squads que avançarem joga por si/)).toBeVisible();
    // 4 squads × 4 jogadores = 16 jogadores na fase individual.
    await expect(second).toContainText('Recebe 16');
    await expect(page.getByText(/2 fases · configuração válida/)).toBeVisible();
    await continuar(page).click();

    await expect(stepTitle(page)).toHaveText('Pontuação');
    await page.getByLabel('Modelo de pontuação').nth(0).selectOption(model.id);
    await page.getByLabel('Modelo de pontuação').nth(1).selectOption(model.id);
    await continuar(page).click();
    await expect(stepTitle(page)).toHaveText('Regras');
    await continuar(page).click();
    await page.getByRole('button', { name: 'Publicar campeonato' }).click();
    await expect(page).toHaveURL(new RegExp(`/organizador/campeonatos/${id}$`));
    const detail = await ok<TournamentDetail>(page, `/tournaments/${id}`);
    const configs = detail.stages as unknown as { id: string; config: { gameModeId: string | null } }[];
    expect(configs[0]?.config.gameModeId).toBeNull();
    expect(configs[1]?.config.gameModeId).not.toBeNull();
    const [s1, s2] = detail.stages as [TournamentDetail['stages'][0], TournamentDetail['stages'][0]];

    // 8 squads se inscrevem sozinhos.
    await enrollSquadsByApi(page, id, 8);

    // Fase 1: 8 squads numa sala, 3 quedas.
    await loginAs(page, 'u_camila');
    await ok(page, `/tournaments/${id}/close-registration`, { method: 'POST' });
    await ok(page, `/stages/${s1.id}/generate`, { method: 'POST', body: { seeding: 'RANDOM', seed: 'solo-1' } });
    await ok(page, `/stages/${s1.id}/confirm`, { method: 'POST' });
    for (const m of (await bracketOf(page, s1.id)).matches.filter((x) => x.kind === 'LOBBY')) {
      await ok(page, `/matches/${m.id}/result`, { method: 'PUT', body: { entries: m.participants.map((p, i) => ({ registrationId: p.registrationId, placement: i + 1, kills: 8 - i })) } });
    }

    // Avançar pela tela: 4 squads classificados, e a prévia mostra os 16 jogadores.
    await page.goto(`/organizador/campeonatos/${id}?aba=fases`);
    await page.getByRole('button', { name: 'Avançar fase' }).click();
    const advance = page.getByRole('dialog', { name: /Avançar de/ });
    await expect(advance.getByTestId('advance-qualified').locator('li')).toHaveCount(4);
    await expect(advance.getByRole('heading', { name: 'Eliminados (4)' })).toBeVisible();
    await advance.getByRole('button', { name: 'Confirmar avanço' }).click();
    await expect(page.getByText('Prévia da chave.')).toBeVisible();
    await confirmBracket(page);

    // Fase 2: 16 jogadores, cada um com o nome do squad; o campeonato continua com só 8 inscrições.
    const solo = await bracketOf(page, s2.id);
    const lobbies = solo.matches.filter((m) => m.kind === 'LOBBY');
    expect(lobbies.length).toBeGreaterThanOrEqual(1);
    const players = lobbies[0]?.participants ?? [];
    expect(players).toHaveLength(16);
    expect(players.every((p) => /\(.+\)$/.test(p.name))).toBe(true);
    const listed = await ok<unknown[]>(page, `/tournaments/${id}/registrations?scope=all`);
    expect(listed).toHaveLength(8);

    // Quedas individuais: 3 por kill + 5 pelo 1º lugar; a tabela é por jogador.
    const expected = new Map<string, number>();
    for (const [dropIndex, match] of lobbies.entries()) {
      const entries = match.participants.map((p, i) => ({ registrationId: p.registrationId, placement: i + 1, kills: Math.max(0, 6 - i - dropIndex) }));
      await ok(page, `/matches/${match.id}/result`, { method: 'PUT', body: { entries } });
      for (const [i, p] of match.participants.entries()) expected.set(p.name, (expected.get(p.name) ?? 0) + (entries[i]?.kills ?? 0) * 3 + (i === 0 ? 5 : 0));
    }
    const table = await ok<{ overall: { name: string; points: number }[] }>(page, `/stages/${s2.id}/standings`);
    expect(table.overall).toHaveLength(16);
    for (const row of table.overall) expect(row.points, row.name).toBe(expected.get(row.name));
    const leader = table.overall[0];
    expect(leader?.points).toBe(Math.max(...expected.values()));

    // Pelo painel, o pódio sugerido é de um jogador e o campeonato encerra.
    await page.goto(`/organizador/campeonatos/${id}?aba=fases`);
    await page.getByRole('button', { name: 'Encerrar campeonato' }).click();
    const finish = page.getByRole('dialog', { name: 'Encerrar campeonato' });
    await expect(finish.getByLabel(/1º lugar/).locator('option:checked')).toContainText(leader?.name as string);
    await finish.getByRole('button', { name: 'Encerrar com este pódio' }).click();
    await expect(page.getByTestId('closing-card').getByTestId('podium')).toContainText('Campeão');
    expect((await ok<{ status: string }>(page, `/organizer/tournaments/${id}`)).status).toBe('FINISHED');
    await expectNoHorizontalScroll(page);
  });
});
