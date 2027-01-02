import { and, desc, eq, inArray } from "drizzle-orm";
import { requireLeagueAccess } from "#/features/leagues/leagues.server.ts";
import type { Db } from "#/server/db.ts";
import { AppError } from "#/server/errors.ts";
import { league, player, recruitment, season, subEnrollment, subInvite } from "#/server/schema.ts";
import { ensurePlayer } from "./membership.server.ts";

export type SubEnrollmentStatus = "pending" | "approved" | "rejected" | "withdrawn";

export type SubEnrollmentState = {
  seasonId: string;
  leagueId: string;
  leagueName: string;
  seasonName: string;
  subOpen: boolean;
  status: SubEnrollmentStatus | null;
  canVolunteer: boolean;
  canWithdraw: boolean;
};

export type SeasonVolunteer = {
  playerId: string;
  playerName: string;
  skillLabel: string | null;
  status: SubEnrollmentStatus;
  updatedAt: Date;
};

export type MySubListEntry = {
  seasonId: string;
  leagueId: string;
  leagueName: string;
  seasonName: string;
  status: "pending" | "approved";
  updatedAt: Date;
};

type Tx = Parameters<Parameters<Db["transaction"]>[0]>[0];

function requireSeasonInLeague(
  db: Db | Tx,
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

function requireSeason(db: Db | Tx, seasonId: string): typeof season.$inferSelect {
  const found = db.select().from(season).where(eq(season.id, seasonId)).get();
  if (!found) {
    throw new AppError("NOT_FOUND", "Season not found.");
  }
  return found;
}

function findEnrollment(db: Db, seasonId: string, userId: string) {
  return db
    .select()
    .from(subEnrollment)
    .where(and(eq(subEnrollment.seasonId, seasonId), eq(subEnrollment.userId, userId)))
    .get();
}

// A Player can withdraw after recruitment closes, even with a hidden profile.
export function getSubEnrollmentState(
  db: Db,
  userId: string,
  seasonId: string,
): SubEnrollmentState {
  const seasonRow = requireSeason(db, seasonId);
  const leagueRow = db.select().from(league).where(eq(league.id, seasonRow.leagueId)).get();
  const recruitmentRow = db
    .select({ subOpen: recruitment.subOpen, listed: recruitment.listed })
    .from(recruitment)
    .where(eq(recruitment.seasonId, seasonId))
    .get();
  const enrollment = findEnrollment(db, seasonId, userId);
  if (!recruitmentRow?.subOpen && !enrollment && !recruitmentRow?.listed) {
    throw new AppError("NOT_FOUND", "Season not found.");
  }
  const status = enrollment?.status ?? null;
  const active = status === "pending" || status === "approved";
  return {
    seasonId,
    leagueId: seasonRow.leagueId,
    leagueName: leagueRow?.name ?? "",
    seasonName: seasonRow.name,
    subOpen: recruitmentRow?.subOpen ?? false,
    status,
    canVolunteer: (recruitmentRow?.subOpen ?? false) && !active,
    canWithdraw: active,
  };
}

/**
 * Volunteers a signed-in Player for a Season's Sub List. Each call runs in one
 * transaction with ensurePlayer so a new private-contact Player and link are
 * created atomically. It never touches regular roster tables or isSubList.
 */
export function volunteer(db: Db, userId: string, seasonId: string): void {
  db.transaction((tx) => {
    const seasonRow = requireSeason(tx, seasonId);
    const recruitmentRow = tx
      .select({ subOpen: recruitment.subOpen })
      .from(recruitment)
      .where(eq(recruitment.seasonId, seasonId))
      .get();
    if (!recruitmentRow?.subOpen) {
      throw new AppError("CONFLICT", "This Season is not accepting Sub List volunteers.");
    }

    const playerId = ensurePlayer(tx, userId, seasonRow.leagueId);
    const existing = tx
      .select()
      .from(subEnrollment)
      .where(and(eq(subEnrollment.seasonId, seasonId), eq(subEnrollment.playerId, playerId)))
      .get();
    if (existing?.status === "pending" || existing?.status === "approved") {
      return;
    }

    const now = new Date();
    tx.insert(subEnrollment)
      .values({
        seasonId,
        playerId,
        userId,
        status: "pending",
        updatedAt: now,
      })
      .onConflictDoUpdate({
        target: [subEnrollment.seasonId, subEnrollment.playerId],
        set: { userId, status: "pending", updatedAt: now },
      })
      .run();
  });
}

/**
 * Withdraws the signed-in Player's own Sub List enrollment and cancels every
 * pending substitute invitation for that Player in the Season.
 */
export function withdrawVolunteer(db: Db, userId: string, seasonId: string): void {
  db.transaction((tx) => {
    requireSeason(tx, seasonId);
    const enrollments = tx
      .select()
      .from(subEnrollment)
      .where(and(eq(subEnrollment.seasonId, seasonId), eq(subEnrollment.userId, userId)))
      .all();
    if (enrollments.length === 0) {
      return;
    }

    const now = new Date();
    const playerIds = enrollments.map((row) => row.playerId);
    tx.update(subEnrollment)
      .set({ status: "withdrawn", updatedAt: now })
      .where(and(eq(subEnrollment.seasonId, seasonId), inArray(subEnrollment.playerId, playerIds)))
      .run();
    tx.update(subInvite)
      .set({
        status: "cancelled",
        cancelReason: "organizer_cancelled",
        cancelledAt: now,
        updatedAt: now,
      })
      .where(
        and(
          eq(subInvite.seasonId, seasonId),
          inArray(subInvite.candidatePlayerId, playerIds),
          eq(subInvite.status, "pending"),
        ),
      )
      .run();
  });
}

export function isApprovedSub(db: Db, seasonId: string, playerId: string): boolean {
  const row = db
    .select({ status: subEnrollment.status })
    .from(subEnrollment)
    .where(and(eq(subEnrollment.seasonId, seasonId), eq(subEnrollment.playerId, playerId)))
    .get();
  return row?.status === "approved";
}

export async function getSeasonVolunteers(
  db: Db,
  organizerId: string,
  leagueId: string,
  seasonId: string,
): Promise<Array<SeasonVolunteer>> {
  await requireLeagueAccess(db, organizerId, leagueId);
  requireSeasonInLeague(db, leagueId, seasonId);
  return db
    .select({
      playerId: subEnrollment.playerId,
      playerName: player.name,
      skillLabel: player.skillLabel,
      status: subEnrollment.status,
      updatedAt: subEnrollment.updatedAt,
    })
    .from(subEnrollment)
    .innerJoin(player, eq(player.id, subEnrollment.playerId))
    .where(
      and(
        eq(subEnrollment.seasonId, seasonId),
        inArray(subEnrollment.status, ["pending", "approved", "rejected"]),
      ),
    )
    .orderBy(desc(subEnrollment.updatedAt), player.name)
    .all();
}

export async function approveVolunteer(
  db: Db,
  organizerId: string,
  leagueId: string,
  seasonId: string,
  playerId: string,
): Promise<void> {
  await requireLeagueAccess(db, organizerId, leagueId);

  db.transaction(
    (tx) => {
      requireSeasonInLeague(tx, leagueId, seasonId);
      const enrollment = tx
        .select()
        .from(subEnrollment)
        .where(and(eq(subEnrollment.seasonId, seasonId), eq(subEnrollment.playerId, playerId)))
        .get();
      if (!enrollment) {
        throw new AppError("NOT_FOUND", "Volunteer request not found.");
      }
      if (enrollment.status === "approved") {
        return;
      }
      if (enrollment.status !== "pending") {
        throw new AppError("CONFLICT", "This volunteer request is no longer pending.");
      }
      tx.update(subEnrollment)
        .set({ status: "approved", updatedAt: new Date() })
        .where(and(eq(subEnrollment.seasonId, seasonId), eq(subEnrollment.playerId, playerId)))
        .run();
    },
    { behavior: "immediate" },
  );
}

export async function rejectVolunteer(
  db: Db,
  organizerId: string,
  leagueId: string,
  seasonId: string,
  playerId: string,
): Promise<void> {
  await requireLeagueAccess(db, organizerId, leagueId);

  db.transaction(
    (tx) => {
      requireSeasonInLeague(tx, leagueId, seasonId);
      const enrollment = tx
        .select()
        .from(subEnrollment)
        .where(and(eq(subEnrollment.seasonId, seasonId), eq(subEnrollment.playerId, playerId)))
        .get();
      if (!enrollment) {
        throw new AppError("NOT_FOUND", "Volunteer request not found.");
      }
      if (enrollment.status === "withdrawn") {
        throw new AppError("CONFLICT", "This volunteer request was withdrawn.");
      }
      if (enrollment.status === "rejected") {
        return;
      }
      const now = new Date();
      tx.update(subEnrollment)
        .set({ status: "rejected", updatedAt: now })
        .where(and(eq(subEnrollment.seasonId, seasonId), eq(subEnrollment.playerId, playerId)))
        .run();
      tx.update(subInvite)
        .set({
          status: "cancelled",
          cancelReason: "organizer_cancelled",
          cancelledAt: now,
          updatedAt: now,
        })
        .where(
          and(
            eq(subInvite.seasonId, seasonId),
            eq(subInvite.candidatePlayerId, playerId),
            eq(subInvite.status, "pending"),
          ),
        )
        .run();
    },
    { behavior: "immediate" },
  );
}

export function listMySubLists(db: Db, userId: string): Array<MySubListEntry> {
  const rows = db
    .select({
      seasonId: subEnrollment.seasonId,
      leagueId: season.leagueId,
      leagueName: league.name,
      seasonName: season.name,
      status: subEnrollment.status,
      updatedAt: subEnrollment.updatedAt,
    })
    .from(subEnrollment)
    .innerJoin(season, eq(season.id, subEnrollment.seasonId))
    .innerJoin(league, eq(league.id, season.leagueId))
    .where(
      and(eq(subEnrollment.userId, userId), inArray(subEnrollment.status, ["pending", "approved"])),
    )
    .orderBy(desc(subEnrollment.updatedAt))
    .all();
  return rows.flatMap((row) =>
    row.status === "pending" || row.status === "approved" ? [{ ...row, status: row.status }] : [],
  );
}
