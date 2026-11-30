import { z } from 'zod';
import { Id, IsoDateTime, Slug } from './common';
import { PublicUser } from './user';
import { ScoringModelInput, Tiebreaker } from './game';

export const TournamentStatus = z.enum([
  'DRAFT',
  'PUBLISHED',
  'REGISTRATION_OPEN',
  'REGISTRATION_CLOSED',
  'CHECK_IN',
  'IN_PROGRESS',
  'PAUSED',
  'FINISHED',
  'ARCHIVED',
  'CANCELLED',
]);
export type TournamentStatus = z.infer<typeof TournamentStatus>;

/**
 * Transições válidas do ciclo de vida (PRD §8.3). `REGISTRATION_CLOSED → REGISTRATION_OPEN` é reabrir as inscrições
 * (RN-16): só enquanto nenhuma chave foi confirmada — a API confere as fases.
 */
export const TOURNAMENT_TRANSITIONS: Record<TournamentStatus, TournamentStatus[]> = {
  DRAFT: ['PUBLISHED', 'CANCELLED'],
  PUBLISHED: ['REGISTRATION_OPEN', 'CANCELLED'],
  REGISTRATION_OPEN: ['REGISTRATION_CLOSED', 'CANCELLED'],
  REGISTRATION_CLOSED: ['REGISTRATION_OPEN', 'CHECK_IN', 'IN_PROGRESS', 'CANCELLED'],
  CHECK_IN: ['IN_PROGRESS', 'CANCELLED'],
  IN_PROGRESS: ['PAUSED', 'FINISHED'],
  PAUSED: ['IN_PROGRESS', 'CANCELLED'],
  FINISHED: ['ARCHIVED'],
  ARCHIVED: [],
  CANCELLED: [],
};
export function canTransition(from: TournamentStatus, to: TournamentStatus): boolean {
  return TOURNAMENT_TRANSITIONS[from].includes(to);
}
/** Estados que contam para o limite de campeonatos simultâneos (RN-10). */
export const ACTIVE_TOURNAMENT_STATUSES: TournamentStatus[] = ['PUBLISHED', 'REGISTRATION_OPEN', 'REGISTRATION_CLOSED', 'CHECK_IN', 'IN_PROGRESS', 'PAUSED'];

export const StageFormat = z.enum(['SINGLE_ELIM', 'DOUBLE_ELIM', 'GROUPS', 'ROUND_ROBIN', 'SWISS', 'BATTLE_ROYALE', 'TEAM_VS_TEAM']);
export type StageFormat = z.infer<typeof StageFormat>;

export const Seeding = z.enum(['RANDOM', 'RANKED', 'MANUAL']);
export type Seeding = z.infer<typeof Seeding>;

export const BestOf = z.union([z.literal(1), z.literal(3), z.literal(5), z.literal(7)]);
export type BestOf = z.infer<typeof BestOf>;

/** Configuração da fase. Cada formato usa um subconjunto dos campos. */
export const StageConfig = z.object({
  bestOf: BestOf.default(1),
  /** SINGLE_ELIM / TEAM_VS_TEAM: disputa de 3º lugar. */
  thirdPlace: z.boolean().default(false),
  /** DOUBLE_ELIM: se o vindo da chave de perdedores vencer a final, joga-se outra. */
  grandFinalReset: z.boolean().default(true),
  /** GROUPS: quantos grupos. */
  groupCount: z.number().int().min(1).max(64).default(4),
  /** GROUPS: dentro do grupo, duelos em pontos corridos ou quedas BR. */
  groupMode: z.enum(['DUEL', 'BATTLE_ROYALE']).default('DUEL'),
  /** ROUND_ROBIN / GROUPS (duelos): turno e returno. */
  doubleRound: z.boolean().default(false),
  /** SWISS: número de rodadas. */
  rounds: z.number().int().min(1).max(15).default(5),
  /** BATTLE_ROYALE / GROUPS (BR): quedas por sala. */
  drops: z.number().int().min(1).max(20).default(3),
  /** BATTLE_ROYALE: máximo de equipes por sala (ADR-0001: padrão 12). */
  lobbySize: z.number().int().min(2).max(100).default(12),
  /** Lançar kills por jogador para o ranking de MVP (RN-03). */
  killsPerPlayer: z.boolean().default(false),
  /** Multiplicador da última queda (1 = sem multiplicador). */
  lastDropMultiplier: z.number().min(1).max(5).default(1),
  /**
   * Modo de jogo desta fase (RN-19). Nulo = o modo do campeonato. Num campeonato de squad, uma fase
   * individual recebe os jogadores dos squads classificados na fase anterior.
   */
  gameModeId: Id.nullable().default(null),
});
export type StageConfig = z.infer<typeof StageConfig>;

/** Quem avança para a próxima fase. */
export const Qualification = z.object({
  type: z.enum(['TOP_N_PER_GROUP', 'TOP_N_OVERALL', 'WINNERS']),
  n: z.number().int().min(1).max(512),
  /** Completar a sala da próxima fase com os N melhores eliminados (ADR-0001: desligado por padrão). */
  repechage: z.number().int().min(0).max(64).default(0),
});
export type Qualification = z.infer<typeof Qualification>;

export const StageStatus = z.enum(['PENDING', 'ACTIVE', 'COMPLETED']);

export const Stage = z.object({
  id: Id,
  tournamentId: Id,
  order: z.number().int().min(1),
  name: z.string().min(1, 'Dê um nome à fase'),
  format: StageFormat,
  scoringModelId: Id,
  config: StageConfig,
  /** Nulo na última fase. */
  qualification: Qualification.nullable(),
  tiebreakers: z.array(Tiebreaker).min(1),
  seeding: Seeding,
  randomSeed: z.string().nullable(),
  status: StageStatus,
  lockedAt: IsoDateTime.nullable(),
});
export type Stage = z.infer<typeof Stage>;

export const StageInput = Stage.omit({ id: true, tournamentId: true, order: true, randomSeed: true, status: true, lockedAt: true }).extend({
  id: Id.optional(),
});
export type StageInput = z.infer<typeof StageInput>;

export const CheckInConfig = z.object({
  enabled: z.boolean().default(true),
  /** Janela: abre X min antes e fecha Y min antes da partida (PAR-07: ex. 30 a 10). */
  opensMinutesBefore: z.number().int().min(5).max(180).default(30),
  closesMinutesBefore: z.number().int().min(0).max(60).default(10),
  /** Em squads: todos precisam fazer check-in (padrão: só o capitão). */
  requireAllMembers: z.boolean().default(false),
});
export type CheckInConfig = z.infer<typeof CheckInConfig>;

export const ParticipantType = z.enum(['SOLO', 'TEAM']);

// ── Evento (ADR-0005) ────────────────────────────────────────────────
/** `SINGLE`: cada jogador participa de um só campeonato do evento. `MULTIPLE`: pode participar de vários. */
export const EventParticipationRule = z.enum(['SINGLE', 'MULTIPLE']);
export type EventParticipationRule = z.infer<typeof EventParticipationRule>;
/** O evento de um campeonato, como aparece na página dele. */
export const TournamentEventRef = z.object({ id: Id, slug: Slug, name: z.string(), participationRule: EventParticipationRule });
export type TournamentEventRef = z.infer<typeof TournamentEventRef>;

const tournamentBase = {
  id: Id,
  slug: Slug,
  name: z.string().min(3, 'O nome precisa de pelo menos 3 caracteres').max(80),
  gameId: Id,
  gameModeId: Id,
  ownerId: Id,
  status: TournamentStatus,
  participantType: ParticipantType,
  maxParticipants: z.number().int().min(2, 'Mínimo de 2 vagas').max(1024, 'Máximo de 1.024 vagas'),
  registrationOpensAt: IsoDateTime.nullable(),
  registrationClosesAt: IsoDateTime.nullable(),
  startsAt: IsoDateTime.nullable(),
  bannerUrl: z.string().nullable(),
  featured: z.boolean(),
  createdAt: IsoDateTime,
  updatedAt: IsoDateTime,
};

/** Versão resumida, para cards e listas. */
export const TournamentSummary = z.object({
  ...tournamentBase,
  gameName: z.string(),
  gameIcon: z.string(),
  /** Imagem do jogo no catálogo (nula: só o emoji). */
  gameCoverUrl: z.string().nullable(),
  modeName: z.string(),
  organizerNickname: z.string(),
  organizerVerified: z.boolean(),
  /** Vagas ocupadas (inscrições confirmadas + aguardando). */
  takenSlots: z.number().int(),
  free: z.boolean(),
});
export type TournamentSummary = z.infer<typeof TournamentSummary>;

export const Tournament = TournamentSummary.extend({
  /** HTML já sanitizado (lista de tags permitidas). */
  description: z.string(),
  rules: z.string(),
  prize: z.string(),
  /** Só links de Twitch e YouTube. */
  streamUrls: z.array(z.url()),
  manualApproval: z.boolean(),
  waitlistEnabled: z.boolean(),
  checkIn: CheckInConfig,
  rosterLockAt: IsoDateTime.nullable(),
  stages: z.array(Stage),
  organizer: PublicUser,
  /** Passo do assistente em que o rascunho parou (0 a 6). */
  draftStep: z.number().int().min(0).max(6),
  waitlistCount: z.number().int(),
  /** Evento que agrupa o campeonato (ADR-0005). Nulo ou ausente = campeonato avulso. */
  event: TournamentEventRef.nullable().optional(),
});
export type Tournament = z.infer<typeof Tournament>;

const STREAM_HOSTS = ['twitch.tv', 'www.twitch.tv', 'youtube.com', 'www.youtube.com', 'youtu.be', 'm.youtube.com'];
export function isAllowedStreamUrl(url: string): boolean {
  try {
    const u = new URL(url);
    return u.protocol === 'https:' && STREAM_HOSTS.includes(u.hostname);
  } catch {
    return false;
  }
}
export const StreamUrl = z.url('Informe um link válido').refine(isAllowedStreamUrl, 'Só aceitamos links da Twitch e do YouTube');

/** Tudo é opcional: o rascunho é salvo a cada passo do assistente. */
export const TournamentDraftInput = z.object({
  name: tournamentBase.name.optional(),
  description: z.string().max(20000).optional(),
  rules: z.string().max(50000).optional(),
  prize: z.string().max(2000).optional(),
  bannerUrl: z.string().nullable().optional(),
  streamUrls: z.array(StreamUrl).max(4).optional(),
  gameId: Id.optional(),
  gameModeId: Id.optional(),
  maxParticipants: tournamentBase.maxParticipants.optional(),
  registrationOpensAt: IsoDateTime.nullable().optional(),
  registrationClosesAt: IsoDateTime.nullable().optional(),
  startsAt: IsoDateTime.nullable().optional(),
  manualApproval: z.boolean().optional(),
  waitlistEnabled: z.boolean().optional(),
  checkIn: CheckInConfig.optional(),
  rosterLockAt: IsoDateTime.nullable().optional(),
  /** Evento do campeonato (ADR-0005); `null` tira o campeonato do evento. */
  eventId: Id.nullable().optional(),
  stages: z.array(StageInput).optional(),
  draftStep: z.number().int().min(0).max(6).optional(),
});
export type TournamentDraftInput = z.infer<typeof TournamentDraftInput>;

export const TournamentListQuery = z.object({
  q: z.string().optional(),
  game: z.string().optional(),
  mode: z.enum(['SOLO', 'TEAM']).optional(),
  status: z.enum(['open', 'upcoming', 'live', 'finished']).optional(),
  from: z.iso.date().optional(),
  slots: z.enum(['available']).optional(),
  verified: z.enum(['1']).optional(),
  featured: z.enum(['1']).optional(),
  cursor: z.string().optional(),
  limit: z.coerce.number().int().min(1).max(50).default(20),
});
export type TournamentListQuery = z.infer<typeof TournamentListQuery>;

export const TournamentTemplate = z.object({
  id: Id,
  /** Nulo = modelo da plataforma. */
  ownerId: Id.nullable(),
  name: z.string().min(1),
  description: z.string(),
  gameId: Id,
  gameModeId: Id,
  payload: TournamentDraftInput,
});
export type TournamentTemplate = z.infer<typeof TournamentTemplate>;

export const Announcement = z.object({
  id: Id,
  tournamentId: Id.nullable(),
  stageId: Id.nullable(),
  groupId: Id.nullable(),
  authorNickname: z.string(),
  title: z.string().min(1, 'Dê um título'),
  body: z.string().min(1, 'Escreva a mensagem'),
  createdAt: IsoDateTime,
});
export type Announcement = z.infer<typeof Announcement>;
export const AnnouncementInput = Announcement.pick({ title: true, body: true }).extend({ stageId: Id.nullable().default(null), groupId: Id.nullable().default(null) });

export const StaffRole = z.enum(['CO_ORGANIZER', 'MODERATOR']);
export const TournamentStaff = z.object({ userId: Id, nickname: z.string(), avatarUrl: z.string().nullable(), role: StaffRole, addedAt: IsoDateTime });
export type TournamentStaff = z.infer<typeof TournamentStaff>;

// ── Convite por link para a equipe do evento ─────────────────────────
/** Estado de um convite por link: vale, venceu, foi cancelado ou já foi usado todas as vezes. */
export const StaffInviteState = z.enum(['VALID', 'EXPIRED', 'REVOKED', 'EXHAUSTED']);
export type StaffInviteState = z.infer<typeof StaffInviteState>;

/** Criar um link para entrar na equipe de um campeonato. Validade e usos como o convite de papel (US-ADM-02). */
export const CreateStaffInviteInput = z.object({
  role: StaffRole,
  validity: z.enum(['1h', '24h', '7d']),
  maxUses: z.number().int().min(1, 'Mínimo de 1 uso').max(10, 'Máximo de 10 usos'),
});
export type CreateStaffInviteInput = z.infer<typeof CreateStaffInviteInput>;

export const TournamentStaffInvite = z.object({
  id: Id,
  tournamentId: Id,
  role: StaffRole,
  /** Link completo. Só vem na resposta da criação: o servidor guarda apenas o hash do token. */
  link: z.string().nullable(),
  maxUses: z.number().int(),
  uses: z.number().int(),
  state: StaffInviteState,
  createdByNickname: z.string(),
  createdAt: IsoDateTime,
  expiresAt: IsoDateTime,
});
export type TournamentStaffInvite = z.infer<typeof TournamentStaffInvite>;

/** Prévia pública do link (a tela mostra antes do login). */
export const StaffInvitePreview = z.object({
  tournament: z.object({ id: Id, slug: z.string(), name: z.string(), gameName: z.string() }),
  role: StaffRole,
  state: StaffInviteState,
  invitedBy: z.string(),
  expiresAt: IsoDateTime,
});
export type StaffInvitePreview = z.infer<typeof StaffInvitePreview>;

export const AcceptStaffInviteResponse = z.object({ tournamentId: Id, slug: z.string(), role: StaffRole });
export type AcceptStaffInviteResponse = z.infer<typeof AcceptStaffInviteResponse>;

/** Campeonato em que a pessoa faz parte da equipe (co-organizadora ou moderadora), para achar a gestão dele. */
export const MyStaffTournament = z.object({
  id: Id,
  slug: z.string(),
  name: z.string(),
  status: TournamentStatus,
  gameName: z.string(),
  startsAt: IsoDateTime.nullable(),
  role: StaffRole,
});
export type MyStaffTournament = z.infer<typeof MyStaffTournament>;

/** Abrir (ou reabrir) as inscrições. Reabrir pede a nova data de fechamento quando a antiga já passou (RN-16). */
export const OpenRegistrationInput = z.object({ registrationClosesAt: IsoDateTime.optional() });
export type OpenRegistrationInput = z.infer<typeof OpenRegistrationInput>;

/** Papel de quem está vendo naquele campeonato (para mostrar "Gerenciar campeonato"). Nulo = visitante ou participante. */
export const TournamentAccessLevel = z.enum(['OWNER', 'CO_ORGANIZER', 'MODERATOR', 'ADMIN']);
export type TournamentAccessLevel = z.infer<typeof TournamentAccessLevel>;
export const TournamentAccess = z.object({ access: TournamentAccessLevel.nullable() });
export type TournamentAccess = z.infer<typeof TournamentAccess>;

// ── Área do organizador (F1.6) ───────────────────────────────────────
/** Papel de quem está olhando o campeonato na área do organizador. */
export const TournamentAccessRole = z.enum(['OWNER', 'CO_ORGANIZER', 'MODERATOR', 'ADMIN']);
export type TournamentAccessRole = z.infer<typeof TournamentAccessRole>;

/** Linha de "Meus campeonatos" do organizador. */
export const OrganizerTournament = TournamentSummary.extend({
  access: TournamentAccessRole,
  /** Passo do assistente em que o rascunho parou (0 a 6). */
  draftStep: z.number().int().min(0).max(6),
  /** Inscrições aguardando aprovação manual. */
  pendingApprovals: z.number().int(),
  waitlistCount: z.number().int(),
  stageCount: z.number().int(),
  /** Evento do campeonato (ADR-0005), quando houver. */
  eventId: Id.nullable().optional(),
});
export type OrganizerTournament = z.infer<typeof OrganizerTournament>;

/** Detalhe do campeonato para quem organiza (com o papel de quem está olhando). */
export const OrganizerTournamentDetail = Tournament.extend({
  access: TournamentAccessRole,
  pendingApprovals: z.number().int(),
  /** Motivo informado no cancelamento, quando houver. */
  cancelReason: z.string().nullable(),
  /** Motivo da pausa em vigor (F2.3). Ausente ou nulo quando o campeonato não está pausado. */
  pauseReason: z.string().nullable().optional(),
});
export type OrganizerTournamentDetail = z.infer<typeof OrganizerTournamentDetail>;

/** Criação do rascunho: os campos do assistente e, opcionalmente, o modelo de origem. */
export const CreateTournamentInput = TournamentDraftInput.extend({ templateId: Id.optional() });
export type CreateTournamentInput = z.infer<typeof CreateTournamentInput>;

export const CancelTournamentInput = z.object({ reason: z.string().trim().min(3, 'Informe o motivo do cancelamento').max(500) });
export type CancelTournamentInput = z.infer<typeof CancelTournamentInput>;

/** Salvar um campeonato meu como modelo. */
export const SaveTemplateInput = z.object({
  tournamentId: Id,
  name: z.string().trim().min(3, 'O nome precisa de pelo menos 3 caracteres').max(80),
  description: z.string().trim().max(300).default(''),
});
export type SaveTemplateInput = z.infer<typeof SaveTemplateInput>;

/** Modelo de pontuação personalizado de um organizador, criado dentro de uma fase. */
export const CustomScoringModelInput = ScoringModelInput.omit({ isDefault: true }).extend({ gameId: Id });
export type CustomScoringModelInput = z.infer<typeof CustomScoringModelInput>;

// ── Operação do campeonato (F2.3) ────────────────────────────────────
/** Convite para a equipe do evento: por apelido, como co-organizador ou moderador (ORG-10). */
export const StaffInput = z.object({ nickname: z.string().trim().min(1, 'Informe o apelido de quem vai entrar na equipe').max(40), role: StaffRole });
export type StaffInput = z.infer<typeof StaffInput>;
export const StaffRoleInput = z.object({ role: StaffRole });
export type StaffRoleInput = z.infer<typeof StaffRoleInput>;
export type StaffRole = z.infer<typeof StaffRole>;

export type AnnouncementInput = z.infer<typeof AnnouncementInput>;

/** Pausar exige motivo (os inscritos são avisados); retomar aceita um recado opcional. */
export const PauseTournamentInput = z.object({ reason: z.string().trim().min(3, 'Informe o motivo da pausa').max(500) });
export type PauseTournamentInput = z.infer<typeof PauseTournamentInput>;
export const ResumeTournamentInput = z.object({ reason: z.string().trim().max(500).optional() });
export type ResumeTournamentInput = z.infer<typeof ResumeTournamentInput>;

/** Troca do modelo de pontuação de uma fase (RN-02: em fase em andamento, recalcula a fase inteira). */
export const StageScoringInput = z.object({ scoringModelId: Id });
export type StageScoringInput = z.infer<typeof StageScoringInput>;
