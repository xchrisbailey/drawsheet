import { and, desc, eq, lte } from "drizzle-orm";
import type { Clock } from "#/server/clock.ts";
import { systemClock } from "#/server/clock.ts";
import type { Db } from "#/server/db.ts";
import { AppError } from "#/server/errors.ts";
import {
  application,
  league,
  playerProfile,
  recruitment,
  recruitmentInvite,
  season,
  subEnrollment,
} from "#/server/schema.ts";
import { countRegularRoster } from "./capacity.server.ts";
import type { EntryStatus } from "./entry.server.ts";
import { getEntryStatus, requestEntry, withdrawEntry } from "./entry.server.ts";
import type { SubEnrollmentStatus } from "./volunteer.server.ts";
import { volunteer, withdrawVolunteer } from "./volunteer.server.ts";

type Tx = Parameters<Parameters<Db["transaction"]>[0]>[0];
type DbLike = Db | Tx;

export type InboxInvitationStatus = "pending" | "accepted" | "declined" | "expired" | "revoked";

export type InboxInvitation = {
  id: string;
  seasonId: string;
  leagueId: string;
  leagueName: string;
  seasonName: string;
  kind: "regular" | "sub";
  status: InboxInvitationStatus;
  expiresAt: Date;
  createdAt: Date;
  recruitmentOpen: boolean;
  subOpen: boolean;
};

export type InboxApplication = {
  seasonId: string;
  leagueId: string;
  leagueName: string;
  seasonName: string;
  status: EntryStatus;
  updatedAt: Date | null;
  recruitmentOpen: boolean;
  capacity: number | null;
  remaining: number | null;
  canWithdraw: boolean;
};

export type InboxSubEnrollment = {
  seasonId: string;
  leagueId: string;
  leagueName: string;
  seasonName: string;
  status: SubEnrollmentStatus;
  updatedAt: Date;
  recruitmentOpen: boolean;
  subOpen: boolean;
  canWithdraw: boolean;
};

export type PlayerInboxData = {
  invitations: Array<InboxInvitation>;
  applications: Array<InboxApplication>;
  subEnrollments: Array<InboxSubEnrollment>;
  /** Outstanding in-app invitations waiting for a player response. */
  alertCount: number;
  notificationsEnabled: boolean;
};

/** Marks past-due pending invitations as expired before reads and actions. */
export function expireUserInvitations(db: DbLike, userId: string, now: Date): void {
  db.update(recruitmentInvite)
    .set({ status: "expired" })
    .where(
      and(
        eq(recruitmentInvite.userId, userId),
        eq(recruitmentInvite.status, "pending"),
        lte(recruitmentInvite.expiresAt, now),
      ),
    )
    .run();
}

function findInvitation(db: DbLike, userId: string, inviteId: string) {
  const invite = db
    .select({
      id: recruitmentInvite.id,
      seasonId: recruitmentInvite.seasonId,
      kind: recruitmentInvite.kind,
      status: recruitmentInvite.status,
    })
    .from(recruitmentInvite)
    .where(and(eq(recruitmentInvite.id, inviteId), eq(recruitmentInvite.userId, userId)))
    .get();
  if (!invite) {
    throw new AppError("NOT_FOUND", "Invitation not found.");
  }
  return invite;
}

function assertInvitationPending(
  invite: { status: InboxInvitationStatus },
  action: "accept" | "decline",
): void {
  switch (invite.status) {
    case "pending":
      return;
    case "expired":
      throw new AppError("CONFLICT", "This invitation has expired.");
    case "revoked":
      throw new AppError("CONFLICT", "This invitation was revoked by the organizer.");
    case "accepted":
      throw new AppError("CONFLICT", "This invitation was already accepted.");
    case "declined":
      throw new AppError("CONFLICT", "This invitation was already declined.");
    default:
      throw new AppError(
        "CONFLICT",
        `This invitation can no longer be ${action === "accept" ? "accepted" : "declined"}.`,
      );
  }
}

/**
 * Accepts an invitation through the ordinary entry or Sub List flow inside one
 * immediate transaction. Capacity, approval, waitlist and eligibility gates
 * are never bypassed; a repeated accept is a no-op.
 */
export function acceptInboxInvitation(
  db: Db,
  clock: Clock,
  userId: string,
  inviteId: string,
): void {
  const now = clock.now();
  db.transaction(
    (tx) => {
      expireUserInvitations(tx, userId, now);
      const invite = findInvitation(tx, userId, inviteId);
      if (invite.status === "accepted") {
        return;
      }
      assertInvitationPending(invite, "accept");
      const seasonRow = tx
        .select({ listed: recruitment.listed, subOpen: recruitment.subOpen })
        .from(season)
        .leftJoin(recruitment, eq(recruitment.seasonId, season.id))
        .where(eq(season.id, invite.seasonId))
        .get();
      if (!seasonRow) {
        throw new AppError("NOT_FOUND", "Season not found.");
      }
      if (invite.kind === "regular") {
        if (seasonRow.listed !== true) {
          throw new AppError("CONFLICT", "This Season is no longer accepting entries.");
        }
        requestEntry(db, userId, invite.seasonId);
      } else {
        if (seasonRow.subOpen !== true) {
          throw new AppError("CONFLICT", "This Season is not accepting Sub List volunteers.");
        }
        volunteer(db, userId, invite.seasonId);
      }
      tx.update(recruitmentInvite)
        .set({ status: "accepted" })
        .where(
          and(
            eq(recruitmentInvite.id, inviteId),
            eq(recruitmentInvite.userId, userId),
            eq(recruitmentInvite.status, "pending"),
          ),
        )
        .run();
    },
    { behavior: "immediate" },
  );
}

export function declineInboxInvitation(
  db: Db,
  clock: Clock,
  userId: string,
  inviteId: string,
): void {
  const now = clock.now();
  db.transaction(
    (tx) => {
      expireUserInvitations(tx, userId, now);
      const invite = findInvitation(tx, userId, inviteId);
      if (invite.status === "declined") {
        return;
      }
      assertInvitationPending(invite, "decline");
      tx.update(recruitmentInvite)
        .set({ status: "declined" })
        .where(
          and(
            eq(recruitmentInvite.id, inviteId),
            eq(recruitmentInvite.userId, userId),
            eq(recruitmentInvite.status, "pending"),
          ),
        )
        .run();
    },
    { behavior: "immediate" },
  );
}

export function withdrawInboxApplication(db: Db, userId: string, seasonId: string): void {
  db.transaction(
    (tx) => {
      const seasonRow = tx
        .select({ id: season.id })
        .from(season)
        .where(eq(season.id, seasonId))
        .get();
      if (!seasonRow) {
        throw new AppError("NOT_FOUND", "Season not found.");
      }
      const current = getEntryStatus(db, userId, seasonId);
      if (current.status === "withdrawn") {
        return;
      }
      if (
        current.status !== "pending" &&
        current.status !== "waitlisted" &&
        current.status !== "joined"
      ) {
        throw new AppError("CONFLICT", "There is no active entry to withdraw.");
      }
      withdrawEntry(db, userId, seasonId);
    },
    { behavior: "immediate" },
  );
}

export function withdrawInboxSubEnrollment(db: Db, userId: string, seasonId: string): void {
  db.transaction(
    (tx) => {
      const seasonRow = tx
        .select({ id: season.id })
        .from(season)
        .where(eq(season.id, seasonId))
        .get();
      if (!seasonRow) {
        throw new AppError("NOT_FOUND", "Season not found.");
      }
      const enrollment = tx
        .select({ status: subEnrollment.status })
        .from(subEnrollment)
        .where(and(eq(subEnrollment.seasonId, seasonId), eq(subEnrollment.userId, userId)))
        .get();
      if (!enrollment) {
        throw new AppError("NOT_FOUND", "Sub List request not found.");
      }
      if (enrollment.status === "withdrawn") {
        return;
      }
      if (enrollment.status !== "pending" && enrollment.status !== "approved") {
        throw new AppError("CONFLICT", "This Sub List request is no longer active.");
      }
      withdrawVolunteer(db, userId, seasonId);
    },
    { behavior: "immediate" },
  );
}

export function listPlayerInbox(
  db: Db,
  userId: string,
  clock: Clock = systemClock,
): PlayerInboxData {
  expireUserInvitations(db, userId, clock.now());

  const profile = db
    .select({ notify: playerProfile.notify })
    .from(playerProfile)
    .where(eq(playerProfile.userId, userId))
    .get();
  const notificationsEnabled = profile?.notify ?? true;

  const invitationRows = db
    .select({
      id: recruitmentInvite.id,
      seasonId: recruitmentInvite.seasonId,
      kind: recruitmentInvite.kind,
      status: recruitmentInvite.status,
      expiresAt: recruitmentInvite.expiresAt,
      createdAt: recruitmentInvite.createdAt,
      leagueId: league.id,
      leagueName: league.name,
      seasonName: season.name,
      recruitmentListed: recruitment.listed,
      recruitmentSubOpen: recruitment.subOpen,
    })
    .from(recruitmentInvite)
    .innerJoin(season, eq(season.id, recruitmentInvite.seasonId))
    .innerJoin(league, eq(league.id, season.leagueId))
    .leftJoin(recruitment, eq(recruitment.seasonId, season.id))
    .where(eq(recruitmentInvite.userId, userId))
    .orderBy(desc(recruitmentInvite.createdAt), desc(recruitmentInvite.id))
    .all();

  const invitations: Array<InboxInvitation> = invitationRows.map((row) => ({
    id: row.id,
    seasonId: row.seasonId,
    leagueId: row.leagueId,
    leagueName: row.leagueName,
    seasonName: row.seasonName,
    kind: row.kind,
    status: row.status,
    expiresAt: row.expiresAt,
    createdAt: row.createdAt,
    recruitmentOpen: row.recruitmentListed === true,
    subOpen: row.recruitmentSubOpen === true,
  }));
  invitations.sort(
    (a, b) =>
      Number(b.status === "pending") - Number(a.status === "pending") ||
      b.createdAt.getTime() - a.createdAt.getTime() ||
      b.id.localeCompare(a.id),
  );

  const applicationRows = db
    .select({
      seasonId: application.seasonId,
      updatedAt: application.updatedAt,
      leagueId: league.id,
      leagueName: league.name,
      seasonName: season.name,
      capacity: recruitment.capacity,
      recruitmentListed: recruitment.listed,
    })
    .from(application)
    .innerJoin(season, eq(season.id, application.seasonId))
    .innerJoin(league, eq(league.id, season.leagueId))
    .leftJoin(recruitment, eq(recruitment.seasonId, season.id))
    .where(eq(application.userId, userId))
    .orderBy(desc(application.updatedAt), league.name, season.name)
    .all();

  const applications: Array<InboxApplication> = applicationRows.map((row) => {
    const entry = getEntryStatus(db, userId, row.seasonId);
    return {
      seasonId: row.seasonId,
      leagueId: row.leagueId,
      leagueName: row.leagueName,
      seasonName: row.seasonName,
      status: entry.status,
      updatedAt: row.updatedAt,
      recruitmentOpen: row.recruitmentListed === true,
      capacity: row.capacity ?? null,
      remaining:
        row.capacity === null
          ? null
          : Math.max(0, row.capacity - countRegularRoster(db, row.seasonId)),
      canWithdraw:
        entry.status === "pending" || entry.status === "waitlisted" || entry.status === "joined",
    };
  });

  const subRows = db
    .select({
      seasonId: subEnrollment.seasonId,
      status: subEnrollment.status,
      updatedAt: subEnrollment.updatedAt,
      leagueId: league.id,
      leagueName: league.name,
      seasonName: season.name,
      recruitmentListed: recruitment.listed,
      recruitmentSubOpen: recruitment.subOpen,
    })
    .from(subEnrollment)
    .innerJoin(season, eq(season.id, subEnrollment.seasonId))
    .innerJoin(league, eq(league.id, season.leagueId))
    .leftJoin(recruitment, eq(recruitment.seasonId, season.id))
    .where(eq(subEnrollment.userId, userId))
    .orderBy(desc(subEnrollment.updatedAt), league.name, season.name)
    .all();

  const subEnrollments: Array<InboxSubEnrollment> = subRows.map((row) => ({
    seasonId: row.seasonId,
    leagueId: row.leagueId,
    leagueName: row.leagueName,
    seasonName: row.seasonName,
    status: row.status,
    updatedAt: row.updatedAt,
    recruitmentOpen: row.recruitmentListed === true,
    subOpen: row.recruitmentSubOpen === true,
    canWithdraw: row.status === "pending" || row.status === "approved",
  }));

  const pendingCount = invitations.filter((invite) => invite.status === "pending").length;
  return {
    invitations,
    applications,
    subEnrollments,
    alertCount: notificationsEnabled ? pendingCount : 0,
    notificationsEnabled,
  };
}
