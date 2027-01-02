import { randomUUID } from "node:crypto";
import { and, eq } from "drizzle-orm";
import { afterEach, describe, expect, it } from "vite-plus/test";
import { toAppError } from "#/server/errors.ts";
import {
  match,
  matchSlot,
  player,
  seasonPoolMember,
  subEnrollment,
  subInvite,
} from "#/server/schema.ts";
import type { TestHarness } from "#/server/test-harness.ts";
import { createTestHarness } from "#/server/test-harness.ts";
import { updateRecruitmentSettings } from "./recruitment.server.ts";
import {
  approveVolunteer,
  getSeasonVolunteers,
  getSubEnrollmentState,
  isApprovedSub,
  listMySubLists,
  rejectVolunteer,
  volunteer,
  withdrawVolunteer,
} from "./volunteer.server.ts";

async function setupSeason(harness: TestHarness, name = "Spring 2026") {
  const { organizer } = await harness.signUp({
    name: "Claire Vance",
    email: "claire@clubtennis.org",
    password: "topspin-lob-99",
  });
  const league = await harness.createLeague({
    name: "Thursday Night Pool",
    discipline: "doubles",
    format: "pool",
    timezone: "America/New_York",
    defaultVenue: "Oakridge Tennis Center",
    defaultCourtSlots: [{ court: "Court 1", startTime: "18:30" }],
    teamLinesPerMatch: null,
    teamStandingsMode: null,
    defaultAskDaysBefore: 5,
    defaultReminderDaysBefore: 2,
  });
  const season = await harness.createSeason(league.id, {
    name,
    startDate: "2026-05-05",
    endDate: "2026-05-26",
  });
  return { organizer, league, seasonId: season.season.id };
}

async function setSubOpen(
  harness: TestHarness,
  organizerId: string,
  leagueId: string,
  seasonId: string,
  subOpen: boolean,
) {
  await updateRecruitmentSettings(harness.db, organizerId, leagueId, seasonId, {
    listed: false,
    location: "Oakridge Tennis Center",
    schedule: "Tuesdays 6:30 PM",
    level: "3.5–4.5",
    capacity: 8,
    subOpen,
    entry: "approval",
  });
}

describe("community volunteer Sub List lifecycle", () => {
  let harness: TestHarness | undefined;

  afterEach(() => {
    harness?.close();
    harness = undefined;
  });

  it("volunteers with a private profile, preserves existing roster, and only enables offers after approval", async () => {
    harness = createTestHarness({ now: "2026-04-10T14:00:00.000Z" });
    const { organizer, league, seasonId } = await setupSeason(harness);

    const regular = await harness.createPlayer(league.id, {
      name: "Alex Regular",
      email: "alex@example.com",
      preferredChannel: "email",
      skillLabel: "4.0",
    });
    await harness.enrollPoolPlayers(league.id, seasonId, [regular.id]);

    // Same name and email as the existing roster Player: accounts never match by contact or name.
    const visitor = harness.createVisitor();
    const { account } = await visitor.signUpPlayer({
      name: "Alex Regular",
      email: "alex@example.com",
      password: "topspin-lob-99",
      adultConfirmed: true,
    });

    // Closed Sub List rejects volunteering.
    expect(() => volunteer(harness!.db, account.id, seasonId)).toThrow();
    await setSubOpen(harness, organizer.id, league.id, seasonId, true);

    // Listed is still false: volunteering is independent of public discovery visibility.
    expect(getSubEnrollmentState(harness.db, account.id, seasonId)).toMatchObject({
      subOpen: true,
      status: null,
      canVolunteer: true,
      canWithdraw: false,
    });

    volunteer(harness.db, account.id, seasonId);
    const pendingState = getSubEnrollmentState(harness.db, account.id, seasonId);
    expect(pendingState).toMatchObject({
      status: "pending",
      canVolunteer: false,
      canWithdraw: true,
    });
    expect(isApprovedSub(harness.db, seasonId, regular.id)).toBe(false);

    const enrollment = harness.db
      .select()
      .from(subEnrollment)
      .where(and(eq(subEnrollment.seasonId, seasonId), eq(subEnrollment.userId, account.id)))
      .get();
    expect(enrollment?.status).toBe("pending");
    expect(enrollment?.playerId).not.toBe(regular.id);

    // New account-owned Player is private-contact and existing regular roster is untouched.
    const createdPlayer = harness.db
      .select()
      .from(player)
      .where(eq(player.id, enrollment!.playerId))
      .get();
    expect(createdPlayer?.email).toBeNull();
    expect(createdPlayer?.phone).toBeNull();
    expect(isApprovedSub(harness.db, seasonId, enrollment!.playerId)).toBe(false);

    const rosterAfterJoin = harness.db
      .select()
      .from(seasonPoolMember)
      .where(eq(seasonPoolMember.seasonId, seasonId))
      .all();
    expect(rosterAfterJoin.map((row) => row.playerId)).toEqual([regular.id]);
    expect(harness.db.select().from(player).where(eq(player.id, regular.id)).get()?.isSubList).toBe(
      false,
    );

    // Pending is visible to the organizer and to the player's Sub Lists; offers stay unauthorized.
    expect((await getSeasonVolunteers(harness.db, organizer.id, league.id, seasonId)).length).toBe(
      1,
    );
    expect(listMySubLists(harness.db, account.id).map((row) => row.status)).toEqual(["pending"]);

    await approveVolunteer(harness.db, organizer.id, league.id, seasonId, enrollment!.playerId);
    expect(isApprovedSub(harness.db, seasonId, enrollment!.playerId)).toBe(true);
    expect(listMySubLists(harness.db, account.id).map((row) => row.status)).toEqual(["approved"]);

    // A second Season shows pending and approved together in MySubLists.
    const secondSeason = await harness.createSeason(league.id, {
      name: "Fall 2026",
      startDate: "2026-09-01",
      endDate: "2026-09-29",
    });
    await setSubOpen(harness, organizer.id, league.id, secondSeason.season.id, true);
    volunteer(harness.db, account.id, secondSeason.season.id);
    expect(
      listMySubLists(harness.db, account.id)
        .map((row) => `${row.seasonName}:${row.status}`)
        .sort(),
    ).toEqual(["Fall 2026:pending", "Spring 2026:approved"]);

    // Another organizer cannot review this League's volunteers.
    const outsider = await harness.createVisitor().signUp({
      name: "Sam Outsider",
      email: "sam@otherclub.org",
      password: "slice-backhand-22",
    });
    await expect(
      getSeasonVolunteers(harness.db, outsider.organizer.id, league.id, seasonId),
    ).rejects.toSatisfy((err: unknown) => toAppError(err).code === "FORBIDDEN");
  });

  it("withdraws, cancels pending Season sub invites, preserves the roster and requires re-approval", async () => {
    harness = createTestHarness({ now: "2026-04-10T14:00:00.000Z" });
    const { organizer, league, seasonId } = await setupSeason(harness);
    await setSubOpen(harness, organizer.id, league.id, seasonId, true);

    const regular = await harness.createPlayer(league.id, {
      name: "Alex Regular",
      email: "alex@example.com",
      preferredChannel: "email",
    });
    await harness.enrollPoolPlayers(league.id, seasonId, [regular.id]);

    const { account } = await harness.createVisitor().signUpPlayer({
      name: "Jordan Sub",
      email: "jordan@example.com",
      password: "topspin-lob-99",
      adultConfirmed: true,
    });
    volunteer(harness.db, account.id, seasonId);
    const enrollment = harness.db
      .select()
      .from(subEnrollment)
      .where(and(eq(subEnrollment.seasonId, seasonId), eq(subEnrollment.userId, account.id)))
      .get();
    const subPlayerId = enrollment!.playerId;
    await approveVolunteer(harness.db, organizer.id, league.id, seasonId, subPlayerId);

    const day = await harness.addLeagueDay(league.id, seasonId, {
      date: "2026-05-05",
      venue: "Oakridge Tennis Center",
      courtSlots: [{ court: "Court 1", startTime: "18:30" }],
    });
    const now = new Date("2026-04-10T14:00:00.000Z");
    const matchId = randomUUID();
    const slotId = randomUUID();
    const inviteId = randomUUID();
    harness.db
      .insert(match)
      .values({
        id: matchId,
        leagueId: league.id,
        seasonId,
        leagueDayId: day.id,
        sortOrder: 0,
        createdAt: now,
        updatedAt: now,
      })
      .run();
    harness.db
      .insert(matchSlot)
      .values({
        id: slotId,
        matchId,
        leagueId: league.id,
        seasonId,
        leagueDayId: day.id,
        side: "a",
        position: 1,
        playerId: regular.id,
        status: "needs_sub",
        isSub: false,
        createdAt: now,
        updatedAt: now,
      })
      .run();
    harness.db
      .insert(subInvite)
      .values({
        id: inviteId,
        leagueId: league.id,
        seasonId,
        leagueDayId: day.id,
        matchId,
        matchSlotId: slotId,
        candidatePlayerId: subPlayerId,
        invitedByUserId: organizer.id,
        tokenHash: "pending-invite-token-hash",
        status: "pending",
        createdAt: now,
        updatedAt: now,
      })
      .run();

    withdrawVolunteer(harness.db, account.id, seasonId);

    expect(
      harness.db
        .select()
        .from(subEnrollment)
        .where(and(eq(subEnrollment.seasonId, seasonId), eq(subEnrollment.userId, account.id)))
        .get()?.status,
    ).toBe("withdrawn");
    expect(
      harness.db.select().from(subInvite).where(eq(subInvite.id, inviteId)).get(),
    ).toMatchObject({ status: "cancelled", cancelReason: "organizer_cancelled" });
    expect(
      harness.db
        .select()
        .from(seasonPoolMember)
        .where(eq(seasonPoolMember.seasonId, seasonId))
        .all()
        .map((row) => row.playerId),
    ).toEqual([regular.id]);
    expect(harness.db.select().from(player).where(eq(player.id, regular.id)).get()?.isSubList).toBe(
      false,
    );
    expect(
      harness.db.select().from(player).where(eq(player.id, subPlayerId)).get()?.isSubList,
    ).toBe(false);
    expect(listMySubLists(harness.db, account.id)).toEqual([]);
    expect(isApprovedSub(harness.db, seasonId, subPlayerId)).toBe(false);

    // Rejoining is pending again and does not revive the cancelled invite.
    volunteer(harness.db, account.id, seasonId);
    expect(
      harness.db
        .select()
        .from(subEnrollment)
        .where(and(eq(subEnrollment.seasonId, seasonId), eq(subEnrollment.userId, account.id)))
        .get()?.status,
    ).toBe("pending");
    expect(
      harness.db.select().from(subInvite).where(eq(subInvite.id, inviteId)).get()?.status,
    ).toBe("cancelled");
  });

  it("cancels pending sub invites for the season when an organizer rejects a volunteer", async () => {
    harness = createTestHarness({ now: "2026-04-10T14:00:00.000Z" });
    const { organizer, league, seasonId } = await setupSeason(harness);
    await setSubOpen(harness, organizer.id, league.id, seasonId, true);

    const otherSeason = await harness.createSeason(league.id, {
      name: "Fall 2026",
      startDate: "2026-09-01",
      endDate: "2026-09-29",
    });
    await setSubOpen(harness, organizer.id, league.id, otherSeason.season.id, true);

    const regular = await harness.createPlayer(league.id, {
      name: "Alex Regular",
      email: "alex@example.com",
      preferredChannel: "email",
    });
    await harness.enrollPoolPlayers(league.id, seasonId, [regular.id]);
    await harness.enrollPoolPlayers(league.id, otherSeason.season.id, [regular.id]);

    const { account } = await harness.createVisitor().signUpPlayer({
      name: "Jordan Sub",
      email: "jordan.reject@example.com",
      password: "topspin-lob-99",
      adultConfirmed: true,
    });
    volunteer(harness.db, account.id, seasonId);
    volunteer(harness.db, account.id, otherSeason.season.id);
    const enrollment = harness.db
      .select()
      .from(subEnrollment)
      .where(and(eq(subEnrollment.seasonId, seasonId), eq(subEnrollment.userId, account.id)))
      .get();
    const subPlayerId = enrollment!.playerId;
    await approveVolunteer(harness.db, organizer.id, league.id, seasonId, subPlayerId);
    await approveVolunteer(harness.db, organizer.id, league.id, otherSeason.season.id, subPlayerId);

    const now = new Date("2026-04-10T14:00:00.000Z");
    const seedPendingInvite = async (
      targetSeasonId: string,
      date: string,
      status: "pending" | "declined",
    ) => {
      const day = await harness!.addLeagueDay(league.id, targetSeasonId, {
        date,
        venue: "Oakridge Tennis Center",
        courtSlots: [{ court: "Court 1", startTime: "18:30" }],
      });
      const matchId = randomUUID();
      const slotId = randomUUID();
      const inviteId = randomUUID();
      harness!.db
        .insert(match)
        .values({
          id: matchId,
          leagueId: league.id,
          seasonId: targetSeasonId,
          leagueDayId: day.id,
          sortOrder: 0,
          createdAt: now,
          updatedAt: now,
        })
        .run();
      harness!.db
        .insert(matchSlot)
        .values({
          id: slotId,
          matchId,
          leagueId: league.id,
          seasonId: targetSeasonId,
          leagueDayId: day.id,
          side: "a",
          position: 1,
          playerId: regular.id,
          status: "needs_sub",
          isSub: false,
          createdAt: now,
          updatedAt: now,
        })
        .run();
      harness!.db
        .insert(subInvite)
        .values({
          id: inviteId,
          leagueId: league.id,
          seasonId: targetSeasonId,
          leagueDayId: day.id,
          matchId,
          matchSlotId: slotId,
          candidatePlayerId: subPlayerId,
          invitedByUserId: organizer.id,
          tokenHash: `token-${inviteId}`,
          status,
          createdAt: now,
          updatedAt: now,
        })
        .run();
      return inviteId;
    };

    const pendingInSeason = await seedPendingInvite(seasonId, "2026-05-05", "pending");
    const declinedInSeason = await seedPendingInvite(seasonId, "2026-05-12", "declined");
    const pendingOtherSeason = await seedPendingInvite(
      otherSeason.season.id,
      "2026-09-01",
      "pending",
    );

    await rejectVolunteer(harness.db, organizer.id, league.id, seasonId, subPlayerId);

    expect(
      harness.db
        .select()
        .from(subEnrollment)
        .where(and(eq(subEnrollment.seasonId, seasonId), eq(subEnrollment.playerId, subPlayerId)))
        .get()?.status,
    ).toBe("rejected");
    expect(isApprovedSub(harness.db, seasonId, subPlayerId)).toBe(false);
    expect(
      harness.db.select().from(subInvite).where(eq(subInvite.id, pendingInSeason)).get(),
    ).toMatchObject({ status: "cancelled", cancelReason: "organizer_cancelled" });
    // Non-pending invites and invites in other seasons remain untouched.
    expect(
      harness.db.select().from(subInvite).where(eq(subInvite.id, declinedInSeason)).get()?.status,
    ).toBe("declined");
    expect(
      harness.db.select().from(subInvite).where(eq(subInvite.id, pendingOtherSeason)).get()?.status,
    ).toBe("pending");
  });
});
