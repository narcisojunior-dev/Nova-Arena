/**
 * Tipos e utilidades compartilhados pelos módulos: o contexto do Hono, a leitura do corpo validada
 * pelo contrato e a resposta validada pelo contrato.
 */
import type { PrismaClient, Role } from '@nova/db';
import type { Context } from 'hono';
import type { ZodType } from 'zod';
import type { Env } from './env';
import { badRequest, fieldErrors, HttpProblem } from './errors';
import type { Logger } from './logger';
import type { BotCheck } from './auth/bot';
import type { BreachCheck } from './auth/password-policy';
import type { BlobStore } from './uploads/store';
import type { Cache } from './cache';
import type { Queue } from './jobs';
import type { TournamentAccess } from './auth/rbac';
import type { Mailer } from './mail';
import type { RateLimiter } from './security';
import type { Realtime } from './realtime';
import type { PushSender } from './modules/push/sender';

/** Verificação de uma dependência (banco, Redis, QStash): devolve ok ou lança com o motivo. */
export type DependencyCheck = (env: Env) => Promise<'ok' | 'not_configured'>;

export interface Dependencies {
  checks: { database: DependencyCheck; redis: DependencyCheck; qstash: DependencyCheck };
  /** Relógio injetável (testes). */
  now: () => Date;
  /** Banco (padrão: `db()` de `@nova/db`, criado na primeira chamada). */
  db: () => PrismaClient;
  /** Limite de tentativas (padrão: Upstash quando configurado; senão, em memória). */
  limiter: (env: Env) => RateLimiter;
  /** Envio de e-mail (padrão: `@nova/email`: Resend em produção, caixa de teste ou log fora dela). */
  mailer: (env: Env, log: Logger) => Mailer;
  /** Senha em vazamentos conhecidos (padrão: Have I Been Pwned por k-anonimato). */
  breached: BreachCheck;
  /** Robô no cadastro e na recuperação de senha (padrão: Vercel BotID). */
  botCheck: BotCheck;
  /** Arquivos (padrão: Vercel Blob). */
  blob: BlobStore;
  /** Cache das leituras públicas (padrão: Upstash Redis quando configurado; senão, memória). */
  cache: (env: Env) => Cache;
  /** Fila de jobs agendados (padrão: QStash; sem ele, só log e o Cron cobre). */
  queue: (env: Env, log: Logger) => Queue;
  /** Tempo real (padrão: Ably pela API REST; sem chave, só log). Publique depois do commit (`publish` de `notify.ts`). */
  realtime: (env: Env, log: Logger) => Realtime;
  /** Web Push no PWA (padrão: `web-push` com as chaves VAPID; sem elas, só log). Issue #109. */
  push: (env: Env, log: Logger) => PushSender;
  /** Avisa as páginas públicas em cache (ISR) que os dados mudaram. Padrão: nada (fora do Next). */
  revalidate: (tags: string[]) => void;
  /**
   * Erro inesperado (500) de rota ou job para o monitoramento de erros (issue #116). Padrão: nada; a rota do Next
   * liga o Sentry quando há `SENTRY_DSN`. Nunca lança.
   */
  reportError: (error: unknown, context: Record<string, string | number | null>) => void;
}

/** Sessão da requisição, carregada sob demanda por `currentUser(c)`. */
export interface SessionInfo {
  userId: string;
  sessionId: string;
  twoFactorVerified: boolean;
}

export interface AppEnv {
  Variables: {
    requestId: string;
    log: Logger;
    env: Env;
    deps: Dependencies;
    /** `undefined` = ainda não carregada; `null` = visitante. */
    session?: SessionInfo | null;
    /** Papéis globais, carregados por `currentRoles(c)`. */
    roles?: Role[];
    /** Preenchido por `requireTournamentAccess`. */
    tournamentAccess?: TournamentAccess;
    /** Corpo já lido e verificado de uma mensagem do QStash. */
    jobBody?: unknown;
  };
}

export type AppContext = Context<AppEnv>;

/** Lê o corpo JSON e valida pelo schema de `@nova/schemas`. Erro de campo → 400 `VALIDATION`. */
export async function body<T>(c: AppContext, schema: ZodType<T>): Promise<T> {
  let raw: unknown;
  try {
    raw = await c.req.json();
  } catch {
    throw badRequest('Corpo da requisição inválido.', 'INVALID_BODY');
  }
  const parsed = schema.safeParse(raw);
  if (!parsed.success) throw badRequest('Confira os campos destacados.', 'VALIDATION', fieldErrors(parsed.error));
  return parsed.data;
}

/** Como `body`, mas o corpo é opcional: requisição sem corpo vale como `{}`. */
export async function optionalBody<T>(c: AppContext, schema: ZodType<T>): Promise<T> {
  const text = await c.req.text();
  if (text.trim() === '') {
    const parsed = schema.safeParse({});
    if (!parsed.success) throw badRequest('Confira os campos destacados.', 'VALIDATION', fieldErrors(parsed.error));
    return parsed.data;
  }
  let raw: unknown;
  try {
    raw = JSON.parse(text);
  } catch {
    throw badRequest('Corpo da requisição inválido.', 'INVALID_BODY');
  }
  const parsed = schema.safeParse(raw);
  if (!parsed.success) throw badRequest('Confira os campos destacados.', 'VALIDATION', fieldErrors(parsed.error));
  return parsed.data;
}

/**
 * Responde validando pelo contrato (plano §4.3: 100% dos endpoints). Resposta fora do contrato vira 500
 * `CONTRACT_VIOLATION` — e quebra o teste de integração da rota — em vez de chegar torta na tela.
 */
export function respond<T>(c: AppContext, schema: ZodType<T>, data: T, status: 200 | 201 | 202 | 503 = 200): Response {
  const parsed = schema.safeParse(data);
  if (!parsed.success) {
    c.get('log').error('resposta fora do contrato', { path: c.req.path, errors: fieldErrors(parsed.error) });
    throw new HttpProblem(500, 'A API respondeu fora do contrato.', 'CONTRACT_VIOLATION');
  }
  return c.json(parsed.data as object, status);
}
