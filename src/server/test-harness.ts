import { resolve } from "node:path";
import type {
  ForgotPasswordInput,
  ResetPasswordInput,
  SignInInput,
  SignUpInput,
} from "#/features/auth/auth.schema.ts";
import {
  forgotPasswordSchema,
  resetPasswordSchema,
  signInSchema,
  signUpSchema,
} from "#/features/auth/auth.schema.ts";
import type { OrganizerSession } from "#/features/auth/auth.server.ts";
import {
  getSessionOrganizer,
  requestOrganizerPasswordReset,
  requireOrganizer,
  resetOrganizerPassword,
  signInOrganizer,
  signOutOrganizer,
  signUpOrganizer,
} from "#/features/auth/auth.server.ts";
import type { LeagueInput } from "#/features/leagues/leagues.schema.ts";
import {
  inviteTokenSchema,
  leagueIdSchema,
  leagueInputSchema,
  removeOrganizerSchema,
  revokeInviteSchema,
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
  getSessionOrganizer(): Promise<OrganizerSession | null>;
  requireOrganizer(): Promise<OrganizerSession>;
  signUp(input: SignUpInput): Promise<{ organizer: OrganizerSession }>;
  signIn(input: SignInInput): Promise<{ organizer: OrganizerSession }>;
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
};

export type TestHarness = TestVisitor & {
  readonly db: Db;
  readonly sqlite: Sqlite;
  readonly auth: Auth;
  readonly clock: FakeClock;
  readonly notifications: MemoryNotificationTransport;
  createVisitor(): TestVisitor;
  close(): void;
};

const validateLeagueInput = zodValidator(leagueInputSchema);
const validateLeagueId = zodValidator(leagueIdSchema);
const validateUpdateLeague = zodValidator(updateLeagueSchema);
const validateInviteToken = zodValidator(inviteTokenSchema);
const validateRevokeInvite = zodValidator(revokeInviteSchema);
const validateRemoveOrganizer = zodValidator(removeOrganizerSchema);
const validateCreatePlayer = zodValidator(createPlayerSchema);
const validateUpdatePlayer = zodValidator(updatePlayerSchema);
const validatePlayerAction = zodValidator(playerActionSchema);
const validateSetPlayerActive = zodValidator(setPlayerActiveSchema);
const validateSetPlayerSubList = zodValidator(setPlayerSubListSchema);
const validateBulkImportPlayers = zodValidator(bulkImportPlayersSchema);
const validatePlayerMagicToken = zodValidator(playerMagicTokenSchema);

function createVisitor(auth: Auth, db: Db, clock: FakeClock, baseURL: string): TestVisitor {
  const jar = new CookieJar();

  return {
    getSessionOrganizer: () => getSessionOrganizer(auth, jar.toHeaders()),
    requireOrganizer: () => requireOrganizer(auth, jar.toHeaders()),
    async signUp(input: SignUpInput) {
      const parsed = signUpSchema.parse(input);
      const result = await signUpOrganizer(auth, parsed, jar.toHeaders());
      jar.applyFromHeaders(result.headers);
      return { organizer: result.organizer };
    },
    async signIn(input: SignInInput) {
      const parsed = signInSchema.parse(input);
      const result = await signInOrganizer(auth, parsed, jar.toHeaders());
      jar.applyFromHeaders(result.headers);
      return { organizer: result.organizer };
    },
    async signOut() {
      const result = await signOutOrganizer(auth, jar.toHeaders());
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
      const organizer = await requireOrganizer(auth, jar.toHeaders());
      const parsed = validateInviteToken({ token });
      return acceptCoOrganizerInvite(db, clock, organizer.id, parsed.token);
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
      return getPlayerPortalByToken(db, parsed.token);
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

  const primary = createVisitor(auth, db, clock, baseURL);

  return {
    db,
    sqlite,
    auth,
    clock,
    notifications,
    ...primary,
    createVisitor: () => createVisitor(auth, db, clock, baseURL),
    close: () => sqlite.close(),
  };
}
