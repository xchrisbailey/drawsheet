import { randomUUID } from "node:crypto";
import { and, desc, eq, lte, inArray, sql } from "drizzle-orm";
import { requireLeagueAccess } from "#/features/leagues/leagues.server.ts";
import type { Clock } from "#/server/clock.ts";
import { systemClock } from "#/server/clock.ts";
import type { Db } from "#/server/db.ts";
import { opaqueHandleSecret } from "#/server/env.ts";
import { AppError } from "#/server/errors.ts";
import { playerProfile, recruitment, recruitmentInvite, season, user } from "#/server/schema.ts";
import { createOpaqueHandle, opaqueHandlesEqual } from "./handles.server.ts";
import { isDiscoverable } from "./profile.server.ts";
import type { PlayingPreference } from "./profile.schema.ts";
import { isPlayingPreference } from "./profile.schema.ts";
import type { InvitationKind } from "./search.schema.ts";
import type { PlayerSearchFilters } from "./search.schema.ts";

type Tx = Parameters<Parameters<Db["transaction"]>[0]>[0];
type DbLike = Db | Tx;

/** Upper bound on search rows returned to an organizer in one request. */
export const SEARCH_RESULT_LIMIT = 20;
/** Photos larger than this are omitted from search results to bound payload size. */
export const SEARCH_PHOTO_MAX_CHARS_PER_RESULT = 256 * 1024;
/** Shared photo payload budget across a single search response. */
export const SEARCH_PHOTO_MAX_TOTAL_CHARS = 512 * 1024;
/** New invitations stay active for seven days before expiring. */
export const INVITATION_TTL_MS = 7 * 24 * 60 * 60 * 1000;

const SEARCH_PHOTO_PATTERN = /^data:image\/(png|jpeg|webp);base64,/;

export type InvitationStatus = "pending" | "accepted" | "declined" | "expired" | "revoked";

export type PlayerSearchResult = {
  /** Opaque handle used to invite the Player without exposing account identifiers. */
  searchId: string;
  displayName: string;
  photo: string | null;
  location: string;
  radius: number | null;
  timezone: string;
  availability: string;
  preferences: Array<PlayingPreference>;
  ntrp: number | null;
  utr: number | null;
  regular: boolean;
  sub: boolean;
  canInvite: Array<InvitationKind>;
  pendingInvites: Array<InvitationKind>;
};

export type SeasonInvitationView = {
  id: string;
  displayName: string;
  kind: InvitationKind;
  status: InvitationStatus;
  expiresAt: Date;
  createdAt: Date;
};

type SearchableProfile = {
  userId: string;
  displayName: string;
  location: string;
  radius: number | null;
  timezone: string;
  availability: string;
  preferences: Array<string>;
  ntrp: number | null;
  utr: number | null;
  regular: boolean;
  sub: boolean;
  discoverable: boolean;
  paused: boolean;
  unavailable: boolean;
};

function searchIdForUser(seasonId: string, userId: string, secret: string): string {
  return createOpaqueHandle("player-search", [seasonId, userId], secret);
}

function requireSeasonInLeague(
  db: DbLike,
  leagueId: string,
  seasonId: string,
): typeof season.$inferSelect {
  const found = db
    .select()
    .from(season)
    .where(and(eq(season.id, seasonId), eq(season.leagueId, leagueId)))
    .get();
  if (!found) {
    throw new AppError("NOT_FOUND", "Season not found.");
  }
  return found;
}

function seasonOpenings(db: DbLike, seasonId: string) {
  const row = db
    .select({ subOpen: recruitment.subOpen, listed: recruitment.listed })
    .from(recruitment)
    .where(eq(recruitment.seasonId, seasonId))
    .get();
  return row;
}

function sanitizePreferences(values: Array<string>): Array<PlayingPreference> {
  return values.filter(isPlayingPreference);
}

function isSafeSearchPhoto(photo: string): boolean {
  return SEARCH_PHOTO_PATTERN.test(photo);
}

/** Marks past-due pending invitations as expired before reads or writes. */
export function expirePendingInvitations(
  db: DbLike,
  seasonId: string,
  now: Date = systemClock.now(),
): void {
  db.update(recruitmentInvite)
    .set({ status: "expired" })
    .where(
      and(
        eq(recruitmentInvite.seasonId, seasonId),
        eq(recruitmentInvite.status, "pending"),
        lte(recruitmentInvite.expiresAt, now),
      ),
    )
    .run();
}

function loadSearchableProfiles(db: DbLike): Array<SearchableProfile> {
  return db
    .select({
      userId: playerProfile.userId,
      displayName: playerProfile.displayName,
      location: playerProfile.location,
      radius: playerProfile.radius,
      timezone: playerProfile.timezone,
      availability: playerProfile.availability,
      preferences: playerProfile.preferences,
      ntrp: playerProfile.ntrp,
      utr: playerProfile.utr,
      regular: playerProfile.regular,
      sub: playerProfile.sub,
      discoverable: playerProfile.discoverable,
      paused: playerProfile.paused,
      unavailable: playerProfile.unavailable,
    })
    .from(playerProfile)
    .innerJoin(user, eq(playerProfile.userId, user.id))
    .where(eq(user.isPlayer, true))
    .all();
}

function canInviteKind(
  profile: Pick<SearchableProfile, "regular" | "sub" | "discoverable" | "paused" | "unavailable">,
  kind: InvitationKind,
  subOpen: boolean,
): boolean {
  if (!isDiscoverable(profile)) {
    return false;
  }
  return kind === "regular" ? profile.regular : profile.sub && subOpen;
}

function matchesFilters(
  profile: SearchableProfile,
  filters: PlayerSearchFilters,
  canInvite: Array<InvitationKind>,
): boolean {
  const location = filters.location?.trim().toLowerCase() ?? "";
  if (location && !profile.location.toLowerCase().includes(location)) {
    return false;
  }
  const availability = filters.availability?.trim().toLowerCase() ?? "";
  if (availability && !profile.availability.toLowerCase().includes(availability)) {
    return false;
  }
  if (filters.preference && !profile.preferences.includes(filters.preference)) {
    return false;
  }
  if (filters.minNtrp !== undefined && (profile.ntrp === null || profile.ntrp < filters.minNtrp)) {
    return false;
  }
  if (filters.maxNtrp !== undefined && (profile.ntrp === null || profile.ntrp > filters.maxNtrp)) {
    return false;
  }
  if (filters.minUtr !== undefined && (profile.utr === null || profile.utr < filters.minUtr)) {
    return false;
  }
  if (filters.maxUtr !== undefined && (profile.utr === null || profile.utr > filters.maxUtr)) {
    return false;
  }
  if (filters.kind && !canInvite.includes(filters.kind)) {
    return false;
  }
  return true;
}

function pendingInvitesByUser(db: DbLike, seasonId: string): Map<string, Array<InvitationKind>> {
  const rows = db
    .select({ userId: recruitmentInvite.userId, kind: recruitmentInvite.kind })
    .from(recruitmentInvite)
    .where(and(eq(recruitmentInvite.seasonId, seasonId), eq(recruitmentInvite.status, "pending")))
    .all();
  const map = new Map<string, Array<InvitationKind>>();
  for (const row of rows) {
    const kinds = map.get(row.userId) ?? [];
    kinds.push(row.kind);
    map.set(row.userId, kinds);
  }
  return map;
}

/**
 * Organizer-only player search. Results are safe projections: no account ids,
 * emails, phone numbers or notification flags are selected or returned, and
 * photo data is bounded by count and byte budget.
 */
export async function searchPlayers(
  db: Db,
  organizerId: string,
  leagueId: string,
  seasonId: string,
  filters: PlayerSearchFilters = {},
  clock: Clock = systemClock,
): Promise<Array<PlayerSearchResult>> {
  await requireLeagueAccess(db, organizerId, leagueId);
  requireSeasonInLeague(db, leagueId, seasonId);

  const now = clock.now();
  expirePendingInvitations(db, seasonId, now);
  const listing = seasonOpenings(db, seasonId);
  if (!listing) {
    return [];
  }
  const { subOpen } = listing;
  const pendingByUser = pendingInvitesByUser(db, seasonId);

  const matches: Array<{ profile: SearchableProfile; canInvite: Array<InvitationKind> }> = [];
  for (const profile of loadSearchableProfiles(db)) {
    if (profile.userId === organizerId || !isDiscoverable(profile)) {
      continue;
    }
    const canInvite: Array<InvitationKind> = [];
    if (listing.listed && canInviteKind(profile, "regular", subOpen)) {
      canInvite.push("regular");
    }
    if (canInviteKind(profile, "sub", subOpen)) {
      canInvite.push("sub");
    }
    if (canInvite.length === 0) {
      continue;
    }
    if (!matchesFilters(profile, filters, canInvite)) {
      continue;
    }
    matches.push({ profile, canInvite: profile.paused || profile.unavailable ? [] : canInvite });
  }

  matches.sort(
    (a, b) =>
      a.profile.displayName.localeCompare(b.profile.displayName) ||
      a.profile.userId.localeCompare(b.profile.userId),
  );

  let photoBudget = SEARCH_PHOTO_MAX_TOTAL_CHARS;
  const results = matches.slice(0, SEARCH_RESULT_LIMIT);
  const photos = new Map(
    db
      .select({ id: playerProfile.userId, photo: playerProfile.photo })
      .from(playerProfile)
      .where(
        inArray(
          playerProfile.userId,
          results.map((r) => r.profile.userId),
        ),
      )
      .all()
      .map((row) => [row.id, row.photo]),
  );
  const secret = opaqueHandleSecret();
  return results.map(({ profile, canInvite }) => {
    const image = photos.get(profile.userId);
    let photo: string | null = null;
    if (
      image &&
      isSafeSearchPhoto(image) &&
      image.length <= SEARCH_PHOTO_MAX_CHARS_PER_RESULT &&
      image.length <= photoBudget
    ) {
      photo = image;
      photoBudget -= image.length;
    }
    return {
      searchId: searchIdForUser(seasonId, profile.userId, secret),
      displayName: profile.displayName,
      photo,
      location: profile.location,
      radius: profile.radius,
      timezone: profile.timezone,
      availability: profile.availability,
      preferences: sanitizePreferences(profile.preferences),
      ntrp: profile.ntrp,
      utr: profile.utr,
      regular: profile.regular,
      sub: profile.sub,
      canInvite,
      pendingInvites: pendingByUser.get(profile.userId) ?? [],
    };
  });
}

function findProfileBySearchId(
  db: DbLike,
  seasonId: string,
  searchId: string,
): SearchableProfile | null {
  const secret = opaqueHandleSecret();
  for (const profile of loadSearchableProfiles(db)) {
    if (opaqueHandlesEqual(searchIdForUser(seasonId, profile.userId, secret), searchId)) {
      return profile;
    }
  }
  return null;
}

/**
 * Sends an in-app invitation to a discoverable Player. Consent, Sub List
 * openness, organizer membership and duplicate active invitations are checked
 * at send time; nothing is sent by email or SMS.
 */
export async function sendRecruitmentInvite(
  db: Db,
  organizerId: string,
  leagueId: string,
  seasonId: string,
  input: { searchId: string; kind: InvitationKind },
  clock: Clock = systemClock,
): Promise<SeasonInvitationView> {
  await requireLeagueAccess(db, organizerId, leagueId);

  return db.transaction(
    (tx) => {
      requireSeasonInLeague(tx, leagueId, seasonId);
      const now = clock.now();
      expirePendingInvitations(tx, seasonId, now);
      const listing = seasonOpenings(tx, seasonId);
      if (!listing || (input.kind === "regular" && !listing.listed)) {
        throw new AppError("CONFLICT", "Publish recruitment before inviting players.");
      }
      const { subOpen } = listing;

      const profile = findProfileBySearchId(tx, seasonId, input.searchId);
      if (!profile) {
        throw new AppError("NOT_FOUND", "Player not found.");
      }
      if (profile.userId === organizerId) {
        throw new AppError("VALIDATION", "You cannot invite your own account.");
      }
      if (!isDiscoverable(profile) || profile.paused || profile.unavailable) {
        throw new AppError("CONFLICT", "This Player is not accepting invitations right now.");
      }
      if (input.kind === "regular" && !profile.regular) {
        throw new AppError("CONFLICT", "This Player is not looking for a regular spot.");
      }
      if (input.kind === "sub") {
        if (!profile.sub) {
          throw new AppError("CONFLICT", "This Player is not available as a substitute.");
        }
        if (!subOpen) {
          throw new AppError("CONFLICT", "This Season's Sub List is not open.");
        }
      }

      const existing = tx
        .select({ id: recruitmentInvite.id })
        .from(recruitmentInvite)
        .where(
          and(
            eq(recruitmentInvite.seasonId, seasonId),
            eq(recruitmentInvite.userId, profile.userId),
            eq(recruitmentInvite.kind, input.kind),
            eq(recruitmentInvite.status, "pending"),
          ),
        )
        .get();
      if (existing) {
        throw new AppError("CONFLICT", "An active invitation already exists for this Player.");
      }

      const id = randomUUID();
      const expiresAt = new Date(now.getTime() + INVITATION_TTL_MS);
      tx.insert(recruitmentInvite)
        .values({
          id,
          seasonId,
          userId: profile.userId,
          kind: input.kind,
          status: "pending",
          expiresAt,
          createdAt: now,
        })
        .run();

      return {
        id,
        displayName: profile.displayName,
        kind: input.kind,
        status: "pending",
        expiresAt,
        createdAt: now,
      };
    },
    { behavior: "immediate" },
  );
}

// Invitation history must not reveal later edits to a hidden profile.
const invitationColumns = {
  id: recruitmentInvite.id,
  displayName: sql<string>`case when ${playerProfile.discoverable} and not ${playerProfile.paused} and not ${playerProfile.unavailable} then ${playerProfile.displayName} else 'Private player' end`,
  kind: recruitmentInvite.kind,
  status: recruitmentInvite.status,
  expiresAt: recruitmentInvite.expiresAt,
  createdAt: recruitmentInvite.createdAt,
};
export async function listSeasonInvitations(
  db: Db,
  organizerId: string,
  leagueId: string,
  seasonId: string,
  clock: Clock = systemClock,
): Promise<Array<SeasonInvitationView>> {
  await requireLeagueAccess(db, organizerId, leagueId);
  requireSeasonInLeague(db, leagueId, seasonId);
  expirePendingInvitations(db, seasonId, clock.now());

  return db
    .select(invitationColumns)
    .from(recruitmentInvite)
    .innerJoin(playerProfile, eq(playerProfile.userId, recruitmentInvite.userId))
    .where(eq(recruitmentInvite.seasonId, seasonId))
    .orderBy(desc(recruitmentInvite.createdAt), recruitmentInvite.id)
    .all();
}

export async function revokeRecruitmentInvite(
  db: Db,
  organizerId: string,
  leagueId: string,
  seasonId: string,
  inviteId: string,
  clock: Clock = systemClock,
): Promise<SeasonInvitationView> {
  await requireLeagueAccess(db, organizerId, leagueId);
  requireSeasonInLeague(db, leagueId, seasonId);
  expirePendingInvitations(db, seasonId, clock.now());

  const row = db
    .select(invitationColumns)
    .from(recruitmentInvite)
    .innerJoin(playerProfile, eq(playerProfile.userId, recruitmentInvite.userId))
    .where(and(eq(recruitmentInvite.id, inviteId), eq(recruitmentInvite.seasonId, seasonId)))
    .get();
  if (!row) {
    throw new AppError("NOT_FOUND", "Invitation not found.");
  }
  if (row.status !== "pending") {
    throw new AppError("CONFLICT", "This invitation is no longer active.");
  }
  db.update(recruitmentInvite)
    .set({ status: "revoked" })
    .where(
      and(
        eq(recruitmentInvite.id, inviteId),
        eq(recruitmentInvite.seasonId, seasonId),
        eq(recruitmentInvite.status, "pending"),
      ),
    )
    .run();

  return { ...row, status: "revoked" };
}
