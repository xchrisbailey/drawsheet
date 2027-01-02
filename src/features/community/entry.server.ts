import { countRegularRoster } from "./capacity.server.ts";
import { and, asc, eq, ne, count, sql } from "drizzle-orm";
import { requireLeagueAccess } from "#/features/leagues/leagues.server.ts";
import type { Db } from "#/server/db.ts";
import { opaqueHandleSecret } from "#/server/env.ts";
import { AppError } from "#/server/errors.ts";
import type { LeagueFormat } from "#/server/schema.ts";
import {
  application,
  league,
  player,
  playerLink,
  playerProfile,
  recruitment,
  season,
  seasonPoolMember,
  team,
  teamMember,
  user,
} from "#/server/schema.ts";
import type { DiscoverFilters } from "./entry.schema.ts";
import { createOpaqueHandle, opaqueHandlesEqual } from "./handles.server.ts";
import { ensurePlayer } from "./membership.server.ts";
import type { RecruitmentListing } from "./recruitment.server.ts";
import { getListing } from "./recruitment.server.ts";

type Tx = Parameters<Parameters<Db["transaction"]>[0]>[0];
type DbLike = Db | Tx;

export type ApplicationStatus = "pending" | "waitlisted" | "joined" | "rejected" | "withdrawn";
export type EntryStatus = ApplicationStatus | "none";

export type DiscoverListing = RecruitmentListing & {
  status: EntryStatus;
};

export type EntryStatusView = {
  seasonId: string;
  leagueId: string;
  leagueName: string;
  seasonName: string;
  status: EntryStatus;
  isJoined: boolean;
  updatedAt: Date | null;
};

export type ApplicationView = {
  /** Opaque handle used to approve or decline an application without exposing account identifiers. */
  applicationId: string;
  name: string;
  status: ApplicationStatus;
  updatedAt: Date;
};

export function applicationIdForUser(
  seasonId: string,
  userId: string,
  secret: string = opaqueHandleSecret(),
): string {
  return createOpaqueHandle("application", [seasonId, userId], secret);
}

type SeasonRow = {
  seasonId: string;
  seasonName: string;
  leagueId: string;
  leagueName: string;
  format: LeagueFormat;
  recruitmentListed: boolean | null;
  recruitmentCapacity: number | null;
  recruitmentEntry: "instant" | "approval" | null;
};

function loadSeason(db: DbLike, seasonId: string): SeasonRow {
  const row = db
    .select({
      seasonId: season.id,
      seasonName: season.name,
      leagueId: league.id,
      leagueName: league.name,
      format: league.format,
      recruitmentListed: recruitment.listed,
      recruitmentCapacity: recruitment.capacity,
      recruitmentEntry: recruitment.entry,
    })
    .from(season)
    .innerJoin(league, eq(season.leagueId, league.id))
    .leftJoin(recruitment, eq(recruitment.seasonId, season.id))
    .where(eq(season.id, seasonId))
    .get();
  if (!row) {
    throw new AppError("NOT_FOUND", "Season not found.");
  }
  return row;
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

function findApplication(db: DbLike, seasonId: string, userId: string) {
  return db
    .select()
    .from(application)
    .where(and(eq(application.seasonId, seasonId), eq(application.userId, userId)))
    .get();
}

function findLinkedPlayer(db: DbLike, userId: string, leagueId: string) {
  return db
    .select({
      id: player.id,
      name: player.name,
      active: player.active,
      isSubList: player.isSubList,
    })
    .from(playerLink)
    .innerJoin(
      player,
      and(eq(player.id, playerLink.playerId), eq(player.leagueId, playerLink.leagueId)),
    )
    .where(and(eq(playerLink.userId, userId), eq(playerLink.leagueId, leagueId)))
    .get();
}

function hasRosterMembership(db: DbLike, seasonId: string, playerId: string): boolean {
  const inTeam = db
    .select({ playerId: teamMember.playerId })
    .from(teamMember)
    .where(and(eq(teamMember.seasonId, seasonId), eq(teamMember.playerId, playerId)))
    .get();
  if (inTeam) {
    return true;
  }
  const inPool = db
    .select({ playerId: seasonPoolMember.playerId })
    .from(seasonPoolMember)
    .where(and(eq(seasonPoolMember.seasonId, seasonId), eq(seasonPoolMember.playerId, playerId)))
    .get();
  return Boolean(inPool);
}

function assertPlayerAccount(db: DbLike, userId: string): void {
  const row = db.select({ isPlayer: user.isPlayer }).from(user).where(eq(user.id, userId)).get();
  if (!row?.isPlayer) {
    throw new AppError("FORBIDDEN", "Activate your player profile first.");
  }
}

function assertRegularPlayer(db: DbLike, playerId: string): void {
  const row = db
    .select({ name: player.name, active: player.active, isSubList: player.isSubList })
    .from(player)
    .where(eq(player.id, playerId))
    .get();
  if (!row || !row.active) {
    throw new AppError("CONFLICT", "Ask the organizer to reactivate your Player record first.");
  }
  if (row.isSubList) {
    throw new AppError(
      "CONFLICT",
      `${row.name} is on the Sub List. Move them to the regular roster before joining this Season.`,
    );
  }
}

function upsertApplication(
  tx: Tx,
  seasonId: string,
  userId: string,
  status: ApplicationStatus,
  now: Date,
): void {
  tx.insert(application)
    .values({ seasonId, userId, status, updatedAt: now })
    .onConflictDoUpdate({
      target: [application.seasonId, application.userId],
      set: { status, updatedAt: now },
    })
    .run();
}

// Join a Player to the Season's regular roster. Team Leagues place them on the
// least populated Team; Pool Leagues add them directly to the Player Pool.
function joinRoster(
  tx: Tx,
  seasonRow: { seasonId: string; leagueId: string; format: LeagueFormat },
  playerId: string,
  capacity: number,
  now: Date,
): void {
  if (hasRosterMembership(tx, seasonRow.seasonId, playerId)) {
    return;
  }
  assertRegularPlayer(tx, playerId);

  if (seasonRow.format === "team") {
    const smallest = tx
      .select({ id: team.id })
      .from(team)
      .leftJoin(teamMember, eq(teamMember.teamId, team.id))
      .leftJoin(
        player,
        and(
          eq(teamMember.playerId, player.id),
          eq(player.active, true),
          eq(player.isSubList, false),
        ),
      )
      .where(eq(team.seasonId, seasonRow.seasonId))
      .groupBy(team.id)
      .orderBy(asc(count(player.id)), asc(team.createdAt), asc(team.name), asc(team.id))
      .limit(1)
      .get();
    if (!smallest) {
      throw new AppError("CONFLICT", "This Season has no Teams to join yet.");
    }
    const bestTeamId = smallest.id;
    tx.insert(teamMember)
      .values({
        seasonId: seasonRow.seasonId,
        teamId: bestTeamId,
        playerId,
        createdAt: now,
      })
      .run();
  } else {
    tx.insert(seasonPoolMember)
      .values({
        seasonId: seasonRow.seasonId,
        playerId,
        createdAt: now,
      })
      .onConflictDoNothing()
      .run();
  }

  if (countRegularRoster(tx, seasonRow.seasonId) > capacity) {
    throw new AppError("CONFLICT", "This Season is full.");
  }
}

function deriveEntryStatus(
  db: DbLike,
  userId: string,
  leagueId: string,
  seasonId: string,
): Pick<EntryStatusView, "status" | "isJoined" | "updatedAt"> {
  const appRow = findApplication(db, seasonId, userId);
  const linked = findLinkedPlayer(db, userId, leagueId);
  if (linked && hasRosterMembership(db, seasonId, linked.id)) {
    return { status: "joined", isJoined: true, updatedAt: appRow?.updatedAt ?? null };
  }
  if (!appRow) {
    return { status: "none", isJoined: false, updatedAt: null };
  }
  // A joined application without a roster row is stale; treat it as not joined
  // so the Player can apply again without organizer intervention.
  if (appRow.status === "joined") {
    return { status: "none", isJoined: false, updatedAt: appRow.updatedAt };
  }
  return { status: appRow.status, isJoined: false, updatedAt: appRow.updatedAt };
}

/**
 * Requests entry to a listed Season. Instant entry joins the regular roster
 * immediately (with least-populated Team placement in Team Leagues); approval
 * entry creates a pending application. When capacity is full the request is
 * waitlisted instead of creating a roster row. Runs as one immediate SQLite
 * transaction so concurrent requests cannot overfill capacity.
 */
export function requestEntry(db: Db, userId: string, seasonId: string): void {
  db.transaction(
    (tx) => {
      const seasonRow = loadSeason(tx, seasonId);
      if (
        seasonRow.recruitmentListed !== true ||
        seasonRow.recruitmentCapacity === null ||
        seasonRow.recruitmentEntry === null
      ) {
        throw new AppError("NOT_FOUND", "This Season is not open for entry.");
      }
      const capacity = seasonRow.recruitmentCapacity;
      const entry = seasonRow.recruitmentEntry;
      assertPlayerAccount(tx, userId);

      const linked = findLinkedPlayer(tx, userId, seasonRow.leagueId);
      if (linked && !linked.active) {
        throw new AppError("CONFLICT", "Ask the organizer to reactivate your Player record first.");
      }
      if (linked?.isSubList) {
        throw new AppError(
          "CONFLICT",
          `${linked.name} is on the Sub List. Move them to the regular roster before joining this Season.`,
        );
      }
      const existing = findApplication(tx, seasonId, userId);
      const now = new Date();

      if (linked && hasRosterMembership(tx, seasonId, linked.id)) {
        if (existing?.status !== "joined") {
          upsertApplication(tx, seasonId, userId, "joined", now);
        }
        return;
      }

      if (existing?.status === "pending" || existing?.status === "waitlisted") {
        return;
      }

      const remaining = Math.max(0, capacity - countRegularRoster(tx, seasonId));
      if (remaining <= 0) {
        upsertApplication(tx, seasonId, userId, "waitlisted", now);
        return;
      }
      if (entry === "approval") {
        upsertApplication(tx, seasonId, userId, "pending", now);
        return;
      }

      const playerId = ensurePlayer(tx, userId, seasonRow.leagueId);
      joinRoster(tx, seasonRow, playerId, capacity, now);
      upsertApplication(tx, seasonId, userId, "joined", now);
    },
    { behavior: "immediate" },
  );
}

/**
 * Withdraws the signed-in Player's entry or application. A joined Player also
 * leaves the Season's regular roster (Team or Pool), while their Player record,
 * account link and historical results stay intact.
 */
export function withdrawEntry(db: Db, userId: string, seasonId: string): void {
  db.transaction(
    (tx) => {
      const seasonRow = loadSeason(tx, seasonId);
      const linked = findLinkedPlayer(tx, userId, seasonRow.leagueId);
      let leftRoster = false;

      if (linked) {
        const removedTeam = tx
          .delete(teamMember)
          .where(and(eq(teamMember.seasonId, seasonId), eq(teamMember.playerId, linked.id)))
          .returning({ playerId: teamMember.playerId })
          .all();
        const removedPool = tx
          .delete(seasonPoolMember)
          .where(
            and(eq(seasonPoolMember.seasonId, seasonId), eq(seasonPoolMember.playerId, linked.id)),
          )
          .returning({ playerId: seasonPoolMember.playerId })
          .all();
        leftRoster = removedTeam.length > 0 || removedPool.length > 0;
      }

      const existing = findApplication(tx, seasonId, userId);
      const now = new Date();
      if (!existing) {
        if (leftRoster) {
          upsertApplication(tx, seasonId, userId, "withdrawn", now);
        }
        return;
      }
      if (existing.status === "withdrawn" && !leftRoster) {
        return;
      }
      if (existing.status === "rejected" && !leftRoster) {
        throw new AppError("CONFLICT", "This application was already declined.");
      }
      tx.update(application)
        .set({ status: "withdrawn", updatedAt: now })
        .where(and(eq(application.seasonId, seasonId), eq(application.userId, userId)))
        .run();
    },
    { behavior: "immediate" },
  );
}

export function getEntryStatus(db: Db, userId: string, seasonId: string): EntryStatusView {
  const seasonRow = loadSeason(db, seasonId);
  const derived = deriveEntryStatus(db, userId, seasonRow.leagueId, seasonId);
  if (!seasonRow.recruitmentListed && !derived.updatedAt && !derived.isJoined) {
    throw new AppError("NOT_FOUND", "Season not found.");
  }
  return {
    seasonId,
    leagueId: seasonRow.leagueId,
    leagueName: seasonRow.leagueName,
    seasonName: seasonRow.seasonName,
    status: derived.status,
    isJoined: derived.isJoined,
    updatedAt: derived.updatedAt,
  };
}

function matchesFilters(listing: RecruitmentListing, filters: DiscoverFilters): boolean {
  const location = filters.location?.trim().toLowerCase() ?? "";
  const level = filters.level?.trim().toLowerCase() ?? "";
  const schedule = filters.schedule?.trim().toLowerCase() ?? "";
  if (location && !listing.location.toLowerCase().includes(location)) {
    return false;
  }
  if (level && !listing.level.toLowerCase().includes(level)) {
    return false;
  }
  if (schedule && !listing.schedule.toLowerCase().includes(schedule)) {
    return false;
  }
  if (filters.format && filters.format !== "all" && listing.format !== filters.format) {
    return false;
  }
  const availability = filters.availability;
  if (availability === "open" && listing.remaining <= 0) {
    return false;
  }
  if (availability === "full" && listing.remaining > 0) {
    return false;
  }
  if (availability === "subs" && !listing.subOpen) {
    return false;
  }
  return true;
}

/** Public PII-free listings of every listed Season, filtered for discovery. */
export function listListings(db: Db, filters: DiscoverFilters = {}): Array<RecruitmentListing> {
  const seasonIds = db
    .select({ seasonId: season.id })
    .from(season)
    .innerJoin(league, eq(season.leagueId, league.id))
    .innerJoin(recruitment, eq(recruitment.seasonId, season.id))
    .where(eq(recruitment.listed, true))
    .all()
    .map((row) => row.seasonId);

  const listings: Array<RecruitmentListing> = [];
  for (const seasonId of seasonIds) {
    const listing = getListing(db, seasonId);
    if (listing && matchesFilters(listing, filters)) {
      listings.push(listing);
    }
  }
  return listings.sort(
    (a, b) =>
      a.leagueName.localeCompare(b.leagueName) ||
      a.seasonName.localeCompare(b.seasonName) ||
      a.seasonId.localeCompare(b.seasonId),
  );
}

/** Discovery listings annotated with the signed-in Player's entry status. */
export function listDiscoverListings(
  db: Db,
  userId: string,
  filters: DiscoverFilters = {},
): Array<DiscoverListing> {
  return listListings(db, filters).map((listing) => ({
    ...listing,
    status: deriveEntryStatus(db, userId, listing.leagueId, listing.seasonId).status,
  }));
}

function findApplicationByHandle(tx: Tx, seasonId: string, applicationId: string) {
  const secret = opaqueHandleSecret();
  const rows = tx.select().from(application).where(eq(application.seasonId, seasonId)).all();
  for (const row of rows) {
    if (opaqueHandlesEqual(applicationIdForUser(seasonId, row.userId, secret), applicationId)) {
      return row;
    }
  }
  return undefined;
}

/**
 * Organizer view of applications. Names and opaque application handles only:
 * Player contact details, account emails and raw user IDs are never returned.
 */
export async function listApplications(
  db: Db,
  organizerId: string,
  leagueId: string,
  seasonId: string,
): Promise<Array<ApplicationView>> {
  await requireLeagueAccess(db, organizerId, leagueId);
  requireSeasonInLeague(db, leagueId, seasonId);
  const rows = db
    .select({
      userId: application.userId,
      name: sql<string>`coalesce(${playerProfile.displayName},${user.name})`,
      status: application.status,
      updatedAt: application.updatedAt,
    })
    .from(application)
    .innerJoin(user, eq(application.userId, user.id))
    .leftJoin(playerProfile, eq(playerProfile.userId, user.id))
    .where(and(eq(application.seasonId, seasonId), ne(application.status, "withdrawn")))
    .orderBy(asc(application.updatedAt), asc(user.name))
    .all();
  const secret = opaqueHandleSecret();
  return rows.map((row) => ({
    applicationId: applicationIdForUser(seasonId, row.userId, secret),
    name: row.name,
    status: row.status,
    updatedAt: row.updatedAt,
  }));
}

/**
 * Approves a pending or waitlisted application, creating the linked Player if
 * needed and assigning them to the regular roster if capacity remains.
 */
export async function approveApplication(
  db: Db,
  organizerId: string,
  leagueId: string,
  seasonId: string,
  applicationId: string,
): Promise<void> {
  const managed = await requireLeagueAccess(db, organizerId, leagueId);

  db.transaction(
    (tx) => {
      requireSeasonInLeague(tx, leagueId, seasonId);
      const appRow = findApplicationByHandle(tx, seasonId, applicationId);
      if (!appRow) {
        throw new AppError("NOT_FOUND", "Application not found.");
      }
      const userId = appRow.userId;
      if (appRow.status === "joined") {
        return;
      }
      if (appRow.status !== "pending" && appRow.status !== "waitlisted") {
        throw new AppError("CONFLICT", "This application is no longer active.");
      }
      const recruitmentRow = tx
        .select({ capacity: recruitment.capacity })
        .from(recruitment)
        .where(eq(recruitment.seasonId, seasonId))
        .get();
      if (!recruitmentRow) {
        throw new AppError("CONFLICT", "Configure recruitment for this Season first.");
      }

      const linked = findLinkedPlayer(tx, userId, leagueId);
      if (linked && !linked.active) {
        throw new AppError("CONFLICT", "Ask the organizer to reactivate your Player record first.");
      }
      if (linked?.isSubList) {
        throw new AppError(
          "CONFLICT",
          `${linked.name} is on the Sub List. Move them to the regular roster before joining this Season.`,
        );
      }
      const now = new Date();
      if (linked && hasRosterMembership(tx, seasonId, linked.id)) {
        upsertApplication(tx, seasonId, userId, "joined", now);
        return;
      }

      const rosterCount = countRegularRoster(tx, seasonId);
      if (rosterCount >= recruitmentRow.capacity) {
        throw new AppError(
          "CONFLICT",
          "This Season is full. Remove a Player or increase capacity before approving.",
        );
      }

      const playerId = ensurePlayer(tx, userId, leagueId);
      joinRoster(
        tx,
        { seasonId, leagueId, format: managed.format },
        playerId,
        recruitmentRow.capacity,
        now,
      );
      upsertApplication(tx, seasonId, userId, "joined", now);
    },
    { behavior: "immediate" },
  );
}

export async function rejectApplication(
  db: Db,
  organizerId: string,
  leagueId: string,
  seasonId: string,
  applicationId: string,
): Promise<void> {
  await requireLeagueAccess(db, organizerId, leagueId);

  db.transaction(
    (tx) => {
      requireSeasonInLeague(tx, leagueId, seasonId);
      const appRow = findApplicationByHandle(tx, seasonId, applicationId);
      if (!appRow) {
        throw new AppError("NOT_FOUND", "Application not found.");
      }
      const userId = appRow.userId;
      if (appRow.status === "rejected") {
        return;
      }
      if (appRow.status === "withdrawn") {
        throw new AppError("CONFLICT", "This application was withdrawn.");
      }
      if (appRow.status === "joined") {
        throw new AppError("CONFLICT", "This Player has already joined the Season.");
      }
      tx.update(application)
        .set({ status: "rejected", updatedAt: new Date() })
        .where(and(eq(application.seasonId, seasonId), eq(application.userId, userId)))
        .run();
    },
    { behavior: "immediate" },
  );
}
