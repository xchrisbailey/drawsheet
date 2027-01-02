import { randomBytes, randomUUID } from "node:crypto";
import { and, asc, eq, gt, inArray, isNull, sql } from "drizzle-orm";
import type { AccountSession } from "#/features/auth/auth.server.ts";
import { createEmailAccount, toAccountSession } from "#/features/auth/auth.server.ts";
import type { Clock } from "#/server/clock.ts";
import type { Auth } from "#/server/create-auth.ts";
import type { Db } from "#/server/db.ts";
import { AppError } from "#/server/errors.ts";
import { hashToken } from "#/server/tokens.ts";
import type {
  CourtSlot,
  GenderCategory,
  LeagueDiscipline,
  LeagueFormat,
  TeamStandingsMode,
} from "#/server/schema.ts";
import { league, leagueInvite, leagueOrganizer, season, user } from "#/server/schema.ts";
import type { Fee } from "./fees.ts";
import { leagueFeeFromRow, NO_FEE } from "./fees.ts";
import type { LeagueInput, SignUpWithCoOrganizerInviteInput } from "./leagues.schema.ts";

export type LeagueSummary = {
  id: string;
  name: string;
  discipline: LeagueDiscipline;
  format: LeagueFormat;
  genderCategory: GenderCategory;
  timezone: string;
  defaultVenue: string;
  defaultCourtSlots: Array<CourtSlot>;
  teamLinesPerMatch: number | null;
  teamStandingsMode: TeamStandingsMode | null;
  defaultAskDaysBefore: number;
  defaultReminderDaysBefore: number;
  fee: Fee;
  organizerCount: number;
  createdAt: Date;
  updatedAt: Date;
};

export type LeagueOrganizerMember = {
  userId: string;
  name: string;
  email: string;
  joinedAt: Date;
};

export type LeaguePendingInvite = {
  id: string;
  createdByUserId: string;
  createdByName: string;
  expiresAt: Date;
  createdAt: Date;
};

export type LeagueDetail = LeagueSummary & {
  hasSeasons: boolean;
  organizers: Array<LeagueOrganizerMember>;
  pendingInvites: Array<LeaguePendingInvite>;
};

export type InvitePreview = {
  status: "valid" | "invalid" | "expired" | "used" | "revoked";
  leagueId?: string;
  leagueName?: string;
  inviterName?: string;
  expiresAt?: Date;
};

export async function requireLeagueAccess(
  db: Db,
  organizerId: string,
  leagueId: string,
): Promise<typeof league.$inferSelect> {
  const [foundLeague] = await db.select().from(league).where(eq(league.id, leagueId)).limit(1);
  if (!foundLeague) {
    throw new AppError("NOT_FOUND", "League not found.");
  }

  const [membership] = await db
    .select({ leagueId: leagueOrganizer.leagueId })
    .from(leagueOrganizer)
    .where(and(eq(leagueOrganizer.leagueId, leagueId), eq(leagueOrganizer.userId, organizerId)))
    .limit(1);

  if (!membership) {
    throw new AppError("FORBIDDEN", "You do not have access to this League.");
  }

  return foundLeague;
}

export async function listOrganizerLeagues(
  db: Db,
  organizerId: string,
): Promise<Array<LeagueSummary>> {
  const memberships = await db
    .select({ leagueId: leagueOrganizer.leagueId })
    .from(leagueOrganizer)
    .where(eq(leagueOrganizer.userId, organizerId));

  if (memberships.length === 0) {
    return [];
  }

  const leagueIds = memberships.map((m) => m.leagueId);
  const rows = await db
    .select()
    .from(league)
    .where(inArray(league.id, leagueIds))
    .orderBy(asc(league.createdAt), asc(league.name));

  const counts = await db
    .select({
      leagueId: leagueOrganizer.leagueId,
      count: sql<number>`count(*)`,
    })
    .from(leagueOrganizer)
    .where(inArray(leagueOrganizer.leagueId, leagueIds))
    .groupBy(leagueOrganizer.leagueId);

  const countMap = new Map(counts.map((c) => [c.leagueId, Number(c.count)]));

  return rows.map((row) => ({
    id: row.id,
    name: row.name,
    discipline: row.discipline,
    format: row.format,
    genderCategory: row.genderCategory,
    timezone: row.timezone,
    defaultVenue: row.defaultVenue,
    defaultCourtSlots: row.defaultCourtSlots,
    teamLinesPerMatch: row.teamLinesPerMatch,
    teamStandingsMode: row.teamStandingsMode,
    defaultAskDaysBefore: row.defaultAskDaysBefore,
    defaultReminderDaysBefore: row.defaultReminderDaysBefore,
    fee: leagueFeeFromRow(row),
    organizerCount: countMap.get(row.id) ?? 1,
    createdAt: row.createdAt,
    updatedAt: row.updatedAt,
  }));
}

export async function getLeagueDetail(
  db: Db,
  clock: Clock,
  organizerId: string,
  leagueId: string,
): Promise<LeagueDetail> {
  const found = await requireLeagueAccess(db, organizerId, leagueId);

  const organizers = await db
    .select({
      userId: user.id,
      name: user.name,
      email: user.email,
      joinedAt: leagueOrganizer.createdAt,
    })
    .from(leagueOrganizer)
    .innerJoin(user, eq(leagueOrganizer.userId, user.id))
    .where(eq(leagueOrganizer.leagueId, leagueId))
    .orderBy(asc(leagueOrganizer.createdAt), asc(user.name));

  const now = clock.now();
  const pendingInvites = await db
    .select({
      id: leagueInvite.id,
      createdByUserId: leagueInvite.createdByUserId,
      createdByName: user.name,
      expiresAt: leagueInvite.expiresAt,
      createdAt: leagueInvite.createdAt,
    })
    .from(leagueInvite)
    .innerJoin(user, eq(leagueInvite.createdByUserId, user.id))
    .where(
      and(
        eq(leagueInvite.leagueId, leagueId),
        isNull(leagueInvite.acceptedAt),
        isNull(leagueInvite.revokedAt),
        gt(leagueInvite.expiresAt, now),
      ),
    )
    .orderBy(asc(leagueInvite.createdAt));

  const [existingSeason] = await db
    .select({ id: season.id })
    .from(season)
    .where(eq(season.leagueId, leagueId))
    .limit(1);

  return {
    id: found.id,
    name: found.name,
    discipline: found.discipline,
    format: found.format,
    genderCategory: found.genderCategory,
    timezone: found.timezone,
    defaultVenue: found.defaultVenue,
    defaultCourtSlots: found.defaultCourtSlots,
    teamLinesPerMatch: found.teamLinesPerMatch,
    teamStandingsMode: found.teamStandingsMode,
    defaultAskDaysBefore: found.defaultAskDaysBefore,
    defaultReminderDaysBefore: found.defaultReminderDaysBefore,
    fee: leagueFeeFromRow(found),
    organizerCount: organizers.length,
    hasSeasons: Boolean(existingSeason),
    createdAt: found.createdAt,
    updatedAt: found.updatedAt,
    organizers,
    pendingInvites,
  };
}

export async function createLeague(
  db: Db,
  clock: Clock,
  organizerId: string,
  input: LeagueInput,
): Promise<LeagueDetail> {
  const now = clock.now();
  const leagueId = randomUUID();

  const teamLinesPerMatch = input.format === "team" ? (input.teamLinesPerMatch ?? null) : null;
  const teamStandingsMode = input.format === "team" ? (input.teamStandingsMode ?? null) : null;
  // The schema has already normalised the Fee into a clean `Fee`.
  const fee = input.fee ?? NO_FEE;

  db.transaction((tx) => {
    tx.insert(league)
      .values({
        id: leagueId,
        name: input.name,
        discipline: input.discipline,
        format: input.format,
        genderCategory: input.genderCategory ?? "open",
        timezone: input.timezone,
        defaultVenue: input.defaultVenue,
        defaultCourtSlots: input.defaultCourtSlots,
        teamLinesPerMatch,
        teamStandingsMode,
        defaultAskDaysBefore: input.defaultAskDaysBefore,
        defaultReminderDaysBefore: input.defaultReminderDaysBefore,
        feeKind: fee.kind,
        feeAmountCents: fee.amountCents,
        feeSubPerPlayCents: fee.subPerPlayCents,
        feePaymentNote: fee.paymentNote,
        createdAt: now,
        updatedAt: now,
      })
      .run();

    tx.insert(leagueOrganizer)
      .values({
        leagueId,
        userId: organizerId,
        createdAt: now,
      })
      .run();
  });

  return getLeagueDetail(db, clock, organizerId, leagueId);
}

export async function updateLeague(
  db: Db,
  clock: Clock,
  organizerId: string,
  leagueId: string,
  input: LeagueInput,
): Promise<LeagueDetail> {
  const existing = await requireLeagueAccess(db, organizerId, leagueId);

  if (input.discipline !== existing.discipline || input.format !== existing.format) {
    const [existingSeason] = await db
      .select({ id: season.id })
      .from(season)
      .where(eq(season.leagueId, leagueId))
      .limit(1);

    if (existingSeason) {
      throw new AppError(
        "CONFLICT",
        "Discipline and format cannot be changed once a Season exists for this League.",
        input.discipline !== existing.discipline ? "discipline" : "format",
      );
    }
  }

  const now = clock.now();
  const teamLinesPerMatch = input.format === "team" ? (input.teamLinesPerMatch ?? null) : null;
  const teamStandingsMode = input.format === "team" ? (input.teamStandingsMode ?? null) : null;
  // An omitted Fee means "leave it alone"; only an explicit Fee replaces the stored one.
  const fee = input.fee === undefined ? leagueFeeFromRow(existing) : input.fee;
  // Likewise an omitted Gender Category keeps the stored one.
  const genderCategory = input.genderCategory ?? existing.genderCategory;
  if (genderCategory === "mixed" && input.discipline === "singles") {
    throw new AppError(
      "VALIDATION",
      "Mixed is only available for doubles Leagues.",
      "genderCategory",
    );
  }

  await db
    .update(league)
    .set({
      name: input.name,
      discipline: input.discipline,
      format: input.format,
      genderCategory,
      timezone: input.timezone,
      defaultVenue: input.defaultVenue,
      defaultCourtSlots: input.defaultCourtSlots,
      teamLinesPerMatch,
      teamStandingsMode,
      defaultAskDaysBefore: input.defaultAskDaysBefore,
      defaultReminderDaysBefore: input.defaultReminderDaysBefore,
      feeKind: fee.kind,
      feeAmountCents: fee.amountCents,
      feeSubPerPlayCents: fee.subPerPlayCents,
      feePaymentNote: fee.paymentNote,
      updatedAt: now,
    })
    .where(eq(league.id, leagueId));

  return getLeagueDetail(db, clock, organizerId, leagueId);
}

export async function deleteLeague(db: Db, organizerId: string, leagueId: string): Promise<void> {
  await requireLeagueAccess(db, organizerId, leagueId);
  await db.delete(league).where(eq(league.id, leagueId));
}

const INVITE_TTL_MS = 7 * 24 * 60 * 60 * 1000;

function buildInvitePath(token: string): string {
  return `/invites/organizer/${encodeURIComponent(token)}`;
}

export async function createCoOrganizerInvite(
  db: Db,
  clock: Clock,
  organizerId: string,
  leagueId: string,
  baseURL = "http://localhost:3000",
): Promise<{
  invite: LeaguePendingInvite;
  token: string;
  invitePath: string;
  inviteUrl: string;
}> {
  await requireLeagueAccess(db, organizerId, leagueId);

  const [inviter] = await db
    .select({ id: user.id, name: user.name })
    .from(user)
    .where(eq(user.id, organizerId))
    .limit(1);

  if (!inviter) {
    throw new AppError("UNAUTHORIZED", "Sign in to continue.");
  }

  const now = clock.now();
  const expiresAt = new Date(now.getTime() + INVITE_TTL_MS);
  const id = randomUUID();
  const token = randomBytes(24).toString("base64url");
  const tokenHash = hashToken(token);

  await db.insert(leagueInvite).values({
    id,
    leagueId,
    createdByUserId: organizerId,
    tokenHash,
    expiresAt,
    createdAt: now,
  });

  const invitePath = buildInvitePath(token);
  const normalizedBase = baseURL.replace(/\/+$/, "");

  return {
    invite: {
      id,
      createdByUserId: organizerId,
      createdByName: inviter.name,
      expiresAt,
      createdAt: now,
    },
    token,
    invitePath,
    inviteUrl: `${normalizedBase}${invitePath}`,
  };
}

export async function revokeCoOrganizerInvite(
  db: Db,
  clock: Clock,
  organizerId: string,
  leagueId: string,
  inviteId: string,
): Promise<void> {
  await requireLeagueAccess(db, organizerId, leagueId);

  const now = clock.now();
  const updated = await db
    .update(leagueInvite)
    .set({ revokedAt: now })
    .where(
      and(
        eq(leagueInvite.id, inviteId),
        eq(leagueInvite.leagueId, leagueId),
        isNull(leagueInvite.acceptedAt),
        isNull(leagueInvite.revokedAt),
      ),
    )
    .returning({ id: leagueInvite.id });

  if (updated.length === 0) {
    throw new AppError("NOT_FOUND", "Pending invite not found.");
  }
}

export async function previewCoOrganizerInvite(
  db: Db,
  clock: Clock,
  token: string,
): Promise<InvitePreview> {
  const tokenHash = hashToken(token);
  const [row] = await db
    .select({
      leagueId: league.id,
      leagueName: league.name,
      inviterName: user.name,
      expiresAt: leagueInvite.expiresAt,
      acceptedAt: leagueInvite.acceptedAt,
      revokedAt: leagueInvite.revokedAt,
    })
    .from(leagueInvite)
    .innerJoin(league, eq(leagueInvite.leagueId, league.id))
    .innerJoin(user, eq(leagueInvite.createdByUserId, user.id))
    .where(eq(leagueInvite.tokenHash, tokenHash))
    .limit(1);

  if (!row) {
    return { status: "invalid" };
  }
  if (row.revokedAt !== null) {
    return { status: "revoked" };
  }
  if (row.acceptedAt !== null) {
    return { status: "used" };
  }
  if (row.expiresAt.getTime() <= clock.now().getTime()) {
    return { status: "expired" };
  }

  return {
    status: "valid",
    leagueId: row.leagueId,
    leagueName: row.leagueName,
    inviterName: row.inviterName,
    expiresAt: row.expiresAt,
  };
}

export async function acceptCoOrganizerInvite(
  db: Db,
  clock: Clock,
  userId: string,
  token: string,
): Promise<{ leagueId: string; leagueName: string; alreadyOrganizer: boolean }> {
  const tokenHash = hashToken(token);
  const now = clock.now();

  return db.transaction(
    (tx) => {
      const [row] = tx
        .select({
          inviteId: leagueInvite.id,
          leagueId: league.id,
          leagueName: league.name,
          expiresAt: leagueInvite.expiresAt,
          acceptedAt: leagueInvite.acceptedAt,
          revokedAt: leagueInvite.revokedAt,
        })
        .from(leagueInvite)
        .innerJoin(league, eq(leagueInvite.leagueId, league.id))
        .where(eq(leagueInvite.tokenHash, tokenHash))
        .limit(1)
        .all();

      if (!row) {
        throw new AppError("NOT_FOUND", "This co-organizer invite link is invalid.");
      }
      if (row.revokedAt !== null) {
        throw new AppError("CONFLICT", "This co-organizer invite link has been revoked.");
      }
      if (row.acceptedAt !== null) {
        throw new AppError("CONFLICT", "This co-organizer invite link has already been used.");
      }
      if (row.expiresAt.getTime() <= now.getTime()) {
        throw new AppError("CONFLICT", "This co-organizer invite link has expired.");
      }

      const [existingUser] = tx
        .select({
          id: user.id,
          isOrganizer: user.isOrganizer,
        })
        .from(user)
        .where(eq(user.id, userId))
        .limit(1)
        .all();

      if (!existingUser) {
        throw new AppError("UNAUTHORIZED", "Sign in to continue.");
      }

      const [existingMember] = tx
        .select({ leagueId: leagueOrganizer.leagueId })
        .from(leagueOrganizer)
        .where(and(eq(leagueOrganizer.leagueId, row.leagueId), eq(leagueOrganizer.userId, userId)))
        .limit(1)
        .all();

      if (existingMember) {
        if (!existingUser.isOrganizer) {
          tx.update(user)
            .set({ isOrganizer: true, updatedAt: now })
            .where(eq(user.id, userId))
            .run();
        }
        return {
          leagueId: row.leagueId,
          leagueName: row.leagueName,
          alreadyOrganizer: true,
        };
      }

      const claimed = tx
        .update(leagueInvite)
        .set({
          acceptedAt: now,
          acceptedByUserId: userId,
        })
        .where(
          and(
            eq(leagueInvite.id, row.inviteId),
            isNull(leagueInvite.acceptedAt),
            isNull(leagueInvite.revokedAt),
            gt(leagueInvite.expiresAt, now),
          ),
        )
        .returning({ id: leagueInvite.id })
        .all();

      if (claimed.length === 0) {
        throw new AppError("CONFLICT", "This co-organizer invite link has already been used.");
      }

      tx.insert(leagueOrganizer)
        .values({
          leagueId: row.leagueId,
          userId,
          createdAt: now,
        })
        .run();

      // Grant Organizer access atomically with League membership while leaving isPlayer untouched.
      tx.update(user).set({ isOrganizer: true, updatedAt: now }).where(eq(user.id, userId)).run();

      return {
        leagueId: row.leagueId,
        leagueName: row.leagueName,
        alreadyOrganizer: false,
      };
    },
    { behavior: "immediate" },
  );
}

/**
 * Creates a new Organizer-only account (`isOrganizer = true`, `isPlayer = false`)
 * and atomically accepts a League co-organizer invite.
 */
export async function signUpWithCoOrganizerInvite(
  auth: Auth,
  db: Db,
  clock: Clock,
  input: SignUpWithCoOrganizerInviteInput,
  headers?: Headers,
): Promise<{
  leagueId: string;
  leagueName: string;
  account: AccountSession;
  headers: Headers;
}> {
  const normalizedEmail = input.email.trim().toLowerCase();
  const tokenHash = hashToken(input.token);
  const now = clock.now();

  const [inviteRow] = await db
    .select({
      inviteId: leagueInvite.id,
      expiresAt: leagueInvite.expiresAt,
      acceptedAt: leagueInvite.acceptedAt,
      revokedAt: leagueInvite.revokedAt,
    })
    .from(leagueInvite)
    .where(eq(leagueInvite.tokenHash, tokenHash))
    .limit(1);

  if (!inviteRow) {
    throw new AppError("NOT_FOUND", "This co-organizer invite link is invalid.");
  }
  if (inviteRow.revokedAt !== null) {
    throw new AppError("CONFLICT", "This co-organizer invite link has been revoked.");
  }
  if (inviteRow.acceptedAt !== null) {
    throw new AppError("CONFLICT", "This co-organizer invite link has already been used.");
  }
  if (inviteRow.expiresAt.getTime() <= now.getTime()) {
    throw new AppError("CONFLICT", "This co-organizer invite link has expired.");
  }

  const [existingAccount] = await db
    .select({ id: user.id })
    .from(user)
    .where(eq(sql`lower(${user.email})`, normalizedEmail))
    .limit(1);

  if (existingAccount) {
    throw new AppError(
      "CONFLICT",
      "An account with that email already exists. Sign in to accept this invite.",
      "email",
    );
  }

  const created = await createEmailAccount(
    auth,
    { name: input.name, email: normalizedEmail, password: input.password },
    headers,
  );

  try {
    const accepted = await acceptCoOrganizerInvite(db, clock, created.userId, input.token);
    const [updatedUser] = await db
      .select({
        id: user.id,
        name: user.name,
        email: user.email,
        isOrganizer: user.isOrganizer,
        isPlayer: user.isPlayer,
      })
      .from(user)
      .where(eq(user.id, created.userId))
      .limit(1);

    return {
      leagueId: accepted.leagueId,
      leagueName: accepted.leagueName,
      account: updatedUser
        ? toAccountSession(updatedUser)
        : { ...created.account, isOrganizer: true },
      headers: created.headers,
    };
  } catch (error) {
    // Roll back the freshly created account if a concurrent request consumed, revoked, or expired the invite.
    db.delete(user).where(eq(user.id, created.userId)).run();
    throw error;
  }
}

export async function removeLeagueOrganizer(
  db: Db,
  organizerId: string,
  leagueId: string,
  targetUserId: string,
): Promise<void> {
  await requireLeagueAccess(db, organizerId, leagueId);

  db.transaction((tx) => {
    const members = tx
      .select({ userId: leagueOrganizer.userId })
      .from(leagueOrganizer)
      .where(eq(leagueOrganizer.leagueId, leagueId))
      .all();

    const targetExists = members.some((m) => m.userId === targetUserId);
    if (!targetExists) {
      throw new AppError("NOT_FOUND", "Organizer not found in this League.");
    }

    if (members.length <= 1) {
      throw new AppError("CONFLICT", "Cannot remove the last remaining Organizer from a League.");
    }

    tx.delete(leagueOrganizer)
      .where(and(eq(leagueOrganizer.leagueId, leagueId), eq(leagueOrganizer.userId, targetUserId)))
      .run();
  });
}
