/**
 * Fase em outro modo de jogo (RN-19): os jogadores dos squads classificados viram participantes de uma fase
 * individual dentro do mesmo campeonato. Cada jogador ganha uma "inscrição de fase" (`STAGE_ENTRANT`) ligada à
 * inscrição do squad: é por ela que as partidas, a tabela e o pódio da fase enxergam o jogador, sem tocar nas
 * inscrições do campeonato (vagas, listas e contagens ignoram esse status).
 */
import { createHash } from 'node:crypto';
import type { Prisma, PrismaClient } from '@nova/db';
import { expandToPlayers, type Entrant, type QualifiedEntrant, type RosterPlayer } from '@nova/engine';

type Db = PrismaClient | Prisma.TransactionClient;

export interface StagePlayer {
  /** Id da inscrição de fase (determinístico: o mesmo squad e jogador geram sempre o mesmo id). */
  id: string;
  parentRegistrationId: string;
  userId: string | null;
  name: string;
}

/** UUID estável a partir de (inscrição do squad, jogador): a prévia e a confirmação do avanço usam os mesmos ids. */
export function stagePlayerId(parentRegistrationId: string, playerKey: string): string {
  const hex = createHash('sha1').update(`stage-player:${parentRegistrationId}:${playerKey}`).digest('hex');
  return `${hex.slice(0, 8)}-${hex.slice(8, 12)}-5${hex.slice(13, 16)}-a${hex.slice(17, 20)}-${hex.slice(20, 32)}`;
}

interface Squad {
  players: RosterPlayer[];
  byKey: Map<string, { userId: string | null }>;
}

/** Titulares de cada inscrição de squad (jogadores com conta que confirmaram e convidados da organização). */
async function loadSquads(db: Db, registrationIds: string[]): Promise<Map<string, Squad>> {
  const rows = await db.registration.findMany({
    // Squad de jogadores (com `teamId`) ou cadastrado pela organização (só convidados): inscrição solo não tem elenco.
    where: { id: { in: registrationIds } },
    select: {
      id: true,
      members: { where: { isSub: false, confirmedAt: { not: null } }, orderBy: [{ isCaptain: 'desc' }, { createdAt: 'asc' }, { id: 'asc' }], select: { userId: true, user: { select: { nickname: true } } } },
      guests: { where: { isSub: false }, orderBy: [{ createdAt: 'asc' }, { id: 'asc' }], select: { id: true, name: true } },
    },
  });
  const out = new Map<string, Squad>();
  for (const r of rows) {
    const byKey = new Map<string, { userId: string | null }>();
    const players: RosterPlayer[] = [];
    for (const m of r.members) {
      players.push({ key: `u:${m.userId}`, name: m.user.nickname });
      byKey.set(`u:${m.userId}`, { userId: m.userId });
    }
    for (const g of r.guests) {
      players.push({ key: `g:${g.id}`, name: g.name });
      byKey.set(`g:${g.id}`, { userId: null });
    }
    if (players.length > 0) out.set(r.id, { players, byKey });
  }
  return out;
}

/** Participantes da fase individual: os titulares dos squads classificados, na ordem da classificação. */
export async function expandQualified(db: Db, qualified: QualifiedEntrant[]): Promise<{ entrants: Entrant[]; players: StagePlayer[] }> {
  const squads = await loadSquads(db, qualified.map((q) => q.entrantId));
  const players: StagePlayer[] = [];
  const entrants = expandToPlayers(
    qualified,
    (id) => squads.get(id)?.players,
    (parent, key) => stagePlayerId(parent, key),
  );
  const parentOf = new Map<string, { parent: string; key: string }>();
  for (const q of qualified) for (const p of squads.get(q.entrantId)?.players ?? []) parentOf.set(stagePlayerId(q.entrantId, p.key), { parent: q.entrantId, key: p.key });
  for (const e of entrants) {
    const link = parentOf.get(e.id);
    if (!link) continue;
    players.push({ id: e.id, parentRegistrationId: link.parent, userId: squads.get(link.parent)?.byKey.get(link.key)?.userId ?? null, name: e.name ?? 'Jogador' });
  }
  return { entrants, players };
}

/** Grava as inscrições de fase (idempotente: repetir o avanço não duplica nem muda quem já existe). */
export async function persistStagePlayers(tx: Prisma.TransactionClient, tournamentId: string, players: StagePlayer[]): Promise<void> {
  for (const p of players) {
    await tx.registration.upsert({
      where: { id: p.id },
      create: { id: p.id, tournamentId, userId: p.userId, displayName: p.name, status: 'STAGE_ENTRANT', parentRegistrationId: p.parentRegistrationId, rulesAcceptedAt: new Date() },
      update: { displayName: p.name },
    });
  }
}
