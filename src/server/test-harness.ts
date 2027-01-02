import type {
  AvailabilityDispatchSummary,
  LeagueDayAvailabilityDetail,
  PlayerAvailabilityUpdateResult,
  SchedulerTickResult,
} from "#/features/availability/availability.server.ts";
import {
  getLeagueDayAvailability,
  remindLeagueDayNonResponders,
  runAvailabilitySchedulerTick,
  sendLeagueDayAvailabilityAsk,
  submitPlayerAvailability,
} from "#/features/availability/availability.server.ts";
import {
  leagueDayAvailabilitySchema,
  submitAvailabilitySchema,
} from "#/features/availability/availability.schema.ts";
import {
  autoSuggestLineupSchema,
  leagueDayLineupKeySchema,
  publishLineupSchema,
  saveDraftLineupSchema,
  updatePublishedLineupSchema,
} from "#/features/lineups/lineups.schema.ts";
import type {
  LeagueDayLineupDetail,
  LineupPublishResult,
  LineupUpdateResult,
} from "#/features/lineups/lineups.server.ts";
import {
  autoSuggestDraftLineup,
  getLeagueDayLineup,
  publishLeagueDayLineup,
  saveDraftLineup,
  updatePublishedLineup,
} from "#/features/lineups/lineups.server.ts";
import type {
  AutoSuggestLineupInput,
  SaveDraftLineupInput,
  UpdatePublishedLineupInput,
} from "#/features/lineups/lineups.schema.ts";
import type {
  AssignSubToSlotInput,
  QuickAddGuestSubInput,
  SendSubInviteInput,
  SubInviteDecision,
} from "#/features/subs/subs.schema.ts";
import {
  assignSubToSlotSchema,
  cancelSubInviteSchema,
  quickAddGuestSubSchema,
  respondToSubInviteSchema,
  sendSubInviteSchema,
  subInviteTokenSchema,
} from "#/features/subs/subs.schema.ts";
import type {
  RespondToSubInviteResult,
  SendSubInviteResult,
  SubInviteView,
} from "#/features/subs/subs.server.ts";
import {
  assignSubToSlot,
  cancelSubInvite,
  getSubInviteByToken,
  quickAddGuestSub,
  respondToSubInvite,
  sendSubInvite,
} from "#/features/subs/subs.server.ts";
import type {
  MatchResultAuditEntry,
  MatchResultPayloadInput,
  MatchResultSummary,
  SeasonStandings,
} from "#/features/results/results.schema.ts";
import {
  organizerMatchResultKeySchema,
  organizerMatchResultLockSchema,
  organizerSubmitMatchResultSchema,
  playerSubmitMatchResultSchema,
  seasonStandingsKeySchema,
} from "#/features/results/results.schema.ts";
import {
  clearMatchResultAsOrganizer,
  getMatchResultAudit,
  getSeasonStandingsForOrganizer,
  setMatchResultLockAsOrganizer,
  submitMatchResultAsOrganizer,
  submitMatchResultAsPlayer,
} from "#/features/results/results.server.ts";
import type { AvailabilityResponse } from "./schema.ts";
import { resolve } from "node:path";
import type {
  ForgotPasswordInput,
  PlayerActivationInput,
  ResetPasswordInput,
  SignInInput,
  SignUpInput,
  SignUpPlayerInput,
} from "#/features/auth/auth.schema.ts";
import {
  forgotPasswordSchema,
  playerActivationSchema,
  resetPasswordSchema,
  signInSchema,
  signUpPlayerSchema,
  signUpSchema,
} from "#/features/auth/auth.schema.ts";
import type {
  AccountSession,
  OrganizerSession,
  PlayerSession,
} from "#/features/auth/auth.server.ts";
import {
  activatePlayerProfile as activatePlayerProfileAccount,
  getSessionAccount,
  getSessionOrganizer,
  requestOrganizerPasswordReset,
  requireAccount,
  requireOrganizer,
  requirePlayer,
  resetOrganizerPassword,
  signInAccount as signInAccountForRequest,
  signInOrganizer,
  signOutAccount,
  signUpPlayer as signUpPlayerAccount,
} from "#/features/auth/auth.server.ts";
import type {
  CreateOrganizerInviteInput,
  SignUpWithOrganizerInviteInput,
} from "#/features/auth/organizer-invites.schema.ts";
import {
  organizerInviteTokenSchema,
  signUpWithOrganizerInviteSchema,
} from "#/features/auth/organizer-invites.schema.ts";
import type {
  OrganizerInvitePreview,
  OrganizerInviteRecord,
} from "#/features/auth/organizer-invites.server.ts";
import {
  acceptOrganizerInvite,
  createOrganizerInvite,
  previewOrganizerInvite,
  signUpWithOrganizerInvite,
} from "#/features/auth/organizer-invites.server.ts";
import type {
  LeagueInput,
  SignUpWithCoOrganizerInviteInput,
} from "#/features/leagues/leagues.schema.ts";
import {
  inviteTokenSchema,
  leagueIdSchema,
  leagueInputSchema,
  removeOrganizerSchema,
  revokeInviteSchema,
  signUpWithCoOrganizerInviteSchema,
  updateLeagueSchema,
} from "#/features/leagues/leagues.schema.ts";
import type {
  InvitePreview,
  LeagueDetail,
  LeaguePendingInvite,
  LeagueSummary,
} from "#/features/leagues/leagues.server.ts";
import {
  acceptCoOrganizerInvite,
  createCoOrganizerInvite,
  createLeague,
  deleteLeague,
  getLeagueDetail,
  listOrganizerLeagues,
  previewCoOrganizerInvite,
  removeLeagueOrganizer,
  revokeCoOrganizerInvite,
  signUpWithCoOrganizerInvite,
  updateLeague,
} from "#/features/leagues/leagues.server.ts";
import type { BulkImportInput, PlayerInput } from "#/features/players/players.schema.ts";
import {
  bulkImportPlayersSchema,
  createPlayerSchema,
  playerActionSchema,
  playerMagicTokenSchema,
  setPlayerActiveSchema,
  setPlayerSubListSchema,
  updatePlayerSchema,
} from "#/features/players/players.schema.ts";
import type {
  BulkImportCommitResult,
  BulkImportPreview,
  LeaguePlayersResult,
  OrganizerPlayer,
  PlayerPortalView,
} from "#/features/players/players.server.ts";
import {
  commitBulkImportPlayers,
  createPlayer,
  getPlayerPortalByToken,
  listLeaguePlayers,
  previewBulkImportPlayers,
  regeneratePlayerMagicLink,
  revokePlayerMagicLink,
  setPlayerActive,
  setPlayerSubList,
  updatePlayer,
} from "#/features/players/players.server.ts";
import type {
  AddLeagueDayInput,
  CancelLeagueDayInput,
  CreateSeasonInput,
  GenerateLeagueDaysInput,
  RescheduleLeagueDayInput,
  UpdateLeagueDayInput,
  UpdateSeasonInput,
} from "#/features/seasons/seasons.schema.ts";
import {
  addLeagueDaySchema,
  cancelLeagueDaySchema,
  createSeasonSchema,
  createTeamMatchSchema,
  createTeamSchema,
  deleteTeamMatchSchema,
  enrollPoolPlayersSchema,
  enrollSeasonSubPlayersSchema,
  generateLeagueDaysSchema,
  generateTeamScheduleSchema,
  leagueDayActionSchema,
  removePoolPlayerSchema,
  removeSeasonSubPlayerSchema,
  rescheduleLeagueDaySchema,
  rolloverSeasonSchema,
  seasonActionSchema,
  seasonShareTokenSchema,
  setLeagueDayByeSchema,
  swapTeamMatchesBetweenDaysSchema,
  swapTeamMatchTeamsSchema,
  teamActionSchema,
  teamMemberSchema,
  updateLeagueDaySchema,
  updateSeasonSchema,
  updateTeamMatchSchema,
  updateTeamSchema,
} from "#/features/seasons/seasons.schema.ts";
import type {
  LeagueDayRainoutResult,
  PublicSeasonView,
  RolloverResult,
  SeasonDetail,
  SeasonLeagueDay,
  SeasonSummary,
  SeasonTeam,
} from "#/features/seasons/seasons.server.ts";
import {
  addLeagueDay,
  assignPlayerToTeam,
  cancelLeagueDay,
  createSeason,
  createTeam,
  createTeamMatch,
  deleteLeagueDay,
  deleteSeason,
  deleteTeam,
  deleteTeamMatch,
  enrollPoolPlayers,
  enrollSeasonSubPlayers,
  generateLeagueDays,
  generateTeamSchedule,
  getPublicSeasonByToken,
  getSeasonDetail,
  listLeagueSeasons,
  regenerateSeasonShareLink,
  removePlayerFromTeam,
  removePoolPlayer,
  removeSeasonSubPlayer,
  rescheduleLeagueDay,
  rolloverFromSeason,
  setLeagueDayBye,
  swapTeamMatchesBetweenDays,
  swapTeamMatchTeams,
  updateLeagueDay,
  updateSeason,
  updateTeam,
  updateTeamMatch,
} from "#/features/seasons/seasons.server.ts";
import type { FakeClock } from "./clock.ts";
import { createFakeClock } from "./clock.ts";
import type { Auth } from "./create-auth.ts";
import { createAuth } from "./create-auth.ts";
import type { Db, Sqlite } from "./db.ts";
import { createDb, openSqlite } from "./db.ts";
import { zodValidator } from "./errors.ts";
import { runMigrations } from "./migrate.ts";
import type { MemoryNotificationTransport } from "./notifications.ts";
import { createMemoryNotificationTransport } from "./notifications.ts";

const MIGRATIONS_FOLDER = resolve(import.meta.dirname, "../../drizzle");
const TEST_AUTH_SECRET = "drawsheet-test-secret-key-at-least-32-chars";

class CookieJar {
  private readonly cookies = new Map<string, string>();

  applyFromHeaders(responseHeaders: Headers): void {
    const setCookies = responseHeaders.getSetCookie();
    const entries =
      setCookies.length > 0
        ? setCookies
        : responseHeaders.get("set-cookie")
          ? [responseHeaders.get("set-cookie") ?? ""]
          : [];

    for (const raw of entries) {
      const firstPart = raw.split(";")[0]?.trim();
      if (!firstPart) {
        continue;
      }
      const eqIndex = firstPart.indexOf("=");
      if (eqIndex <= 0) {
        continue;
      }
      const name = firstPart.slice(0, eqIndex).trim();
      const value = firstPart.slice(eqIndex + 1).trim();
      if (value === "" || raw.toLowerCase().includes("max-age=0")) {
        this.cookies.delete(name);
      } else {
        this.cookies.set(name, value);
      }
    }
  }

  toHeaders(): Headers {
    const headers = new Headers();
    if (this.cookies.size > 0) {
      const serialized = Array.from(this.cookies.entries())
        .map(([k, v]) => `${k}=${v}`)
        .join("; ");
      headers.set("cookie", serialized);
    }
    return headers;
  }
}

export type TestVisitor = {
  getSessionAccount(): Promise<AccountSession | null>;
  requireAccount(): Promise<AccountSession>;
  getSessionOrganizer(): Promise<OrganizerSession | null>;
  requireOrganizer(): Promise<OrganizerSession>;
  requirePlayer(): Promise<PlayerSession>;
  signUp(input: SignUpInput): Promise<{ organizer: OrganizerSession }>;
  signUpPlayer(input: SignUpPlayerInput): Promise<{ account: AccountSession }>;
  signIn(input: SignInInput): Promise<{ organizer: OrganizerSession }>;
  signInAccount(input: SignInInput): Promise<{ account: AccountSession }>;
  activatePlayerProfile(input: PlayerActivationInput): Promise<{ account: AccountSession }>;
  previewOrganizerInvite(token: string): Promise<OrganizerInvitePreview>;
  acceptOrganizerInvite(
    token: string,
  ): Promise<{ account: AccountSession; alreadyOrganizer: boolean }>;
  signUpWithOrganizerInvite(
    input: SignUpWithOrganizerInviteInput,
  ): Promise<{ organizer: OrganizerSession; account: AccountSession }>;
  signOut(): Promise<void>;
  requestPasswordReset(input: ForgotPasswordInput): Promise<void>;
  resetPassword(input: ResetPasswordInput): Promise<void>;
  listLeagues(): Promise<Array<LeagueSummary>>;
  getLeague(leagueId: string): Promise<LeagueDetail>;
  createLeague(input: LeagueInput): Promise<LeagueDetail>;
  updateLeague(leagueId: string, input: LeagueInput): Promise<LeagueDetail>;
  deleteLeague(leagueId: string): Promise<void>;
  createCoOrganizerInvite(leagueId: string): Promise<{
    invite: LeaguePendingInvite;
    token: string;
    invitePath: string;
    inviteUrl: string;
  }>;
  revokeCoOrganizerInvite(leagueId: string, inviteId: string): Promise<void>;
  previewCoOrganizerInvite(token: string): Promise<InvitePreview>;
  acceptCoOrganizerInvite(
    token: string,
  ): Promise<{ leagueId: string; leagueName: string; alreadyOrganizer: boolean }>;
  signUpWithCoOrganizerInvite(
    input: SignUpWithCoOrganizerInviteInput,
  ): Promise<{ leagueId: string; leagueName: string; account: AccountSession }>;
  removeLeagueOrganizer(leagueId: string, targetUserId: string): Promise<void>;
  listPlayers(leagueId: string): Promise<LeaguePlayersResult>;
  createPlayer(leagueId: string, input: PlayerInput): Promise<OrganizerPlayer>;
  updatePlayer(leagueId: string, playerId: string, input: PlayerInput): Promise<OrganizerPlayer>;
  setPlayerActive(leagueId: string, playerId: string, active: boolean): Promise<OrganizerPlayer>;
  setPlayerSubList(
    leagueId: string,
    playerId: string,
    isSubList: boolean,
  ): Promise<OrganizerPlayer>;
  regeneratePlayerMagicLink(leagueId: string, playerId: string): Promise<OrganizerPlayer>;
  revokePlayerMagicLink(leagueId: string, playerId: string): Promise<OrganizerPlayer>;
  previewBulkImportPlayers(
    leagueId: string,
    input: Omit<BulkImportInput, "leagueId">,
  ): Promise<BulkImportPreview>;
  commitBulkImportPlayers(
    leagueId: string,
    input: Omit<BulkImportInput, "leagueId">,
  ): Promise<BulkImportCommitResult>;
  getPlayerPortalByToken(token: string): Promise<PlayerPortalView>;
  listSeasons(leagueId: string): Promise<Array<SeasonSummary>>;
  getSeasonDetail(leagueId: string, seasonId: string): Promise<SeasonDetail>;
  createSeason(leagueId: string, input: Omit<CreateSeasonInput, "leagueId">): Promise<SeasonDetail>;
  updateSeason(
    leagueId: string,
    seasonId: string,
    input: Omit<UpdateSeasonInput, "leagueId" | "seasonId">,
  ): Promise<SeasonDetail>;
  deleteSeason(leagueId: string, seasonId: string): Promise<void>;
  regenerateSeasonShareLink(leagueId: string, seasonId: string): Promise<SeasonSummary>;
  addLeagueDay(
    leagueId: string,
    seasonId: string,
    input: Omit<AddLeagueDayInput, "leagueId" | "seasonId">,
  ): Promise<SeasonLeagueDay>;
  generateLeagueDays(
    leagueId: string,
    seasonId: string,
    input: Omit<GenerateLeagueDaysInput, "leagueId" | "seasonId">,
  ): Promise<{ addedDays: Array<SeasonLeagueDay>; skippedDates: Array<string> }>;
  updateLeagueDay(
    leagueId: string,
    seasonId: string,
    leagueDayId: string,
    input: Omit<UpdateLeagueDayInput, "leagueId" | "seasonId" | "leagueDayId">,
  ): Promise<SeasonLeagueDay>;
  cancelLeagueDay(
    leagueId: string,
    seasonId: string,
    leagueDayId: string,
    input?: Omit<CancelLeagueDayInput, "leagueId" | "seasonId" | "leagueDayId">,
  ): Promise<LeagueDayRainoutResult>;
  rescheduleLeagueDay(
    leagueId: string,
    seasonId: string,
    leagueDayId: string,
    input: Omit<RescheduleLeagueDayInput, "leagueId" | "seasonId" | "leagueDayId">,
  ): Promise<LeagueDayRainoutResult>;
  deleteLeagueDay(leagueId: string, seasonId: string, leagueDayId: string): Promise<void>;
  createTeam(leagueId: string, seasonId: string, name: string): Promise<SeasonTeam>;
  updateTeam(leagueId: string, seasonId: string, teamId: string, name: string): Promise<SeasonTeam>;
  deleteTeam(leagueId: string, seasonId: string, teamId: string): Promise<void>;
  assignPlayerToTeam(
    leagueId: string,
    seasonId: string,
    teamId: string,
    playerId: string,
  ): Promise<SeasonTeam>;
  removePlayerFromTeam(
    leagueId: string,
    seasonId: string,
    teamId: string,
    playerId: string,
  ): Promise<void>;
  enrollPoolPlayers(
    leagueId: string,
    seasonId: string,
    playerIds: Array<string>,
  ): Promise<SeasonDetail>;
  removePoolPlayer(leagueId: string, seasonId: string, playerId: string): Promise<void>;
  enrollSeasonSubPlayers(
    leagueId: string,
    seasonId: string,
    playerIds: Array<string>,
  ): Promise<SeasonDetail>;
  removeSeasonSubPlayer(leagueId: string, seasonId: string, playerId: string): Promise<void>;
  rolloverFromSeason(
    leagueId: string,
    seasonId: string,
    sourceSeasonId: string,
  ): Promise<RolloverResult>;
  generateTeamSchedule(
    leagueId: string,
    seasonId: string,
    options?: { replaceExisting?: boolean },
  ): Promise<SeasonDetail>;
  createTeamMatch(
    leagueId: string,
    seasonId: string,
    input: { leagueDayId: string; teamAId: string; teamBId: string },
  ): Promise<SeasonDetail>;
  updateTeamMatch(
    leagueId: string,
    seasonId: string,
    teamMatchId: string,
    input: { leagueDayId: string; teamAId: string; teamBId: string },
  ): Promise<SeasonDetail>;
  deleteTeamMatch(leagueId: string, seasonId: string, teamMatchId: string): Promise<SeasonDetail>;
  swapTeamMatchTeams(
    leagueId: string,
    seasonId: string,
    input: { leagueDayId: string; firstTeamId: string; secondTeamId: string },
  ): Promise<SeasonDetail>;
  swapTeamMatchesBetweenDays(
    leagueId: string,
    seasonId: string,
    input: { firstMatchId: string; secondMatchId: string },
  ): Promise<SeasonDetail>;
  setLeagueDayBye(
    leagueId: string,
    seasonId: string,
    input: { leagueDayId: string; teamId: string | null },
  ): Promise<SeasonDetail>;
  getPublicSeasonByToken(token: string): Promise<PublicSeasonView>;
  submitPlayerAvailability(
    token: string,
    leagueDayId: string,
    response: AvailabilityResponse,
  ): Promise<PlayerAvailabilityUpdateResult>;
  getLeagueDayAvailability(
    leagueId: string,
    seasonId: string,
    leagueDayId: string,
  ): Promise<LeagueDayAvailabilityDetail>;
  sendLeagueDayAvailabilityAsk(
    leagueId: string,
    seasonId: string,
    leagueDayId: string,
  ): Promise<AvailabilityDispatchSummary>;
  remindLeagueDayNonResponders(
    leagueId: string,
    seasonId: string,
    leagueDayId: string,
  ): Promise<AvailabilityDispatchSummary>;
  getLeagueDayLineup(
    leagueId: string,
    seasonId: string,
    leagueDayId: string,
  ): Promise<LeagueDayLineupDetail>;
  saveDraftLineup(
    leagueId: string,
    seasonId: string,
    leagueDayId: string,
    input: Omit<SaveDraftLineupInput, "leagueId" | "seasonId" | "leagueDayId">,
  ): Promise<LeagueDayLineupDetail>;
  autoSuggestDraftLineup(
    leagueId: string,
    seasonId: string,
    leagueDayId: string,
    options?: Omit<AutoSuggestLineupInput, "leagueId" | "seasonId" | "leagueDayId">,
  ): Promise<LeagueDayLineupDetail>;
  publishLeagueDayLineup(
    leagueId: string,
    seasonId: string,
    leagueDayId: string,
    options?: { notifyByePlayers?: boolean },
  ): Promise<LineupPublishResult>;
  updatePublishedLineup(
    leagueId: string,
    seasonId: string,
    leagueDayId: string,
    input: Omit<UpdatePublishedLineupInput, "leagueId" | "seasonId" | "leagueDayId">,
  ): Promise<LineupUpdateResult>;
  quickAddGuestSub(
    leagueId: string,
    input: Omit<QuickAddGuestSubInput, "leagueId">,
  ): Promise<OrganizerPlayer>;
  assignSubToSlot(
    leagueId: string,
    seasonId: string,
    leagueDayId: string,
    input: Omit<AssignSubToSlotInput, "leagueId" | "seasonId" | "leagueDayId">,
  ): Promise<LeagueDayLineupDetail>;
  sendSubInvite(
    leagueId: string,
    seasonId: string,
    leagueDayId: string,
    input: Omit<SendSubInviteInput, "leagueId" | "seasonId" | "leagueDayId">,
  ): Promise<SendSubInviteResult>;
  cancelSubInvite(
    leagueId: string,
    seasonId: string,
    leagueDayId: string,
    inviteId: string,
  ): Promise<LeagueDayLineupDetail>;
  getSubInviteByToken(token: string): Promise<SubInviteView>;
  respondToSubInvite(token: string, decision: SubInviteDecision): Promise<RespondToSubInviteResult>;
  getSeasonStandings(leagueId: string, seasonId: string): Promise<SeasonStandings>;
  submitOrganizerMatchResult(
    leagueId: string,
    seasonId: string,
    matchId: string,
    input: MatchResultPayloadInput & { lock?: boolean },
  ): Promise<MatchResultSummary>;
  setMatchResultLock(
    leagueId: string,
    seasonId: string,
    matchId: string,
    isLocked: boolean,
  ): Promise<MatchResultSummary>;
  clearMatchResult(leagueId: string, seasonId: string, matchId: string): Promise<void>;
  getMatchResultAudit(
    leagueId: string,
    seasonId: string,
    matchId: string,
  ): Promise<{ result: MatchResultSummary | null; audit: Array<MatchResultAuditEntry> }>;
  submitPlayerMatchResult(
    token: string,
    matchId: string,
    input: MatchResultPayloadInput,
  ): Promise<MatchResultSummary>;
};

export type TestHarness = TestVisitor & {
  readonly db: Db;
  readonly sqlite: Sqlite;
  readonly auth: Auth;
  readonly clock: FakeClock;
  readonly notifications: MemoryNotificationTransport;
  createVisitor(): TestVisitor;
  createOrganizerInvite(input?: CreateOrganizerInviteInput): Promise<{
    invite: OrganizerInviteRecord;
    token: string;
    invitePath: string;
    inviteUrl: string;
  }>;
  runSchedulerTick(options?: { leagueId?: string }): Promise<SchedulerTickResult>;
  close(): void;
};

const validateLeagueInput = zodValidator(leagueInputSchema);
const validateLeagueId = zodValidator(leagueIdSchema);
const validateUpdateLeague = zodValidator(updateLeagueSchema);
const validateInviteToken = zodValidator(inviteTokenSchema);
const validateOrganizerInviteToken = zodValidator(organizerInviteTokenSchema);
const validateSignUpWithOrganizerInvite = zodValidator(signUpWithOrganizerInviteSchema);
const validateSignUpWithCoOrganizerInvite = zodValidator(signUpWithCoOrganizerInviteSchema);
const validateRevokeInvite = zodValidator(revokeInviteSchema);
const validateRemoveOrganizer = zodValidator(removeOrganizerSchema);
const validateCreatePlayer = zodValidator(createPlayerSchema);
const validateUpdatePlayer = zodValidator(updatePlayerSchema);
const validatePlayerAction = zodValidator(playerActionSchema);
const validateSetPlayerActive = zodValidator(setPlayerActiveSchema);
const validateSetPlayerSubList = zodValidator(setPlayerSubListSchema);
const validateBulkImportPlayers = zodValidator(bulkImportPlayersSchema);
const validatePlayerMagicToken = zodValidator(playerMagicTokenSchema);
const validateCreateSeason = zodValidator(createSeasonSchema);
const validateUpdateSeason = zodValidator(updateSeasonSchema);
const validateSeasonAction = zodValidator(seasonActionSchema);
const validateAddLeagueDay = zodValidator(addLeagueDaySchema);
const validateGenerateLeagueDays = zodValidator(generateLeagueDaysSchema);
const validateUpdateLeagueDay = zodValidator(updateLeagueDaySchema);
const validateCancelLeagueDay = zodValidator(cancelLeagueDaySchema);
const validateRescheduleLeagueDay = zodValidator(rescheduleLeagueDaySchema);
const validateLeagueDayAction = zodValidator(leagueDayActionSchema);
const validateCreateTeam = zodValidator(createTeamSchema);
const validateUpdateTeam = zodValidator(updateTeamSchema);
const validateTeamAction = zodValidator(teamActionSchema);
const validateTeamMember = zodValidator(teamMemberSchema);
const validateEnrollPoolPlayers = zodValidator(enrollPoolPlayersSchema);
const validateRemovePoolPlayer = zodValidator(removePoolPlayerSchema);
const validateEnrollSeasonSubPlayers = zodValidator(enrollSeasonSubPlayersSchema);
const validateRemoveSeasonSubPlayer = zodValidator(removeSeasonSubPlayerSchema);
const validateRolloverSeason = zodValidator(rolloverSeasonSchema);
const validateSeasonShareToken = zodValidator(seasonShareTokenSchema);
const validateGenerateTeamSchedule = zodValidator(generateTeamScheduleSchema);
const validateCreateTeamMatch = zodValidator(createTeamMatchSchema);
const validateUpdateTeamMatch = zodValidator(updateTeamMatchSchema);
const validateDeleteTeamMatch = zodValidator(deleteTeamMatchSchema);
const validateSwapTeamMatchTeams = zodValidator(swapTeamMatchTeamsSchema);
const validateSwapTeamMatchesBetweenDays = zodValidator(swapTeamMatchesBetweenDaysSchema);
const validateSetLeagueDayBye = zodValidator(setLeagueDayByeSchema);
const validateSubmitAvailability = zodValidator(submitAvailabilitySchema);
const validateLeagueDayAvailability = zodValidator(leagueDayAvailabilitySchema);
const validateLeagueDayLineupKey = zodValidator(leagueDayLineupKeySchema);
const validateSaveDraftLineup = zodValidator(saveDraftLineupSchema);
const validateAutoSuggestLineup = zodValidator(autoSuggestLineupSchema);
const validatePublishLineup = zodValidator(publishLineupSchema);
const validateUpdatePublishedLineup = zodValidator(updatePublishedLineupSchema);
const validateQuickAddGuestSub = zodValidator(quickAddGuestSubSchema);
const validateAssignSubToSlot = zodValidator(assignSubToSlotSchema);
const validateSendSubInvite = zodValidator(sendSubInviteSchema);
const validateCancelSubInvite = zodValidator(cancelSubInviteSchema);
const validateSubInviteToken = zodValidator(subInviteTokenSchema);
const validateRespondToSubInvite = zodValidator(respondToSubInviteSchema);
const validateOrganizerSubmitMatchResult = zodValidator(organizerSubmitMatchResultSchema);
const validateOrganizerMatchResultLock = zodValidator(organizerMatchResultLockSchema);
const validateOrganizerMatchResultKey = zodValidator(organizerMatchResultKeySchema);
const validateSeasonStandingsKey = zodValidator(seasonStandingsKeySchema);
const validatePlayerSubmitMatchResult = zodValidator(playerSubmitMatchResultSchema);

function createVisitor(
  auth: Auth,
  db: Db,
  clock: FakeClock,
  notifications: MemoryNotificationTransport,
  baseURL: string,
): TestVisitor {
  const jar = new CookieJar();

  return {
    getSessionAccount: () => getSessionAccount(auth, jar.toHeaders()),
    requireAccount: () => requireAccount(auth, jar.toHeaders()),
    getSessionOrganizer: () => getSessionOrganizer(auth, jar.toHeaders()),
    requireOrganizer: () => requireOrganizer(auth, jar.toHeaders()),
    requirePlayer: () => requirePlayer(auth, jar.toHeaders()),
    async signUp(input: SignUpInput) {
      const parsed = signUpSchema.parse(input);
      const minted = await createOrganizerInvite(db, clock, { email: parsed.email }, baseURL);
      const result = await signUpWithOrganizerInvite(
        auth,
        db,
        clock,
        { ...parsed, token: minted.token },
        jar.toHeaders(),
      );
      jar.applyFromHeaders(result.headers);
      return { organizer: result.organizer };
    },
    async signUpPlayer(input: SignUpPlayerInput) {
      const parsed = zodValidator(signUpPlayerSchema)(input);
      const result = await signUpPlayerAccount(auth, parsed, jar.toHeaders());
      jar.applyFromHeaders(result.headers);
      return { account: result.account };
    },
    async signIn(input: SignInInput) {
      const parsed = signInSchema.parse(input);
      const result = await signInOrganizer(auth, parsed, jar.toHeaders());
      jar.applyFromHeaders(result.headers);
      return { organizer: result.organizer };
    },
    async signInAccount(input: SignInInput) {
      const parsed = signInSchema.parse(input);
      const result = await signInAccountForRequest(auth, parsed, jar.toHeaders());
      jar.applyFromHeaders(result.headers);
      return { account: result.account };
    },
    async activatePlayerProfile(input: PlayerActivationInput) {
      const account = await requireAccount(auth, jar.toHeaders());
      const parsed = zodValidator(playerActivationSchema)(input);
      const updated = await activatePlayerProfileAccount(auth, account.id, parsed.adultConfirmed);
      return { account: updated };
    },
    async previewOrganizerInvite(token: string) {
      const parsed = validateOrganizerInviteToken({ token });
      return previewOrganizerInvite(db, clock, parsed.token);
    },
    async acceptOrganizerInvite(token: string) {
      const account = await requireAccount(auth, jar.toHeaders());
      const parsed = validateOrganizerInviteToken({ token });
      return acceptOrganizerInvite(db, clock, account.id, parsed.token);
    },
    async signUpWithOrganizerInvite(input: SignUpWithOrganizerInviteInput) {
      const parsed = validateSignUpWithOrganizerInvite(input);
      const result = await signUpWithOrganizerInvite(auth, db, clock, parsed, jar.toHeaders());
      jar.applyFromHeaders(result.headers);
      return { organizer: result.organizer, account: result.account };
    },
    async signOut() {
      const result = await signOutAccount(auth, jar.toHeaders());
      jar.applyFromHeaders(result.headers);
    },
    async requestPasswordReset(input: ForgotPasswordInput) {
      const parsed = forgotPasswordSchema.parse(input);
      await requestOrganizerPasswordReset(auth, parsed);
    },
    async resetPassword(input: ResetPasswordInput) {
      const parsed = resetPasswordSchema.parse(input);
      await resetOrganizerPassword(auth, parsed);
    },
    async listLeagues() {
      const organizer = await requireOrganizer(auth, jar.toHeaders());
      return listOrganizerLeagues(db, organizer.id);
    },
    async getLeague(leagueId: string) {
      const organizer = await requireOrganizer(auth, jar.toHeaders());
      const parsed = validateLeagueId({ leagueId });
      return getLeagueDetail(db, clock, organizer.id, parsed.leagueId);
    },
    async createLeague(input: LeagueInput) {
      const organizer = await requireOrganizer(auth, jar.toHeaders());
      const parsed = validateLeagueInput(input);
      return createLeague(db, clock, organizer.id, parsed);
    },
    async updateLeague(leagueId: string, input: LeagueInput) {
      const organizer = await requireOrganizer(auth, jar.toHeaders());
      const parsed = validateUpdateLeague({ ...input, leagueId });
      return updateLeague(db, clock, organizer.id, parsed.leagueId, parsed);
    },
    async deleteLeague(leagueId: string) {
      const organizer = await requireOrganizer(auth, jar.toHeaders());
      const parsed = validateLeagueId({ leagueId });
      return deleteLeague(db, organizer.id, parsed.leagueId);
    },
    async createCoOrganizerInvite(leagueId: string) {
      const organizer = await requireOrganizer(auth, jar.toHeaders());
      const parsed = validateLeagueId({ leagueId });
      return createCoOrganizerInvite(db, clock, organizer.id, parsed.leagueId, baseURL);
    },
    async revokeCoOrganizerInvite(leagueId: string, inviteId: string) {
      const organizer = await requireOrganizer(auth, jar.toHeaders());
      const parsed = validateRevokeInvite({ leagueId, inviteId });
      return revokeCoOrganizerInvite(db, clock, organizer.id, parsed.leagueId, parsed.inviteId);
    },
    async previewCoOrganizerInvite(token: string) {
      const parsed = validateInviteToken({ token });
      return previewCoOrganizerInvite(db, clock, parsed.token);
    },
    async acceptCoOrganizerInvite(token: string) {
      const account = await requireAccount(auth, jar.toHeaders());
      const parsed = validateInviteToken({ token });
      return acceptCoOrganizerInvite(db, clock, account.id, parsed.token);
    },
    async signUpWithCoOrganizerInvite(input: SignUpWithCoOrganizerInviteInput) {
      const parsed = validateSignUpWithCoOrganizerInvite(input);
      const result = await signUpWithCoOrganizerInvite(auth, db, clock, parsed, jar.toHeaders());
      jar.applyFromHeaders(result.headers);
      return {
        leagueId: result.leagueId,
        leagueName: result.leagueName,
        account: result.account,
      };
    },
    async removeLeagueOrganizer(leagueId: string, targetUserId: string) {
      const organizer = await requireOrganizer(auth, jar.toHeaders());
      const parsed = validateRemoveOrganizer({ leagueId, targetUserId });
      return removeLeagueOrganizer(db, organizer.id, parsed.leagueId, parsed.targetUserId);
    },
    async listPlayers(leagueId: string) {
      const organizer = await requireOrganizer(auth, jar.toHeaders());
      const parsed = validateLeagueId({ leagueId });
      return listLeaguePlayers(db, organizer.id, parsed.leagueId, baseURL);
    },
    async createPlayer(leagueId: string, input: PlayerInput) {
      const organizer = await requireOrganizer(auth, jar.toHeaders());
      const parsed = validateCreatePlayer({ ...input, leagueId });
      return createPlayer(db, clock, organizer.id, parsed.leagueId, parsed, baseURL);
    },
    async updatePlayer(leagueId: string, playerId: string, input: PlayerInput) {
      const organizer = await requireOrganizer(auth, jar.toHeaders());
      const parsed = validateUpdatePlayer({ ...input, leagueId, playerId });
      return updatePlayer(
        db,
        clock,
        organizer.id,
        parsed.leagueId,
        parsed.playerId,
        parsed,
        baseURL,
      );
    },
    async setPlayerActive(leagueId: string, playerId: string, active: boolean) {
      const organizer = await requireOrganizer(auth, jar.toHeaders());
      const parsed = validateSetPlayerActive({ leagueId, playerId, active });
      return setPlayerActive(
        db,
        clock,
        organizer.id,
        parsed.leagueId,
        parsed.playerId,
        parsed.active,
        baseURL,
      );
    },
    async setPlayerSubList(leagueId: string, playerId: string, isSubList: boolean) {
      const organizer = await requireOrganizer(auth, jar.toHeaders());
      const parsed = validateSetPlayerSubList({ leagueId, playerId, isSubList });
      return setPlayerSubList(
        db,
        clock,
        organizer.id,
        parsed.leagueId,
        parsed.playerId,
        parsed.isSubList,
        baseURL,
      );
    },
    async regeneratePlayerMagicLink(leagueId: string, playerId: string) {
      const organizer = await requireOrganizer(auth, jar.toHeaders());
      const parsed = validatePlayerAction({ leagueId, playerId });
      return regeneratePlayerMagicLink(
        db,
        clock,
        organizer.id,
        parsed.leagueId,
        parsed.playerId,
        baseURL,
      );
    },
    async revokePlayerMagicLink(leagueId: string, playerId: string) {
      const organizer = await requireOrganizer(auth, jar.toHeaders());
      const parsed = validatePlayerAction({ leagueId, playerId });
      return revokePlayerMagicLink(
        db,
        clock,
        organizer.id,
        parsed.leagueId,
        parsed.playerId,
        baseURL,
      );
    },
    async previewBulkImportPlayers(leagueId: string, input: Omit<BulkImportInput, "leagueId">) {
      const organizer = await requireOrganizer(auth, jar.toHeaders());
      const parsed = validateBulkImportPlayers({ ...input, leagueId });
      return previewBulkImportPlayers(db, organizer.id, parsed.leagueId, parsed);
    },
    async commitBulkImportPlayers(leagueId: string, input: Omit<BulkImportInput, "leagueId">) {
      const organizer = await requireOrganizer(auth, jar.toHeaders());
      const parsed = validateBulkImportPlayers({ ...input, leagueId });
      return commitBulkImportPlayers(db, clock, organizer.id, parsed.leagueId, parsed, baseURL);
    },
    async getPlayerPortalByToken(token: string) {
      const parsed = validatePlayerMagicToken({ token });
      return getPlayerPortalByToken(db, parsed.token, clock);
    },
    async listSeasons(leagueId: string) {
      const organizer = await requireOrganizer(auth, jar.toHeaders());
      const parsed = validateLeagueId({ leagueId });
      return listLeagueSeasons(db, organizer.id, parsed.leagueId, baseURL);
    },
    async getSeasonDetail(leagueId: string, seasonId: string) {
      const organizer = await requireOrganizer(auth, jar.toHeaders());
      const parsed = validateSeasonAction({ leagueId, seasonId });
      return getSeasonDetail(db, organizer.id, parsed.leagueId, parsed.seasonId, baseURL);
    },
    async createSeason(leagueId: string, input: Omit<CreateSeasonInput, "leagueId">) {
      const organizer = await requireOrganizer(auth, jar.toHeaders());
      const parsed = validateCreateSeason({ ...input, leagueId });
      return createSeason(db, clock, organizer.id, parsed.leagueId, parsed, baseURL);
    },
    async updateSeason(
      leagueId: string,
      seasonId: string,
      input: Omit<UpdateSeasonInput, "leagueId" | "seasonId">,
    ) {
      const organizer = await requireOrganizer(auth, jar.toHeaders());
      const parsed = validateUpdateSeason({ ...input, leagueId, seasonId });
      return updateSeason(
        db,
        clock,
        organizer.id,
        parsed.leagueId,
        parsed.seasonId,
        parsed,
        baseURL,
      );
    },
    async deleteSeason(leagueId: string, seasonId: string) {
      const organizer = await requireOrganizer(auth, jar.toHeaders());
      const parsed = validateSeasonAction({ leagueId, seasonId });
      return deleteSeason(db, organizer.id, parsed.leagueId, parsed.seasonId);
    },
    async regenerateSeasonShareLink(leagueId: string, seasonId: string) {
      const organizer = await requireOrganizer(auth, jar.toHeaders());
      const parsed = validateSeasonAction({ leagueId, seasonId });
      return regenerateSeasonShareLink(
        db,
        clock,
        organizer.id,
        parsed.leagueId,
        parsed.seasonId,
        baseURL,
      );
    },
    async addLeagueDay(
      leagueId: string,
      seasonId: string,
      input: Omit<AddLeagueDayInput, "leagueId" | "seasonId">,
    ) {
      const organizer = await requireOrganizer(auth, jar.toHeaders());
      const parsed = validateAddLeagueDay({ ...input, leagueId, seasonId });
      return addLeagueDay(db, clock, organizer.id, parsed.leagueId, parsed.seasonId, parsed);
    },
    async generateLeagueDays(
      leagueId: string,
      seasonId: string,
      input: Omit<GenerateLeagueDaysInput, "leagueId" | "seasonId">,
    ) {
      const organizer = await requireOrganizer(auth, jar.toHeaders());
      const parsed = validateGenerateLeagueDays({ ...input, leagueId, seasonId });
      return generateLeagueDays(db, clock, organizer.id, parsed.leagueId, parsed.seasonId, parsed);
    },
    async updateLeagueDay(
      leagueId: string,
      seasonId: string,
      leagueDayId: string,
      input: Omit<UpdateLeagueDayInput, "leagueId" | "seasonId" | "leagueDayId">,
    ) {
      const organizer = await requireOrganizer(auth, jar.toHeaders());
      const parsed = validateUpdateLeagueDay({ ...input, leagueId, seasonId, leagueDayId });
      return updateLeagueDay(
        db,
        clock,
        organizer.id,
        parsed.leagueId,
        parsed.seasonId,
        parsed.leagueDayId,
        parsed,
      );
    },
    async cancelLeagueDay(
      leagueId: string,
      seasonId: string,
      leagueDayId: string,
      input?: Omit<CancelLeagueDayInput, "leagueId" | "seasonId" | "leagueDayId">,
    ) {
      const organizer = await requireOrganizer(auth, jar.toHeaders());
      const parsed = validateCancelLeagueDay({
        ...input,
        leagueId,
        seasonId,
        leagueDayId,
      });
      return cancelLeagueDay(
        db,
        clock,
        notifications,
        organizer.id,
        parsed.leagueId,
        parsed.seasonId,
        parsed.leagueDayId,
        parsed,
        baseURL,
      );
    },
    async rescheduleLeagueDay(
      leagueId: string,
      seasonId: string,
      leagueDayId: string,
      input: Omit<RescheduleLeagueDayInput, "leagueId" | "seasonId" | "leagueDayId">,
    ) {
      const organizer = await requireOrganizer(auth, jar.toHeaders());
      const parsed = validateRescheduleLeagueDay({
        ...input,
        leagueId,
        seasonId,
        leagueDayId,
      });
      return rescheduleLeagueDay(
        db,
        clock,
        notifications,
        organizer.id,
        parsed.leagueId,
        parsed.seasonId,
        parsed.leagueDayId,
        parsed,
        baseURL,
      );
    },
    async deleteLeagueDay(leagueId: string, seasonId: string, leagueDayId: string) {
      const organizer = await requireOrganizer(auth, jar.toHeaders());
      const parsed = validateLeagueDayAction({ leagueId, seasonId, leagueDayId });
      return deleteLeagueDay(
        db,
        organizer.id,
        parsed.leagueId,
        parsed.seasonId,
        parsed.leagueDayId,
      );
    },
    async createTeam(leagueId: string, seasonId: string, name: string) {
      const organizer = await requireOrganizer(auth, jar.toHeaders());
      const parsed = validateCreateTeam({ leagueId, seasonId, name });
      return createTeam(db, clock, organizer.id, parsed.leagueId, parsed.seasonId, parsed.name);
    },
    async updateTeam(leagueId: string, seasonId: string, teamId: string, name: string) {
      const organizer = await requireOrganizer(auth, jar.toHeaders());
      const parsed = validateUpdateTeam({ leagueId, seasonId, teamId, name });
      return updateTeam(
        db,
        clock,
        organizer.id,
        parsed.leagueId,
        parsed.seasonId,
        parsed.teamId,
        parsed.name,
      );
    },
    async deleteTeam(leagueId: string, seasonId: string, teamId: string) {
      const organizer = await requireOrganizer(auth, jar.toHeaders());
      const parsed = validateTeamAction({ leagueId, seasonId, teamId });
      return deleteTeam(db, organizer.id, parsed.leagueId, parsed.seasonId, parsed.teamId);
    },
    async assignPlayerToTeam(leagueId: string, seasonId: string, teamId: string, playerId: string) {
      const organizer = await requireOrganizer(auth, jar.toHeaders());
      const parsed = validateTeamMember({ leagueId, seasonId, teamId, playerId });
      return assignPlayerToTeam(
        db,
        clock,
        organizer.id,
        parsed.leagueId,
        parsed.seasonId,
        parsed.teamId,
        parsed.playerId,
      );
    },
    async removePlayerFromTeam(
      leagueId: string,
      seasonId: string,
      teamId: string,
      playerId: string,
    ) {
      const organizer = await requireOrganizer(auth, jar.toHeaders());
      const parsed = validateTeamMember({ leagueId, seasonId, teamId, playerId });
      return removePlayerFromTeam(
        db,
        organizer.id,
        parsed.leagueId,
        parsed.seasonId,
        parsed.teamId,
        parsed.playerId,
      );
    },
    async enrollPoolPlayers(leagueId: string, seasonId: string, playerIds: Array<string>) {
      const organizer = await requireOrganizer(auth, jar.toHeaders());
      const parsed = validateEnrollPoolPlayers({ leagueId, seasonId, playerIds });
      return enrollPoolPlayers(
        db,
        clock,
        organizer.id,
        parsed.leagueId,
        parsed.seasonId,
        parsed.playerIds,
      );
    },
    async removePoolPlayer(leagueId: string, seasonId: string, playerId: string) {
      const organizer = await requireOrganizer(auth, jar.toHeaders());
      const parsed = validateRemovePoolPlayer({ leagueId, seasonId, playerId });
      return removePoolPlayer(db, organizer.id, parsed.leagueId, parsed.seasonId, parsed.playerId);
    },
    async enrollSeasonSubPlayers(leagueId: string, seasonId: string, playerIds: Array<string>) {
      const organizer = await requireOrganizer(auth, jar.toHeaders());
      const parsed = validateEnrollSeasonSubPlayers({ leagueId, seasonId, playerIds });
      return enrollSeasonSubPlayers(
        db,
        clock,
        organizer.id,
        parsed.leagueId,
        parsed.seasonId,
        parsed.playerIds,
      );
    },
    async removeSeasonSubPlayer(leagueId: string, seasonId: string, playerId: string) {
      const organizer = await requireOrganizer(auth, jar.toHeaders());
      const parsed = validateRemoveSeasonSubPlayer({ leagueId, seasonId, playerId });
      return removeSeasonSubPlayer(
        db,
        organizer.id,
        parsed.leagueId,
        parsed.seasonId,
        parsed.playerId,
      );
    },
    async rolloverFromSeason(leagueId: string, seasonId: string, sourceSeasonId: string) {
      const organizer = await requireOrganizer(auth, jar.toHeaders());
      const parsed = validateRolloverSeason({ leagueId, seasonId, sourceSeasonId });
      return rolloverFromSeason(
        db,
        clock,
        organizer.id,
        parsed.leagueId,
        parsed.seasonId,
        parsed.sourceSeasonId,
        baseURL,
      );
    },
    async getPublicSeasonByToken(token: string) {
      const parsed = validateSeasonShareToken({ token });
      return getPublicSeasonByToken(db, parsed.token);
    },
    async generateTeamSchedule(
      leagueId: string,
      seasonId: string,
      options?: { replaceExisting?: boolean },
    ) {
      const organizer = await requireOrganizer(auth, jar.toHeaders());
      const parsed = validateGenerateTeamSchedule({
        leagueId,
        seasonId,
        replaceExisting: options?.replaceExisting,
      });
      return generateTeamSchedule(
        db,
        clock,
        organizer.id,
        parsed.leagueId,
        parsed.seasonId,
        { replaceExisting: parsed.replaceExisting },
        baseURL,
      );
    },
    async createTeamMatch(
      leagueId: string,
      seasonId: string,
      input: { leagueDayId: string; teamAId: string; teamBId: string },
    ) {
      const organizer = await requireOrganizer(auth, jar.toHeaders());
      const parsed = validateCreateTeamMatch({ ...input, leagueId, seasonId });
      return createTeamMatch(
        db,
        clock,
        organizer.id,
        parsed.leagueId,
        parsed.seasonId,
        {
          leagueDayId: parsed.leagueDayId,
          teamAId: parsed.teamAId,
          teamBId: parsed.teamBId,
        },
        baseURL,
      );
    },
    async updateTeamMatch(
      leagueId: string,
      seasonId: string,
      teamMatchId: string,
      input: { leagueDayId: string; teamAId: string; teamBId: string },
    ) {
      const organizer = await requireOrganizer(auth, jar.toHeaders());
      const parsed = validateUpdateTeamMatch({ ...input, leagueId, seasonId, teamMatchId });
      return updateTeamMatch(
        db,
        clock,
        organizer.id,
        parsed.leagueId,
        parsed.seasonId,
        parsed.teamMatchId,
        {
          leagueDayId: parsed.leagueDayId,
          teamAId: parsed.teamAId,
          teamBId: parsed.teamBId,
        },
        baseURL,
      );
    },
    async deleteTeamMatch(leagueId: string, seasonId: string, teamMatchId: string) {
      const organizer = await requireOrganizer(auth, jar.toHeaders());
      const parsed = validateDeleteTeamMatch({ leagueId, seasonId, teamMatchId });
      return deleteTeamMatch(
        db,
        organizer.id,
        parsed.leagueId,
        parsed.seasonId,
        parsed.teamMatchId,
        baseURL,
      );
    },
    async swapTeamMatchTeams(
      leagueId: string,
      seasonId: string,
      input: { leagueDayId: string; firstTeamId: string; secondTeamId: string },
    ) {
      const organizer = await requireOrganizer(auth, jar.toHeaders());
      const parsed = validateSwapTeamMatchTeams({ ...input, leagueId, seasonId });
      return swapTeamMatchTeams(
        db,
        clock,
        organizer.id,
        parsed.leagueId,
        parsed.seasonId,
        {
          leagueDayId: parsed.leagueDayId,
          firstTeamId: parsed.firstTeamId,
          secondTeamId: parsed.secondTeamId,
        },
        baseURL,
      );
    },
    async swapTeamMatchesBetweenDays(
      leagueId: string,
      seasonId: string,
      input: { firstMatchId: string; secondMatchId: string },
    ) {
      const organizer = await requireOrganizer(auth, jar.toHeaders());
      const parsed = validateSwapTeamMatchesBetweenDays({ ...input, leagueId, seasonId });
      return swapTeamMatchesBetweenDays(
        db,
        clock,
        organizer.id,
        parsed.leagueId,
        parsed.seasonId,
        {
          firstMatchId: parsed.firstMatchId,
          secondMatchId: parsed.secondMatchId,
        },
        baseURL,
      );
    },
    async setLeagueDayBye(
      leagueId: string,
      seasonId: string,
      input: { leagueDayId: string; teamId: string | null },
    ) {
      const organizer = await requireOrganizer(auth, jar.toHeaders());
      const parsed = validateSetLeagueDayBye({ ...input, leagueId, seasonId });
      return setLeagueDayBye(
        db,
        clock,
        organizer.id,
        parsed.leagueId,
        parsed.seasonId,
        {
          leagueDayId: parsed.leagueDayId,
          teamId: parsed.teamId,
        },
        baseURL,
      );
    },
    async submitPlayerAvailability(
      token: string,
      leagueDayId: string,
      response: AvailabilityResponse,
    ) {
      const parsed = validateSubmitAvailability({ token, leagueDayId, response });
      return submitPlayerAvailability(db, clock, parsed, { notifications, baseURL });
    },
    async getLeagueDayAvailability(leagueId: string, seasonId: string, leagueDayId: string) {
      const organizer = await requireOrganizer(auth, jar.toHeaders());
      const parsed = validateLeagueDayAvailability({ leagueId, seasonId, leagueDayId });
      return getLeagueDayAvailability(
        db,
        organizer.id,
        parsed.leagueId,
        parsed.seasonId,
        parsed.leagueDayId,
      );
    },
    async sendLeagueDayAvailabilityAsk(leagueId: string, seasonId: string, leagueDayId: string) {
      const organizer = await requireOrganizer(auth, jar.toHeaders());
      const parsed = validateLeagueDayAvailability({ leagueId, seasonId, leagueDayId });
      return sendLeagueDayAvailabilityAsk(
        db,
        clock,
        notifications,
        organizer.id,
        parsed.leagueId,
        parsed.seasonId,
        parsed.leagueDayId,
        baseURL,
      );
    },
    async remindLeagueDayNonResponders(leagueId: string, seasonId: string, leagueDayId: string) {
      const organizer = await requireOrganizer(auth, jar.toHeaders());
      const parsed = validateLeagueDayAvailability({ leagueId, seasonId, leagueDayId });
      return remindLeagueDayNonResponders(
        db,
        clock,
        notifications,
        organizer.id,
        parsed.leagueId,
        parsed.seasonId,
        parsed.leagueDayId,
        baseURL,
      );
    },
    async getLeagueDayLineup(leagueId: string, seasonId: string, leagueDayId: string) {
      const organizer = await requireOrganizer(auth, jar.toHeaders());
      const parsed = validateLeagueDayLineupKey({ leagueId, seasonId, leagueDayId });
      return getLeagueDayLineup(
        db,
        organizer.id,
        parsed.leagueId,
        parsed.seasonId,
        parsed.leagueDayId,
      );
    },
    async saveDraftLineup(
      leagueId: string,
      seasonId: string,
      leagueDayId: string,
      input: Omit<SaveDraftLineupInput, "leagueId" | "seasonId" | "leagueDayId">,
    ) {
      const organizer = await requireOrganizer(auth, jar.toHeaders());
      const parsed = validateSaveDraftLineup({ ...input, leagueId, seasonId, leagueDayId });
      return saveDraftLineup(
        db,
        clock,
        organizer.id,
        parsed.leagueId,
        parsed.seasonId,
        parsed.leagueDayId,
        parsed,
      );
    },
    async autoSuggestDraftLineup(
      leagueId: string,
      seasonId: string,
      leagueDayId: string,
      options?: Omit<AutoSuggestLineupInput, "leagueId" | "seasonId" | "leagueDayId">,
    ) {
      const organizer = await requireOrganizer(auth, jar.toHeaders());
      const parsed = validateAutoSuggestLineup({ ...options, leagueId, seasonId, leagueDayId });
      return autoSuggestDraftLineup(
        db,
        clock,
        organizer.id,
        parsed.leagueId,
        parsed.seasonId,
        parsed.leagueDayId,
        parsed.poolCourtSlots ? { poolCourtSlots: parsed.poolCourtSlots } : undefined,
      );
    },
    async publishLeagueDayLineup(
      leagueId: string,
      seasonId: string,
      leagueDayId: string,
      options?: { notifyByePlayers?: boolean },
    ) {
      const organizer = await requireOrganizer(auth, jar.toHeaders());
      const parsed = validatePublishLineup({
        leagueId,
        seasonId,
        leagueDayId,
        notifyByePlayers: options?.notifyByePlayers ?? false,
      });
      return publishLeagueDayLineup(
        db,
        clock,
        notifications,
        organizer.id,
        parsed.leagueId,
        parsed.seasonId,
        parsed.leagueDayId,
        {
          notifyByePlayers: parsed.notifyByePlayers,
          baseURL,
        },
      );
    },
    async updatePublishedLineup(
      leagueId: string,
      seasonId: string,
      leagueDayId: string,
      input: Omit<UpdatePublishedLineupInput, "leagueId" | "seasonId" | "leagueDayId">,
    ) {
      const organizer = await requireOrganizer(auth, jar.toHeaders());
      const parsed = validateUpdatePublishedLineup({ ...input, leagueId, seasonId, leagueDayId });
      return updatePublishedLineup(
        db,
        clock,
        notifications,
        organizer.id,
        parsed.leagueId,
        parsed.seasonId,
        parsed.leagueDayId,
        parsed,
        baseURL,
      );
    },
    async quickAddGuestSub(leagueId: string, input: Omit<QuickAddGuestSubInput, "leagueId">) {
      const organizer = await requireOrganizer(auth, jar.toHeaders());
      const parsed = validateQuickAddGuestSub({ ...input, leagueId });
      return quickAddGuestSub(db, clock, organizer.id, parsed.leagueId, parsed, baseURL);
    },
    async assignSubToSlot(
      leagueId: string,
      seasonId: string,
      leagueDayId: string,
      input: Omit<AssignSubToSlotInput, "leagueId" | "seasonId" | "leagueDayId">,
    ) {
      const organizer = await requireOrganizer(auth, jar.toHeaders());
      const parsed = validateAssignSubToSlot({ ...input, leagueId, seasonId, leagueDayId });
      return assignSubToSlot(
        db,
        clock,
        notifications,
        organizer.id,
        parsed.leagueId,
        parsed.seasonId,
        parsed.leagueDayId,
        parsed,
        baseURL,
      );
    },
    async sendSubInvite(
      leagueId: string,
      seasonId: string,
      leagueDayId: string,
      input: Omit<SendSubInviteInput, "leagueId" | "seasonId" | "leagueDayId">,
    ) {
      const organizer = await requireOrganizer(auth, jar.toHeaders());
      const parsed = validateSendSubInvite({ ...input, leagueId, seasonId, leagueDayId });
      return sendSubInvite(
        db,
        clock,
        notifications,
        organizer.id,
        parsed.leagueId,
        parsed.seasonId,
        parsed.leagueDayId,
        parsed,
        baseURL,
      );
    },
    async cancelSubInvite(
      leagueId: string,
      seasonId: string,
      leagueDayId: string,
      inviteId: string,
    ) {
      const organizer = await requireOrganizer(auth, jar.toHeaders());
      const parsed = validateCancelSubInvite({ leagueId, seasonId, leagueDayId, inviteId });
      return cancelSubInvite(
        db,
        clock,
        organizer.id,
        parsed.leagueId,
        parsed.seasonId,
        parsed.leagueDayId,
        parsed.inviteId,
      );
    },
    async getSubInviteByToken(token: string) {
      const parsed = validateSubInviteToken({ token });
      return getSubInviteByToken(db, parsed.token, clock);
    },
    async respondToSubInvite(token: string, decision: SubInviteDecision) {
      const parsed = validateRespondToSubInvite({ token, decision });
      return respondToSubInvite(db, clock, notifications, parsed, baseURL);
    },
    async getSeasonStandings(leagueId: string, seasonId: string) {
      const organizer = await requireOrganizer(auth, jar.toHeaders());
      const parsed = validateSeasonStandingsKey({ leagueId, seasonId });
      return getSeasonStandingsForOrganizer(db, organizer.id, parsed.leagueId, parsed.seasonId);
    },
    async submitOrganizerMatchResult(
      leagueId: string,
      seasonId: string,
      matchId: string,
      input: MatchResultPayloadInput & { lock?: boolean },
    ) {
      const organizer = await requireOrganizer(auth, jar.toHeaders());
      const parsed = validateOrganizerSubmitMatchResult({
        ...input,
        leagueId,
        seasonId,
        matchId,
      });
      return submitMatchResultAsOrganizer(db, clock, organizer.id, parsed);
    },
    async setMatchResultLock(
      leagueId: string,
      seasonId: string,
      matchId: string,
      isLocked: boolean,
    ) {
      const organizer = await requireOrganizer(auth, jar.toHeaders());
      const parsed = validateOrganizerMatchResultLock({ leagueId, seasonId, matchId, isLocked });
      return setMatchResultLockAsOrganizer(db, clock, organizer.id, parsed);
    },
    async clearMatchResult(leagueId: string, seasonId: string, matchId: string) {
      const organizer = await requireOrganizer(auth, jar.toHeaders());
      const parsed = validateOrganizerMatchResultKey({ leagueId, seasonId, matchId });
      return clearMatchResultAsOrganizer(db, clock, organizer.id, parsed);
    },
    async getMatchResultAudit(leagueId: string, seasonId: string, matchId: string) {
      const organizer = await requireOrganizer(auth, jar.toHeaders());
      const parsed = validateOrganizerMatchResultKey({ leagueId, seasonId, matchId });
      return getMatchResultAudit(
        db,
        organizer.id,
        parsed.leagueId,
        parsed.seasonId,
        parsed.matchId,
      );
    },
    async submitPlayerMatchResult(token: string, matchId: string, input: MatchResultPayloadInput) {
      const parsed = validatePlayerSubmitMatchResult({ ...input, token, matchId });
      return submitMatchResultAsPlayer(db, clock, parsed);
    },
  };
}

export function createTestHarness(options?: {
  now?: Date | string;
  baseURL?: string;
}): TestHarness {
  const sqlite = openSqlite(":memory:");
  const db = createDb(sqlite);
  runMigrations(sqlite, db, { migrationsFolder: MIGRATIONS_FOLDER });

  const baseURL = options?.baseURL ?? "http://localhost:3000";
  const clock = createFakeClock(options?.now ?? "2026-04-01T12:00:00.000Z");
  const notifications = createMemoryNotificationTransport(clock);
  const auth = createAuth({
    db,
    baseURL,
    secret: TEST_AUTH_SECRET,
    notifications,
    clock,
  });

  const primary = createVisitor(auth, db, clock, notifications, baseURL);

  return {
    db,
    sqlite,
    auth,
    clock,
    notifications,
    ...primary,
    createVisitor: () => createVisitor(auth, db, clock, notifications, baseURL),
    createOrganizerInvite: (input?: CreateOrganizerInviteInput) =>
      createOrganizerInvite(db, clock, input, baseURL),
    runSchedulerTick: (tickOptions?: { leagueId?: string }) =>
      runAvailabilitySchedulerTick(db, clock, notifications, {
        baseURL,
        leagueId: tickOptions?.leagueId,
      }),
    close: () => sqlite.close(),
  };
}
