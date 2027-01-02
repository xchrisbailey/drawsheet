import { randomUUID } from "node:crypto";
import { eq } from "drizzle-orm";
import { afterEach, describe, expect, it } from "vite-plus/test";
import { toAppError } from "#/server/errors.ts";
import {
  application,
  player as leaguePlayer,
  playerLink,
  playerProfile,
  recruitmentInvite,
  seasonPoolMember,
  subEnrollment,
} from "#/server/schema.ts";
import type { TestHarness, TestVisitor } from "#/server/test-harness.ts";
import { createTestHarness } from "#/server/test-harness.ts";
import {
  applicationIdForUser,
  approveApplication,
  getEntryStatus,
  requestEntry,
} from "./entry.server.ts";
import {
  acceptInboxInvitation,
  declineInboxInvitation,
  listPlayerInbox,
  withdrawInboxApplication,
  withdrawInboxSubEnrollment,
} from "./inbox.server.ts";
import { closeRecruitment, updateRecruitmentSettings } from "./recruitment.server.ts";
import { approveVolunteer, rejectVolunteer, volunteer } from "./volunteer.server.ts";

const DAY_MS = 24 * 60 * 60 * 1000;

type ListingOptions = {
  format?: "team" | "pool";
  capacity?: number;
  entry?: "instant" | "approval";
  subOpen?: boolean;
};

async function createListing(
  harness: TestHarness,
  visitor: TestVisitor,
  name: string,
  email: string,
  options: ListingOptions = {},
) {
  const { organizer } = await visitor.signUp({
    name,
    email,
    password: "topspin-lob-99",
  });
  const format = options.format ?? "pool";
  const league = await visitor.createLeague({
    name: `${name}'s League`,
    discipline: "doubles",
    format,
    timezone: "America/New_York",
    defaultVenue: "Oakridge Tennis Center",
    defaultCourtSlots: [{ court: "Court 1", startTime: "18:30" }],
    teamLinesPerMatch: format === "team" ? 2 : null,
    teamStandingsMode: format === "team" ? "team_match_wins" : null,
    defaultAskDaysBefore: 5,
    defaultReminderDaysBefore: 2,
  });
  const season = await visitor.createSeason(league.id, {
    name: "Spring 2026",
    startDate: "2026-05-05",
    endDate: "2026-05-26",
  });
  const settings = {
    listed: true,
    location: "Oakridge Tennis Center",
    schedule: "Tuesdays 6:30 PM",
    level: "3.5 NTRP",
    capacity: options.capacity ?? 4,
    subOpen: options.subOpen ?? true,
    entry: options.entry ?? "instant",
  };
  await updateRecruitmentSettings(harness.db, organizer.id, league.id, season.season.id, settings);
  return { organizer, leagueId: league.id, seasonId: season.season.id, settings };
}

async function signUpPlayer(harness: TestHarness, name: string, email: string) {
  const { account } = await harness.createVisitor().signUpPlayer({
    name,
    email,
    password: "topspin-lob-99",
    adultConfirmed: true,
  });
  return account;
}

function addInvite(
  harness: TestHarness,
  params: {
    seasonId: string;
    userId: string;
    kind: "regular" | "sub";
    status?: "pending" | "accepted" | "declined" | "expired" | "revoked";
    createdAt?: Date;
    expiresAt?: Date;
  },
) {
  const id = randomUUID();
  const now = harness.clock.now();
  harness.db
    .insert(recruitmentInvite)
    .values({
      id,
      seasonId: params.seasonId,
      userId: params.userId,
      kind: params.kind,
      status: params.status ?? "pending",
      createdAt: params.createdAt ?? now,
      expiresAt: params.expiresAt ?? new Date(now.getTime() + 7 * DAY_MS),
    })
    .run();
  return id;
}

function expectAppError(fn: () => void, code: "CONFLICT" | "NOT_FOUND" | "FORBIDDEN") {
  try {
    fn();
  } catch (error) {
    expect(toAppError(error).code).toBe(code);
    return;
  }
  throw new Error("Expected an AppError");
}

function inviteStatus(harness: TestHarness, inviteId: string) {
  return harness.db
    .select({ status: recruitmentInvite.status })
    .from(recruitmentInvite)
    .where(eq(recruitmentInvite.id, inviteId))
    .get()?.status;
}

describe("player inbox", () => {
  let harness: TestHarness;

  afterEach(() => {
    harness?.close();
  });

  it("consolidates pending, expired, declined and revoked invitations and respects notify preferences", async () => {
    harness = createTestHarness({ now: "2026-04-10T14:00:00.000Z" });
    const setup = await createListing(harness, harness, "Claire Vance", "claire@club.org", {
      capacity: 2,
      subOpen: true,
    });
    const player = await signUpPlayer(harness, "Dana Inbox", "dana@example.com");
    const now = harness.clock.now();
    const future = new Date(now.getTime() + 7 * DAY_MS);
    const soon = new Date(now.getTime() + 60 * 60 * 1000);
    const regularId = addInvite(harness, {
      seasonId: setup.seasonId,
      userId: player.id,
      kind: "regular",
      expiresAt: future,
    });
    const subId = addInvite(harness, {
      seasonId: setup.seasonId,
      userId: player.id,
      kind: "sub",
      expiresAt: soon,
    });
    addInvite(harness, {
      seasonId: setup.seasonId,
      userId: player.id,
      kind: "regular",
      status: "declined",
      createdAt: new Date(now.getTime() - 2 * DAY_MS),
      expiresAt: future,
    });
    const revokedId = addInvite(harness, {
      seasonId: setup.seasonId,
      userId: player.id,
      kind: "sub",
      status: "revoked",
      createdAt: new Date(now.getTime() - 3 * DAY_MS),
      expiresAt: future,
    });

    let inbox = listPlayerInbox(harness.db, player.id, harness.clock);
    expect(inbox.alertCount).toBe(2);
    expect(inbox.invitations.map((invite) => invite.status).toSorted()).toEqual([
      "declined",
      "pending",
      "pending",
      "revoked",
    ]);
    expect(JSON.stringify(inbox)).not.toContain("dana@example.com");
    expect(JSON.stringify(inbox)).not.toContain("claire@club.org");

    harness.db
      .insert(playerProfile)
      .values({ userId: player.id, displayName: "Dana Inbox", notify: false })
      .run();
    inbox = listPlayerInbox(harness.db, player.id, harness.clock);
    expect(inbox.alertCount).toBe(0);
    expect(inbox.notificationsEnabled).toBe(false);
    expect(inbox.invitations.filter((invite) => invite.status === "pending")).toHaveLength(2);
    harness.db
      .update(playerProfile)
      .set({ notify: true })
      .where(eq(playerProfile.userId, player.id))
      .run();
    expect(listPlayerInbox(harness.db, player.id, harness.clock).alertCount).toBe(2);

    declineInboxInvitation(harness.db, harness.clock, player.id, subId);
    declineInboxInvitation(harness.db, harness.clock, player.id, subId);
    expect(inviteStatus(harness, subId)).toBe("declined");
    expectAppError(
      () => acceptInboxInvitation(harness.db, harness.clock, player.id, subId),
      "CONFLICT",
    );
    expectAppError(
      () => acceptInboxInvitation(harness.db, harness.clock, player.id, revokedId),
      "CONFLICT",
    );
    expect(
      harness.db.select().from(subEnrollment).where(eq(subEnrollment.userId, player.id)).all(),
    ).toEqual([]);
    inbox = listPlayerInbox(harness.db, player.id, harness.clock);
    expect(inbox.alertCount).toBe(1);

    harness.clock.advanceBy(8 * DAY_MS);
    inbox = listPlayerInbox(harness.db, player.id, harness.clock);
    expect(inbox.alertCount).toBe(0);
    expect(inbox.invitations.find((invite) => invite.id === regularId)?.status).toBe("expired");
    expectAppError(
      () => acceptInboxInvitation(harness.db, harness.clock, player.id, regularId),
      "CONFLICT",
    );
    expect(
      harness.db.select().from(application).where(eq(application.userId, player.id)).all(),
    ).toEqual([]);
    expect(
      harness.db
        .select()
        .from(seasonPoolMember)
        .where(eq(seasonPoolMember.seasonId, setup.seasonId))
        .all(),
    ).toEqual([]);
  });

  it("accepts regular invitations through ordinary entry with capacity, closure and rollback safety", async () => {
    harness = createTestHarness({ now: "2026-04-10T14:00:00.000Z" });
    const setup = await createListing(harness, harness, "Claire Vance", "claire@club.org", {
      capacity: 1,
      entry: "instant",
    });
    const filler = await signUpPlayer(harness, "First Filler", "first@example.com");
    const waiter = await signUpPlayer(harness, "Second Waiter", "second@example.com");
    requestEntry(harness.db, filler.id, setup.seasonId);
    const fullInvite = addInvite(harness, {
      seasonId: setup.seasonId,
      userId: waiter.id,
      kind: "regular",
    });

    acceptInboxInvitation(harness.db, harness.clock, waiter.id, fullInvite);
    expect(inviteStatus(harness, fullInvite)).toBe("accepted");
    expect(getEntryStatus(harness.db, waiter.id, setup.seasonId)).toMatchObject({
      status: "waitlisted",
      isJoined: false,
    });
    expect(
      harness.db
        .select()
        .from(seasonPoolMember)
        .where(eq(seasonPoolMember.seasonId, setup.seasonId))
        .all(),
    ).toHaveLength(1);
    const waiterInbox = listPlayerInbox(harness.db, waiter.id, harness.clock);
    expect(waiterInbox.applications.find((row) => row.seasonId === setup.seasonId)).toMatchObject({
      status: "waitlisted",
      remaining: 0,
      canWithdraw: true,
    });
    acceptInboxInvitation(harness.db, harness.clock, waiter.id, fullInvite);
    expect(
      harness.db.select().from(application).where(eq(application.userId, waiter.id)).all(),
    ).toHaveLength(1);

    const approvalSetup = await createListing(
      harness,
      harness.createVisitor(),
      "Rio Rivera",
      "rio@otherclub.org",
      { capacity: 2, entry: "approval" },
    );
    const approver = await signUpPlayer(harness, "Third Approver", "third@example.com");
    const approvalInvite = addInvite(harness, {
      seasonId: approvalSetup.seasonId,
      userId: approver.id,
      kind: "regular",
    });
    await closeRecruitment(
      harness.db,
      approvalSetup.organizer.id,
      approvalSetup.leagueId,
      approvalSetup.seasonId,
    );
    expectAppError(
      () => acceptInboxInvitation(harness.db, harness.clock, approver.id, approvalInvite),
      "CONFLICT",
    );
    expect(inviteStatus(harness, approvalInvite)).toBe("pending");
    expect(
      harness.db.select().from(application).where(eq(application.userId, approver.id)).all(),
    ).toEqual([]);

    await updateRecruitmentSettings(
      harness.db,
      approvalSetup.organizer.id,
      approvalSetup.leagueId,
      approvalSetup.seasonId,
      { ...approvalSetup.settings, listed: true },
    );
    acceptInboxInvitation(harness.db, harness.clock, approver.id, approvalInvite);
    expect(inviteStatus(harness, approvalInvite)).toBe("accepted");
    expect(getEntryStatus(harness.db, approver.id, approvalSetup.seasonId).status).toBe("pending");
    expect(
      harness.db
        .select()
        .from(seasonPoolMember)
        .where(eq(seasonPoolMember.seasonId, approvalSetup.seasonId))
        .all(),
    ).toEqual([]);

    const rollbackSetup = await createListing(
      harness,
      harness.createVisitor(),
      "Mia Morgan",
      "mia@otherclub.org",
      { capacity: 2, entry: "instant" },
    );
    const rollbackPlayer = await signUpPlayer(harness, "Fourth Rollback", "fourth@example.com");
    const rollbackInvite = addInvite(harness, {
      seasonId: rollbackSetup.seasonId,
      userId: rollbackPlayer.id,
      kind: "regular",
    });
    expect(() =>
      harness.db.transaction(
        () => {
          acceptInboxInvitation(harness.db, harness.clock, rollbackPlayer.id, rollbackInvite);
          throw new Error("abort");
        },
        { behavior: "immediate" },
      ),
    ).toThrow("abort");
    expect(inviteStatus(harness, rollbackInvite)).toBe("pending");
    expect(
      harness.db.select().from(application).where(eq(application.userId, rollbackPlayer.id)).all(),
    ).toEqual([]);
    expect(
      harness.db.select().from(playerLink).where(eq(playerLink.userId, rollbackPlayer.id)).all(),
    ).toEqual([]);

    acceptInboxInvitation(harness.db, harness.clock, rollbackPlayer.id, rollbackInvite);
    expect(getEntryStatus(harness.db, rollbackPlayer.id, rollbackSetup.seasonId).status).toBe(
      "joined",
    );
    const link = harness.db
      .select()
      .from(playerLink)
      .where(eq(playerLink.userId, rollbackPlayer.id))
      .get();
    if (!link) {
      throw new Error("Expected linked player");
    }
    const createdPlayer = harness.db
      .select()
      .from(leaguePlayer)
      .where(eq(leaguePlayer.id, link.playerId))
      .get();
    expect(createdPlayer?.email).toBeNull();
    expect(createdPlayer?.phone).toBeNull();
    expect(
      harness.db.select().from(application).where(eq(application.userId, rollbackPlayer.id)).get()
        ?.status,
    ).toBe("joined");
  });

  it("keeps concurrent invitation decisions consistent and routes sub invitations through volunteer sync", async () => {
    harness = createTestHarness({ now: "2026-04-10T14:00:00.000Z" });
    const setup = await createListing(harness, harness, "Claire Vance", "claire@club.org", {
      capacity: 2,
      entry: "instant",
      subOpen: true,
    });
    const racer = await signUpPlayer(harness, "Rae Racer", "rae@example.com");
    const raceInvite = addInvite(harness, {
      seasonId: setup.seasonId,
      userId: racer.id,
      kind: "regular",
    });
    const results = await Promise.allSettled([
      Promise.resolve().then(() =>
        acceptInboxInvitation(harness.db, harness.clock, racer.id, raceInvite),
      ),
      Promise.resolve().then(() =>
        declineInboxInvitation(harness.db, harness.clock, racer.id, raceInvite),
      ),
    ]);
    expect(results.filter((result) => result.status === "fulfilled")).toHaveLength(1);
    expect(results.filter((result) => result.status === "rejected")).toHaveLength(1);
    expect(inviteStatus(harness, raceInvite)).toBe("accepted");
    expect(getEntryStatus(harness.db, racer.id, setup.seasonId).status).toBe("joined");
    expect(
      harness.db
        .select()
        .from(seasonPoolMember)
        .where(eq(seasonPoolMember.seasonId, setup.seasonId))
        .all(),
    ).toHaveLength(1);

    const subPlayer = await signUpPlayer(harness, "Sue Sub", "sue@example.com");
    const subInvite = addInvite(harness, {
      seasonId: setup.seasonId,
      userId: subPlayer.id,
      kind: "sub",
    });
    acceptInboxInvitation(harness.db, harness.clock, subPlayer.id, subInvite);
    acceptInboxInvitation(harness.db, harness.clock, subPlayer.id, subInvite);
    expect(inviteStatus(harness, subInvite)).toBe("accepted");
    const enrollments = harness.db
      .select()
      .from(subEnrollment)
      .where(eq(subEnrollment.userId, subPlayer.id))
      .all();
    expect(enrollments).toHaveLength(1);
    expect(enrollments[0]?.status).toBe("pending");
    const subLink = harness.db
      .select()
      .from(playerLink)
      .where(eq(playerLink.userId, subPlayer.id))
      .get();
    expect(subLink).toBeTruthy();
    expect(getEntryStatus(harness.db, subPlayer.id, setup.seasonId).status).toBe("none");

    const closedSetup = await createListing(
      harness,
      harness.createVisitor(),
      "Nia North",
      "nia@otherclub.org",
      { capacity: 2, entry: "approval", subOpen: false },
    );
    const blocked = await signUpPlayer(harness, "Bea Blocked", "bea@example.com");
    const blockedInvite = addInvite(harness, {
      seasonId: closedSetup.seasonId,
      userId: blocked.id,
      kind: "sub",
    });
    expectAppError(
      () => acceptInboxInvitation(harness.db, harness.clock, blocked.id, blockedInvite),
      "CONFLICT",
    );
    expect(inviteStatus(harness, blockedInvite)).toBe("pending");
    expect(
      harness.db.select().from(subEnrollment).where(eq(subEnrollment.userId, blocked.id)).all(),
    ).toEqual([]);
    await updateRecruitmentSettings(
      harness.db,
      closedSetup.organizer.id,
      closedSetup.leagueId,
      closedSetup.seasonId,
      { ...closedSetup.settings, listed: false, subOpen: true },
    );
    acceptInboxInvitation(harness.db, harness.clock, blocked.id, blockedInvite);
    expect(inviteStatus(harness, blockedInvite)).toBe("accepted");
    expect(
      harness.db.select().from(subEnrollment).where(eq(subEnrollment.userId, blocked.id)).get()
        ?.status,
    ).toBe("pending");
  });

  it("shows current roster state, waitlist updates, withdrawals and Sub List decisions", async () => {
    harness = createTestHarness({ now: "2026-04-10T14:00:00.000Z" });
    const setup = await createListing(harness, harness, "Claire Vance", "claire@club.org", {
      capacity: 1,
      entry: "instant",
      subOpen: true,
    });
    const first = await signUpPlayer(harness, "First Joined", "first@example.com");
    const second = await signUpPlayer(harness, "Second Wait", "second@example.com");
    const third = await signUpPlayer(harness, "Third Stale", "third@example.com");
    const fourth = await signUpPlayer(harness, "Fourth Rejected", "fourth@example.com");
    requestEntry(harness.db, first.id, setup.seasonId);
    requestEntry(harness.db, second.id, setup.seasonId);

    let firstInbox = listPlayerInbox(harness.db, first.id, harness.clock);
    expect(firstInbox.applications[0]).toMatchObject({
      seasonId: setup.seasonId,
      status: "joined",
      capacity: 1,
      remaining: 0,
      canWithdraw: true,
    });
    let secondInbox = listPlayerInbox(harness.db, second.id, harness.clock);
    expect(secondInbox.applications[0]).toMatchObject({
      status: "waitlisted",
      remaining: 0,
      canWithdraw: true,
    });

    harness.db
      .insert(application)
      .values({
        seasonId: setup.seasonId,
        userId: third.id,
        status: "joined",
        updatedAt: harness.clock.now(),
      })
      .run();
    const thirdInbox = listPlayerInbox(harness.db, third.id, harness.clock);
    expect(thirdInbox.applications[0]).toMatchObject({ status: "none", canWithdraw: false });

    withdrawInboxApplication(harness.db, first.id, setup.seasonId);
    withdrawInboxApplication(harness.db, first.id, setup.seasonId);
    expect(getEntryStatus(harness.db, first.id, setup.seasonId).status).toBe("withdrawn");
    firstInbox = listPlayerInbox(harness.db, first.id, harness.clock);
    expect(firstInbox.applications[0]).toMatchObject({
      status: "withdrawn",
      remaining: 1,
      canWithdraw: false,
    });
    secondInbox = listPlayerInbox(harness.db, second.id, harness.clock);
    expect(secondInbox.applications[0]).toMatchObject({
      status: "waitlisted",
      remaining: 1,
      canWithdraw: true,
    });

    await approveApplication(
      harness.db,
      setup.organizer.id,
      setup.leagueId,
      setup.seasonId,
      applicationIdForUser(setup.seasonId, second.id),
    );
    secondInbox = listPlayerInbox(harness.db, second.id, harness.clock);
    expect(secondInbox.applications[0]).toMatchObject({
      status: "joined",
      remaining: 0,
      canWithdraw: true,
    });
    withdrawInboxApplication(harness.db, second.id, setup.seasonId);
    expect(getEntryStatus(harness.db, second.id, setup.seasonId).status).toBe("withdrawn");

    harness.db
      .insert(application)
      .values({
        seasonId: setup.seasonId,
        userId: fourth.id,
        status: "rejected",
        updatedAt: harness.clock.now(),
      })
      .run();
    expectAppError(
      () => withdrawInboxApplication(harness.db, fourth.id, setup.seasonId),
      "CONFLICT",
    );

    volunteer(harness.db, first.id, setup.seasonId);
    const firstSub = harness.db
      .select()
      .from(subEnrollment)
      .where(eq(subEnrollment.userId, first.id))
      .get();
    if (!firstSub) {
      throw new Error("Expected sub enrollment");
    }
    firstInbox = listPlayerInbox(harness.db, first.id, harness.clock);
    expect(firstInbox.subEnrollments[0]).toMatchObject({
      status: "pending",
      canWithdraw: true,
      subOpen: true,
    });
    await rejectVolunteer(
      harness.db,
      setup.organizer.id,
      setup.leagueId,
      setup.seasonId,
      firstSub.playerId,
    );
    firstInbox = listPlayerInbox(harness.db, first.id, harness.clock);
    expect(firstInbox.subEnrollments[0]).toMatchObject({
      status: "rejected",
      canWithdraw: false,
    });
    expectAppError(
      () => withdrawInboxSubEnrollment(harness.db, first.id, setup.seasonId),
      "CONFLICT",
    );

    volunteer(harness.db, second.id, setup.seasonId);
    const secondSub = harness.db
      .select()
      .from(subEnrollment)
      .where(eq(subEnrollment.userId, second.id))
      .get();
    if (!secondSub) {
      throw new Error("Expected sub enrollment");
    }
    await approveVolunteer(
      harness.db,
      setup.organizer.id,
      setup.leagueId,
      setup.seasonId,
      secondSub.playerId,
    );
    secondInbox = listPlayerInbox(harness.db, second.id, harness.clock);
    expect(secondInbox.subEnrollments[0]).toMatchObject({
      status: "approved",
      canWithdraw: true,
    });
    withdrawInboxSubEnrollment(harness.db, second.id, setup.seasonId);
    withdrawInboxSubEnrollment(harness.db, second.id, setup.seasonId);
    secondInbox = listPlayerInbox(harness.db, second.id, harness.clock);
    expect(secondInbox.subEnrollments[0]).toMatchObject({
      status: "withdrawn",
      canWithdraw: false,
    });
  });
});
