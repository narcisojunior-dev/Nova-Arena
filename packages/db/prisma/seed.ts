/**
 * Seed do banco (`pnpm --filter @nova/db db:seed`). Idempotente: rodar de novo não duplica nada.
 *
 * Perfis (`SEED_PROFILE`):
 * - `dev` (padrão) e `staging`: catálogo + contas de demonstração.
 * - `production`: só o catálogo e os Super Admins em `SEED_SUPER_ADMIN_EMAILS` (sem contas de demonstração).
 *
 * As contas entram sem senha. Em `dev` e `staging`, `SEED_DEMO_PASSWORD` dá a mesma senha a todas as contas de
 * demonstração que ainda não têm senha (é como o E2E com a API real entra, issue #81). Em produção isso não
 * existe: o Super Admin entra pela recuperação de senha.
 */
import { hash } from '@node-rs/argon2';
import { createDb } from '../src/client';
import type { PrismaClient } from '../src/generated/prisma/client';
import { DEMO_USERS, GAMES, type SeedUser } from './seed-data';

type Profile = 'dev' | 'staging' | 'production';

function profileFromEnv(): Profile {
  const value = process.env.SEED_PROFILE ?? 'dev';
  if (value !== 'dev' && value !== 'staging' && value !== 'production') throw new Error(`SEED_PROFILE inválido: ${value} (use dev, staging ou production).`);
  return value;
}

export async function seedCatalog(db: PrismaClient): Promise<void> {
  for (const g of GAMES) {
    const game = await db.game.upsert({
      where: { slug: g.slug },
      create: { slug: g.slug, name: g.name, icon: g.icon, coverUrl: g.coverUrl, platform: g.platform, requiredAccountFields: g.requiredAccountFields as object[], extraStatFields: g.extraStatFields as object[] },
      // Catálogo já existente: o seed não sobrescreve o que o Admin editou.
      update: {},
    });
    for (const m of g.modes) {
      const existing = await db.gameMode.findFirst({ where: { gameId: game.id, name: m.name } });
      if (!existing) await db.gameMode.create({ data: { gameId: game.id, name: m.name, teamSize: m.teamSize, maxSubs: m.maxSubs, matchType: m.matchType, maxLobbySize: m.maxLobbySize } });
    }
    for (const s of g.scoringModels) {
      const existing = await db.scoringModel.findFirst({ where: { gameId: game.id, name: s.name, ownerId: null } });
      if (!existing) {
        await db.scoringModel.create({ data: { gameId: game.id, name: s.name, matchType: s.matchType, rules: s.rules as object[], tiebreakers: s.tiebreakers, isDefault: s.isDefault } });
      }
    }
    // Ranking de temporada (issue #120): todo jogo começa com a temporada do ano. O Admin cria as próximas.
    if ((await db.season.count({ where: { gameId: game.id } })) === 0) {
      await db.season.create({ data: { gameId: game.id, name: SEED_SEASON.name, startsAt: new Date(SEED_SEASON.startsAt), endsAt: new Date(SEED_SEASON.endsAt), createdById: SYSTEM_ID } });
    }
  }
}

/** Autor das linhas criadas pelo seed (não é um usuário). */
const SYSTEM_ID = '00000000-0000-0000-0000-000000000000';
/** 1º de janeiro, 0h de Brasília (03:00 UTC), até o próximo 1º de janeiro. */
export const SEED_SEASON = { name: 'Temporada 2026', startsAt: '2026-01-01T03:00:00.000Z', endsAt: '2027-01-01T03:00:00.000Z' } as const;

export async function seedUser(db: PrismaClient, u: SeedUser, passwordHash?: string): Promise<string> {
  const email = u.email.toLowerCase();
  const user = await db.user.upsert({
    where: { email },
    create: { email, nickname: u.nickname, nicknameKey: u.nickname.toLowerCase(), emailVerified: true, state: u.state, bio: u.bio, country: 'Brasil' },
    update: {},
  });
  // Senha de demonstração só para quem ainda não tem: o seed nunca troca uma senha já definida.
  if (passwordHash && !user.passwordHash) await db.user.update({ where: { id: user.id }, data: { passwordHash } });
  // Todo usuário tem PARTICIPANT (modelo de dados).
  for (const role of new Set([...u.roles, 'PARTICIPANT' as const])) {
    await db.userRole.upsert({ where: { userId_role: { userId: user.id, role } }, create: { userId: user.id, role }, update: {} });
  }
  if (u.roles.includes('ORGANIZER')) {
    await db.organizerLimits.upsert({
      where: { userId: user.id },
      create: { userId: user.id, verified: Boolean(u.verifiedOrganizer), maxActiveTournaments: u.verifiedOrganizer ? 10 : 3 },
      update: {},
    });
  }
  return user.id;
}

export async function seed(db: PrismaClient, profile: Profile): Promise<{ games: number; users: number }> {
  await seedCatalog(db);
  if (profile === 'production') {
    const emails = (process.env.SEED_SUPER_ADMIN_EMAILS ?? process.env.SEED_SUPER_ADMIN_EMAIL ?? '')
      .split(',')
      .map((email) => email.trim().toLowerCase())
      .filter(Boolean);
    if (emails.length === 0) throw new Error('Em produção, defina SEED_SUPER_ADMIN_EMAILS com os e-mails dos Super Admins.');
    // Senha inicial opcional: só vale para conta que ainda não tem senha (o seed nunca troca uma existente).
    const initialPassword = process.env.SEED_SUPER_ADMIN_PASSWORD;
    if (initialPassword !== undefined && initialPassword.length < 8) throw new Error('SEED_SUPER_ADMIN_PASSWORD precisa de pelo menos 8 caracteres.');
    const initialHash = initialPassword ? await hash(initialPassword, { memoryCost: 19_456, timeCost: 2, parallelism: 1 }) : undefined;
    for (const email of emails) {
      const nickname = email.split('@')[0]?.replace(/[^A-Za-z0-9_.-]/g, '').slice(0, 20) || 'SuperAdmin';
      await seedUser(db, { email, nickname, roles: ['SUPER_ADMIN', 'ADMIN'] }, initialHash);
    }
    return { games: GAMES.length, users: emails.length };
  }
  const demoPassword = process.env.SEED_DEMO_PASSWORD;
  if (demoPassword !== undefined && demoPassword.length < 8) throw new Error('SEED_DEMO_PASSWORD precisa de pelo menos 8 caracteres.');
  // Mesmos parâmetros Argon2id da API (OWASP: m=19 MiB, t=2, p=1).
  const passwordHash = demoPassword ? await hash(demoPassword, { memoryCost: 19_456, timeCost: 2, parallelism: 1 }) : undefined;
  for (const u of DEMO_USERS) await seedUser(db, u, passwordHash);
  return { games: GAMES.length, users: DEMO_USERS.length };
}

// Executado pela CLI (`prisma db seed`); importado nos testes sem rodar.
if (process.argv[1]?.replace(/\\/g, '/').endsWith('prisma/seed.ts')) {
  const profile = profileFromEnv();
  const db = createDb({ connectionString: process.env.DATABASE_URL_UNPOOLED ?? process.env.DATABASE_URL });
  seed(db, profile)
    .then((r) => console.log(`Seed (${profile}) concluído: ${r.games} jogos, ${r.users} contas.`))
    .catch((e: unknown) => {
      console.error(e instanceof Error ? e.message : e);
      process.exitCode = 1;
    })
    .finally(() => void db.$disconnect());
}
