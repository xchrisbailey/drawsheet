import { and, eq } from "drizzle-orm";
import { afterEach, describe, expect, it } from "vite-plus/test";
import { toAppError } from "#/server/errors.ts";
import {
  application,
  player as leaguePlayer,
  playerLink,
  seasonPoolMember,
  teamMember,
} from "#/server/schema.ts";
import type { TestHarness, TestVisitor } from "#/server/test-harness.ts";
import { createTestHarness } from "#/server/test-harness.ts";
import {
  applicationIdForUser,
  approveApplication,
  getEntryStatus,
  listApplications,
  listDiscoverListings,
  listListings,
  rejectApplication,
  requestEntry,
  withdrawEntry,
} from "./entry.server.ts";
import { updateRecruitmentSettings } from "./recruitment.server.ts";
import { sendRecruitmentInvite } from "./search.server.ts";

type ListingOptions = {
  format?: "team" | "pool";
  capacity?: number;
  entry?: "instant" | "approval";
  listed?: boolean;
  location?: string;
  schedule?: string;
  level?: string;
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
    defaultVenue: options.location ?? "Oakridge Tennis Center",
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
  const seasonId = season.season.id;
  await updateRecruitmentSettings(harness.db, organizer.id, league.id, seasonId, {
    listed: options.listed ?? true,
    location: options.location ?? "Oakridge Tennis Center",
    schedule: options.schedule ?? "Tuesdays 6:30 PM",
    level: options.level ?? "3.5 NTRP",
    capacity: options.capacity ?? 4,
    subOpen: options.subOpen ?? true,
    entry: options.entry ?? "instant",
  });
  return { organizer, leagueId: league.id, seasonId };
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

describe("community league discovery and entry", () => {
  let harness: TestHarness | undefined;

  afterEach(() => {
    harness?.close();
    harness = undefined;
  });

  it("lists only listed Seasons and filters by location, level, format, schedule and availability", async () => {
    harness = createTestHarness({ now: "2026-04-10T14:00:00.000Z" });
    const teamListing = await createListing(harness, harness, "Claire Vance", "claire@club.org", {
      format: "team",
      capacity: 1,
      entry: "instant",
      location: "Oakridge Tennis Center",
      schedule: "Tuesdays 6:30 PM",
      level: "3.5 NTRP",
      subOpen: true,
    });
    const poolListing = await createListing(
      harness,
      harness.createVisitor(),
      "Sam Rivera",
      "outsider@otherclub.org",
      {
        format: "pool",
        capacity: 4,
        entry: "approval",
        location: "Riverside Courts",
        schedule: "Mondays 7:00 PM",
        level: "4.5 NTRP",
        subOpen: false,
      },
    );
    const unlistedSeason = await harness.createSeason(teamListing.leagueId, {
      name: "Hidden 2026",
      startDate: "2026-09-01",
      endDate: "2026-09-29",
    });
    await updateRecruitmentSettings(
      harness.db,
      teamListing.organizer.id,
      teamListing.leagueId,
      unlistedSeason.season.id,
      {
        listed: false,
        location: "Hidden Courts",
        schedule: "Sundays",
        level: "2.5 NTRP",
        capacity: 4,
        subOpen: true,
        entry: "instant",
      },
    );

    expect(
      listListings(harness.db)
        .map((listing) => listing.seasonId)
        .toSorted(),
    ).toEqual([teamListing.seasonId, poolListing.seasonId].toSorted());
    expect(listListings(harness.db, { location: "oak" }).map((l) => l.seasonId)).toEqual([
      teamListing.seasonId,
    ]);
    expect(listListings(harness.db, { location: "hidden" })).toEqual([]);
    expect(listListings(harness.db, { level: "4.5" }).map((l) => l.seasonId)).toEqual([
      poolListing.seasonId,
    ]);
    expect(listListings(harness.db, { schedule: "tuesdays" }).map((l) => l.seasonId)).toEqual([
      teamListing.seasonId,
    ]);
    expect(listListings(harness.db, { format: "team" }).map((l) => l.seasonId)).toEqual([
      teamListing.seasonId,
    ]);
    expect(listListings(harness.db, { availability: "subs" }).map((l) => l.seasonId)).toEqual([
      teamListing.seasonId,
    ]);

    // Fill the Team Season to check availability and player status annotations.
    const team = await harness.createTeam(teamListing.leagueId, teamListing.seasonId, "Alpha");
    const existing = await harness.createPlayer(teamListing.leagueId, {
      name: "Existing One",
      email: "existing@example.com",
      preferredChannel: "email",
    });
    await harness.assignPlayerToTeam(
      teamListing.leagueId,
      teamListing.seasonId,
      team.id,
      existing.id,
    );

    expect(listListings(harness.db, { availability: "full" }).map((l) => l.seasonId)).toEqual([
      teamListing.seasonId,
    ]);
    expect(listListings(harness.db, { availability: "open" }).map((l) => l.seasonId)).toEqual([
      poolListing.seasonId,
    ]);

    const player = await signUpPlayer(harness, "Dana Player", "dana@example.com");
    const discovery = listDiscoverListings(harness.db, player.id);
    expect(discovery.find((l) => l.seasonId === teamListing.seasonId)?.status).toBe("none");

    requestEntry(harness.db, player.id, poolListing.seasonId);
    const afterApply = listDiscoverListings(harness.db, player.id);
    expect(afterApply.find((l) => l.seasonId === poolListing.seasonId)?.status).toBe("pending");
    expect(afterApply.find((l) => l.seasonId === teamListing.seasonId)?.status).toBe("none");
  });

  it("instant entry places a Player on the least populated Team, prevents duplicates, and withdraws while preserving history", async () => {
    harness = createTestHarness({ now: "2026-04-10T14:00:00.000Z" });
    const setup = await createListing(harness, harness, "Claire Vance", "claire@club.org", {
      format: "team",
      capacity: 3,
      entry: "instant",
    });
    const alpha = await harness.createTeam(setup.leagueId, setup.seasonId, "Alpha");
    const beta = await harness.createTeam(setup.leagueId, setup.seasonId, "Beta");
    const existing = await harness.createPlayer(setup.leagueId, {
      name: "Alex Alpha",
      email: "alex@example.com",
      preferredChannel: "email",
    });
    await harness.assignPlayerToTeam(setup.leagueId, setup.seasonId, alpha.id, existing.id);

    const player = await signUpPlayer(harness, "Jordan Join", "jordan@example.com");
    requestEntry(harness.db, player.id, setup.seasonId);
    // Duplicate request is idempotent and does not create a second membership.
    requestEntry(harness.db, player.id, setup.seasonId);

    expect(getEntryStatus(harness.db, player.id, setup.seasonId)).toMatchObject({
      status: "joined",
      isJoined: true,
    });
    const link = harness.db
      .select()
      .from(playerLink)
      .where(and(eq(playerLink.userId, player.id), eq(playerLink.leagueId, setup.leagueId)))
      .get();
    if (!link) {
      throw new Error("Missing linked player");
    }
    const created = harness.db
      .select()
      .from(leaguePlayer)
      .where(eq(leaguePlayer.id, link.playerId))
      .get();
    expect(created?.email).toBeNull();
    expect(created?.phone).toBeNull();

    const memberships = harness.db
      .select()
      .from(teamMember)
      .where(eq(teamMember.seasonId, setup.seasonId))
      .all();
    expect(
      memberships.filter((row) => row.playerId === link.playerId).map((row) => row.teamId),
    ).toEqual([beta.id]);
    expect(
      harness.db
        .select()
        .from(application)
        .where(and(eq(application.seasonId, setup.seasonId), eq(application.userId, player.id)))
        .get()?.status,
    ).toBe("joined");

    withdrawEntry(harness.db, player.id, setup.seasonId);
    expect(
      harness.db
        .select()
        .from(teamMember)
        .where(and(eq(teamMember.seasonId, setup.seasonId), eq(teamMember.playerId, link.playerId)))
        .get(),
    ).toBeUndefined();
    expect(
      harness.db
        .select()
        .from(application)
        .where(and(eq(application.seasonId, setup.seasonId), eq(application.userId, player.id)))
        .get()?.status,
    ).toBe("withdrawn");
    expect(getEntryStatus(harness.db, player.id, setup.seasonId).status).toBe("withdrawn");
    // Withdrawal preserves the Player record and account link for history.
    expect(
      harness.db.select().from(leaguePlayer).where(eq(leaguePlayer.id, link.playerId)).get(),
    ).toBeTruthy();
    expect(
      harness.db.select().from(playerLink).where(eq(playerLink.playerId, link.playerId)).get(),
    ).toBeTruthy();

    // Re-applying after withdrawal joins again, and a stale joined application with
    // no roster row is treated as not joined.
    requestEntry(harness.db, player.id, setup.seasonId);
    expect(getEntryStatus(harness.db, player.id, setup.seasonId).status).toBe("joined");
    harness.db
      .delete(teamMember)
      .where(and(eq(teamMember.seasonId, setup.seasonId), eq(teamMember.playerId, link.playerId)))
      .run();
    expect(getEntryStatus(harness.db, player.id, setup.seasonId).status).toBe("none");
    requestEntry(harness.db, player.id, setup.seasonId);
    expect(getEntryStatus(harness.db, player.id, setup.seasonId).status).toBe("joined");
    expect(
      harness.db
        .select()
        .from(teamMember)
        .where(and(eq(teamMember.seasonId, setup.seasonId), eq(teamMember.playerId, link.playerId)))
        .get()?.teamId,
    ).toBe(beta.id);
    // Existing Team member is untouched.
    expect(
      harness.db
        .select()
        .from(teamMember)
        .where(and(eq(teamMember.seasonId, setup.seasonId), eq(teamMember.playerId, existing.id)))
        .get()?.teamId,
    ).toBe(alpha.id);
  });

  it("supports approval, rejection, waitlist promotion, capacity protection and organizer access checks", async () => {
    harness = createTestHarness({ now: "2026-04-10T14:00:00.000Z" });
    const setup = await createListing(harness, harness, "Claire Vance", "claire@club.org", {
      format: "pool",
      capacity: 1,
      entry: "approval",
    });
    const playerA = await signUpPlayer(harness, "Pia Pending", "pia@example.com");
    const playerB = await signUpPlayer(harness, "Ben Second", "ben@example.com");
    const playerC = await signUpPlayer(harness, "Cal Waitlist", "cal@example.com");

    requestEntry(harness.db, playerA.id, setup.seasonId);
    requestEntry(harness.db, playerA.id, setup.seasonId);
    requestEntry(harness.db, playerB.id, setup.seasonId);
    expect(getEntryStatus(harness.db, playerA.id, setup.seasonId).status).toBe("pending");
    expect(getEntryStatus(harness.db, playerB.id, setup.seasonId).status).toBe("pending");

    const applications = await listApplications(
      harness.db,
      setup.organizer.id,
      setup.leagueId,
      setup.seasonId,
    );
    expect(
      applications
        .toSorted((a, b) => a.name.localeCompare(b.name))
        .map((row) => [row.name, row.status]),
    ).toEqual([
      ["Ben Second", "pending"],
      ["Pia Pending", "pending"],
    ]);
    const serializedApps = JSON.stringify(applications);
    for (const forbidden of [
      "userId",
      "pia@example.com",
      "ben@example.com",
      playerA.id,
      playerB.id,
    ]) {
      expect(serializedApps).not.toContain(forbidden);
    }
    const appA = applications.find((row) => row.name === "Pia Pending");
    const appB = applications.find((row) => row.name === "Ben Second");
    if (!appA || !appB) {
      throw new Error("Expected pending applications for Pia and Ben");
    }

    // Raw userIds are rejected by approval/rejection endpoints; application handles cannot probe search invites.
    await expect(
      approveApplication(
        harness.db,
        setup.organizer.id,
        setup.leagueId,
        setup.seasonId,
        playerA.id,
      ),
    ).rejects.toSatisfy((err: unknown) => toAppError(err).code === "NOT_FOUND");
    await expect(
      rejectApplication(harness.db, setup.organizer.id, setup.leagueId, setup.seasonId, playerB.id),
    ).rejects.toSatisfy((err: unknown) => toAppError(err).code === "NOT_FOUND");
    await expect(
      sendRecruitmentInvite(
        harness.db,
        setup.organizer.id,
        setup.leagueId,
        setup.seasonId,
        { searchId: appA.applicationId, kind: "regular" },
        harness.clock,
      ),
    ).rejects.toSatisfy((err: unknown) => toAppError(err).code === "NOT_FOUND");

    await approveApplication(
      harness.db,
      setup.organizer.id,
      setup.leagueId,
      setup.seasonId,
      appA.applicationId,
    );
    expect(getEntryStatus(harness.db, playerA.id, setup.seasonId).status).toBe("joined");
    expect(
      harness.db
        .select()
        .from(seasonPoolMember)
        .where(eq(seasonPoolMember.seasonId, setup.seasonId))
        .all().length,
    ).toBe(1);

    // Full Season cannot be overfilled by approving a second pending application.
    await expect(
      approveApplication(
        harness.db,
        setup.organizer.id,
        setup.leagueId,
        setup.seasonId,
        appB.applicationId,
      ),
    ).rejects.toSatisfy((err: unknown) => toAppError(err).code === "CONFLICT");
    expect(getEntryStatus(harness.db, playerB.id, setup.seasonId).status).toBe("pending");

    await rejectApplication(
      harness.db,
      setup.organizer.id,
      setup.leagueId,
      setup.seasonId,
      appB.applicationId,
    );
    expect(getEntryStatus(harness.db, playerB.id, setup.seasonId).status).toBe("rejected");

    // A rejected application cannot be overwritten to withdrawn via withdrawEntry.
    const rejectedRowBefore = harness.db
      .select()
      .from(application)
      .where(and(eq(application.seasonId, setup.seasonId), eq(application.userId, playerB.id)))
      .get();
    expect(() => withdrawEntry(harness!.db, playerB.id, setup.seasonId)).toThrow(
      /already declined/i,
    );
    try {
      withdrawEntry(harness.db, playerB.id, setup.seasonId);
    } catch (error) {
      expect(toAppError(error).code).toBe("CONFLICT");
    }
    const rejectedRowAfter = harness.db
      .select()
      .from(application)
      .where(and(eq(application.seasonId, setup.seasonId), eq(application.userId, playerB.id)))
      .get();
    expect(rejectedRowAfter?.status).toBe("rejected");
    expect(rejectedRowAfter?.updatedAt.getTime()).toBe(rejectedRowBefore?.updatedAt.getTime());

    // A new request when capacity is full is waitlisted.
    requestEntry(harness.db, playerC.id, setup.seasonId);
    expect(getEntryStatus(harness.db, playerC.id, setup.seasonId).status).toBe("waitlisted");
    const appCId = applicationIdForUser(setup.seasonId, playerC.id);
    await expect(
      approveApplication(harness.db, setup.organizer.id, setup.leagueId, setup.seasonId, appCId),
    ).rejects.toSatisfy((err: unknown) => toAppError(err).code === "CONFLICT");

    // Withdrawing frees the place; the waitlisted Player can then be approved.
    withdrawEntry(harness.db, playerA.id, setup.seasonId);
    expect(getEntryStatus(harness.db, playerA.id, setup.seasonId).status).toBe("withdrawn");
    expect(
      harness.db
        .select()
        .from(seasonPoolMember)
        .where(eq(seasonPoolMember.seasonId, setup.seasonId))
        .all(),
    ).toEqual([]);

    const outsider = (
      await harness.createVisitor().signUp({
        name: "Sam Outsider",
        email: "sam@otherclub.org",
        password: "slice-backhand-22",
      })
    ).organizer;
    await expect(
      listApplications(harness.db, outsider.id, setup.leagueId, setup.seasonId),
    ).rejects.toSatisfy((err: unknown) => toAppError(err).code === "FORBIDDEN");
    await expect(
      approveApplication(harness.db, outsider.id, setup.leagueId, setup.seasonId, appCId),
    ).rejects.toSatisfy((err: unknown) => toAppError(err).code === "FORBIDDEN");
    await expect(
      rejectApplication(harness.db, outsider.id, setup.leagueId, setup.seasonId, appCId),
    ).rejects.toSatisfy((err: unknown) => toAppError(err).code === "FORBIDDEN");

    const otherListing = await createListing(
      harness,
      harness.createVisitor(),
      "Rio Rivera",
      "rio@otherclub.org",
      { format: "pool", capacity: 2, entry: "approval" },
    );
    await expect(
      listApplications(harness.db, setup.organizer.id, setup.leagueId, otherListing.seasonId),
    ).rejects.toSatisfy((err: unknown) => toAppError(err).code === "NOT_FOUND");

    await approveApplication(
      harness.db,
      setup.organizer.id,
      setup.leagueId,
      setup.seasonId,
      appCId,
    );
    expect(getEntryStatus(harness.db, playerC.id, setup.seasonId).status).toBe("joined");
    expect(
      harness.db
        .select()
        .from(seasonPoolMember)
        .where(eq(seasonPoolMember.seasonId, setup.seasonId))
        .all().length,
    ).toBe(1);
  });

  it("keeps competing instant requests within capacity and rolls back a failed join transaction", async () => {
    harness = createTestHarness({ now: "2026-04-10T14:00:00.000Z" });
    const setup = await createListing(harness, harness, "Claire Vance", "claire@club.org", {
      format: "pool",
      capacity: 1,
      entry: "instant",
    });
    const first = await signUpPlayer(harness, "First Finisher", "first@example.com");
    const second = await signUpPlayer(harness, "Second Finisher", "second@example.com");

    requestEntry(harness.db, first.id, setup.seasonId);
    requestEntry(harness.db, second.id, setup.seasonId);
    expect(getEntryStatus(harness.db, first.id, setup.seasonId).status).toBe("joined");
    expect(getEntryStatus(harness.db, second.id, setup.seasonId).status).toBe("waitlisted");
    expect(
      harness.db
        .select()
        .from(seasonPoolMember)
        .where(eq(seasonPoolMember.seasonId, setup.seasonId))
        .all().length,
    ).toBe(1);
    expect(listListings(harness.db, { location: "oak" })[0]?.remaining).toBe(0);

    // Team Leagues without a Team cannot join; ensurePlayer creation rolls back atomically.
    const teamSetup = await createListing(
      harness,
      harness.createVisitor(),
      "Sam Rivera",
      "sam@otherclub.org",
      { format: "team", capacity: 2, entry: "instant" },
    );
    const third = await signUpPlayer(harness, "No Team", "noteam@example.com");
    const { db } = harness;
    expect(() => requestEntry(db, third.id, teamSetup.seasonId)).toThrow();
    expect(
      harness.db
        .select()
        .from(playerLink)
        .where(and(eq(playerLink.userId, third.id), eq(playerLink.leagueId, teamSetup.leagueId)))
        .get(),
    ).toBeUndefined();
    expect(
      harness.db
        .select()
        .from(application)
        .where(and(eq(application.seasonId, teamSetup.seasonId), eq(application.userId, third.id)))
        .get(),
    ).toBeUndefined();
  });
});
