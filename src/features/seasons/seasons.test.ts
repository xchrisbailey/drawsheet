import { recruitment } from "#/server/schema.ts";
import { afterEach, describe, expect, it } from "vite-plus/test";
import { toAppError } from "#/server/errors.ts";
import type { TestHarness } from "#/server/test-harness.ts";
import { createTestHarness } from "#/server/test-harness.ts";

async function setupOrganizerWithLeague(
  harness: TestHarness,
  options?: {
    email?: string;
    name?: string;
    leagueName?: string;
    format?: "team" | "pool";
    timezone?: string;
    defaultVenue?: string;
    defaultCourtSlots?: Array<{ court: string; startTime: string }>;
  },
) {
  await harness.signUp({
    name: options?.name ?? "Claire Vance",
    email: options?.email ?? "claire@clubtennis.org",
    password: "topspin-lob-99",
  });
  const format = options?.format ?? "team";
  return harness.createLeague({
    name: options?.leagueName ?? "Tuesday Night Doubles",
    discipline: "doubles",
    format,
    timezone: options?.timezone ?? "America/New_York",
    defaultVenue: options?.defaultVenue ?? "Oakridge Tennis Center",
    defaultCourtSlots: options?.defaultCourtSlots ?? [
      { court: "Court 1", startTime: "18:30" },
      { court: "Court 2", startTime: "19:45" },
    ],
    teamLinesPerMatch: format === "team" ? 3 : null,
    teamStandingsMode: format === "team" ? "team_match_wins" : null,
    defaultAskDaysBefore: 5,
    defaultReminderDaysBefore: 2,
  });
}

describe("seasons, league days, rosters & season rollover application seam", () => {
  let harness: TestHarness | undefined;

  afterEach(() => {
    harness?.close();
    harness = undefined;
  });

  it("rolls back bulk enrollment and reactivation beyond published capacity", async () => {
    harness = createTestHarness();
    const league = await setupOrganizerWithLeague(harness, { format: "pool" });
    const { season } = await harness.createSeason(league.id, {
      name: "Spring",
      startDate: "2027-03-01",
      endDate: "2027-05-01",
    });
    const a = await harness.createPlayer(league.id, {
      name: "Alex",
      email: "alex@example.org",
      preferredChannel: "email",
    });
    const b = await harness.createPlayer(league.id, {
      name: "Sam",
      email: "sam@example.org",
      preferredChannel: "email",
    });
    harness.db
      .insert(recruitment)
      .values({
        seasonId: season.id,
        listed: true,
        capacity: 1,
        schedule: "Tuesday",
        level: "All",
        location: "Park",
      })
      .run();
    await expect(harness.enrollPoolPlayers(league.id, season.id, [a.id, b.id])).rejects.toThrow(
      /full/,
    );
    await harness.enrollPoolPlayers(league.id, season.id, [b.id]);
    await harness.setPlayerActive(league.id, b.id, false);
    await harness.enrollPoolPlayers(league.id, season.id, [a.id]);
    await expect(harness.setPlayerActive(league.id, b.id, true)).rejects.toThrow(/full/);
  });
  it("creates Seasons with generated and manual League Days inheriting League defaults, and overrides single League Days in isolation", async () => {
    harness = createTestHarness({ now: "2026-04-10T14:00:00.000Z" });

    // Unauthenticated visitor cannot list or create Seasons.
    await expect(harness.listSeasons("missing-league")).rejects.toSatisfy(
      (err: unknown) => toAppError(err).code === "UNAUTHORIZED",
    );

    const league = await setupOrganizerWithLeague(harness, {
      format: "team",
      timezone: "America/New_York",
      defaultVenue: "Oakridge Tennis Center",
      defaultCourtSlots: [
        { court: "Court 1", startTime: "18:30" },
        { court: "Court 2", startTime: "19:45" },
      ],
    });

    // Outsider Organizer cannot access or mutate League Seasons.
    const outsider = harness.createVisitor();
    await outsider.signUp({
      name: "Sam Outsider",
      email: "sam@otherclub.org",
      password: "slice-backhand-22",
    });
    await expect(outsider.listSeasons(league.id)).rejects.toSatisfy(
      (err: unknown) => toAppError(err).code === "FORBIDDEN",
    );
    await expect(
      outsider.createSeason(league.id, {
        name: "Intruder Season",
        startDate: "2026-05-05",
        endDate: "2026-05-26",
      }),
    ).rejects.toSatisfy((err: unknown) => toAppError(err).code === "FORBIDDEN");

    // End date before start date fails validation.
    await expect(
      harness.createSeason(league.id, {
        name: "Bad Dates",
        startDate: "2026-06-01",
        endDate: "2026-05-01",
      }),
    ).rejects.toSatisfy(
      (err: unknown) =>
        toAppError(err).code === "VALIDATION" && toAppError(err).field === "endDate",
    );

    // Create Season generating weekly Tuesday (weekday = 2) League Days from 2026-05-05 to 2026-05-26.
    const created = await harness.createSeason(league.id, {
      name: "Spring 2026",
      startDate: "2026-05-05",
      endDate: "2026-05-26",
      scheduleGenerator: {
        weekdays: [2],
        intervalWeeks: 1,
      },
    });

    expect(created.season).toMatchObject({
      leagueId: league.id,
      name: "Spring 2026",
      startDate: "2026-05-05",
      endDate: "2026-05-26",
      leagueDayCount: 4,
      rolledOverFromSeasonId: null,
    });
    expect(created.season.shareToken.length).toBeGreaterThanOrEqual(32);
    expect(created.season.sharePath).toBe(`/s/${encodeURIComponent(created.season.shareToken)}`);
    expect(created.leagueDays.map((d) => d.date)).toEqual([
      "2026-05-05",
      "2026-05-12",
      "2026-05-19",
      "2026-05-26",
    ]);

    for (const day of created.leagueDays) {
      expect(day.venue).toBe("Oakridge Tennis Center");
      expect(day.courtSlots).toEqual([
        { court: "Court 1", startTime: "18:30" },
        { court: "Court 2", startTime: "19:45" },
      ]);
      expect(day.status).toBe("scheduled");
      expect(day.isVenueOverridden).toBe(false);
      expect(day.isCourtSlotsOverridden).toBe(false);
    }

    // Add an extra makeup League Day copying defaults, and reject duplicate date in the same Season.
    const extraDay = await harness.addLeagueDay(league.id, created.season.id, {
      date: "2026-06-02",
    });
    expect(extraDay.venue).toBe("Oakridge Tennis Center");
    expect(extraDay.courtSlots).toEqual([
      { court: "Court 1", startTime: "18:30" },
      { court: "Court 2", startTime: "19:45" },
    ]);

    await expect(
      harness.addLeagueDay(league.id, created.season.id, {
        date: "2026-05-12",
      }),
    ).rejects.toSatisfy((err: unknown) => toAppError(err).code === "CONFLICT");

    // Override venue and court-and-time slots on 2026-05-12 only.
    const targetDay = created.leagueDays[1];
    expect(targetDay).toBeDefined();
    if (!targetDay) {
      return;
    }

    const overridden = await harness.updateLeagueDay(league.id, created.season.id, targetDay.id, {
      date: "2026-05-12",
      venue: "Riverside Park Courts",
      courtSlots: [
        { court: "Court 4", startTime: "19:00" },
        { court: "Court 5", startTime: "19:00" },
      ],
      notes: "Oakridge resurfacing week",
    });

    expect(overridden).toMatchObject({
      id: targetDay.id,
      date: "2026-05-12",
      venue: "Riverside Park Courts",
      courtSlots: [
        { court: "Court 4", startTime: "19:00" },
        { court: "Court 5", startTime: "19:00" },
      ],
      notes: "Oakridge resurfacing week",
      isVenueOverridden: true,
      isCourtSlotsOverridden: true,
    });

    // Other League Days and League defaults remain untouched.
    const refreshedSeason = await harness.getSeasonDetail(league.id, created.season.id);
    const untouchedDay = refreshedSeason.leagueDays.find((d) => d.date === "2026-05-05");
    expect(untouchedDay?.venue).toBe("Oakridge Tennis Center");
    expect(untouchedDay?.courtSlots).toEqual([
      { court: "Court 1", startTime: "18:30" },
      { court: "Court 2", startTime: "19:45" },
    ]);
    expect(untouchedDay?.isVenueOverridden).toBe(false);
    expect(untouchedDay?.isCourtSlotsOverridden).toBe(false);

    const refreshedLeague = await harness.getLeague(league.id);
    expect(refreshedLeague.defaultVenue).toBe("Oakridge Tennis Center");
    expect(refreshedLeague.defaultCourtSlots).toEqual([
      { court: "Court 1", startTime: "18:30" },
      { court: "Court 2", startTime: "19:45" },
    ]);

    // Generating recurring days again skips already-existing dates cleanly.
    const generatedAgain = await harness.generateLeagueDays(league.id, created.season.id, {
      weekdays: [2],
      intervalWeeks: 1,
    });
    expect(generatedAgain.addedDays).toHaveLength(0);
    expect(generatedAgain.skippedDates).toEqual([
      "2026-05-05",
      "2026-05-12",
      "2026-05-19",
      "2026-05-26",
    ]);
  });

  it("manages Teams and Team assignments in Team Leagues and Player Pool enrollment in Pool Leagues while keeping Sub List separate", async () => {
    harness = createTestHarness({ now: "2026-04-10T14:00:00.000Z" });
    const teamLeague = await setupOrganizerWithLeague(harness, {
      leagueName: "Team Doubles",
      format: "team",
    });

    const outsider = harness.createVisitor();
    await outsider.signUp({
      name: "Other Organizer",
      email: "other@clubtennis.org",
      password: "flat-serve-88",
    });
    const poolLeague = await outsider.createLeague({
      name: "Pool Singles",
      discipline: "singles",
      format: "pool",
      timezone: "America/Chicago",
      defaultVenue: "Oak Park",
      defaultCourtSlots: [{ court: "Court 1", startTime: "19:00" }],
      defaultAskDaysBefore: 5,
      defaultReminderDaysBefore: 2,
    });

    const alice = await harness.createPlayer(teamLeague.id, {
      name: "Alice Mercer",
      email: "alice@example.com",
      preferredChannel: "email",
      skillLabel: "4.0",
    });
    const bob = await harness.createPlayer(teamLeague.id, {
      name: "Bob Grant",
      email: "bob@example.com",
      preferredChannel: "email",
    });
    const subEve = await harness.createPlayer(teamLeague.id, {
      name: "Eve Sub",
      email: "eve@example.com",
      preferredChannel: "email",
      isSubList: true,
    });
    const inactiveCarl = await harness.createPlayer(teamLeague.id, {
      name: "Carl Inactive",
      email: "carl@example.com",
      preferredChannel: "email",
    });
    await harness.setPlayerActive(teamLeague.id, inactiveCarl.id, false);

    const foreignPlayer = await outsider.createPlayer(poolLeague.id, {
      name: "Dana Foreign",
      email: "dana@example.com",
      preferredChannel: "email",
    });

    const teamSeason = await harness.createSeason(teamLeague.id, {
      name: "Spring 2026",
      startDate: "2026-05-05",
      endDate: "2026-06-09",
    });

    // Sub List player Eve is already separated on the Season's Sub List, not eligible for Teams.
    expect(teamSeason.subListPlayers.map((p) => p.id)).toEqual([subEve.id]);
    expect(teamSeason.eligibleRegularPlayers.map((p) => p.id)).toEqual([alice.id, bob.id]);

    // Pool enrollment is forbidden in a Team League.
    await expect(
      harness.enrollPoolPlayers(teamLeague.id, teamSeason.season.id, [alice.id]),
    ).rejects.toSatisfy((err: unknown) => toAppError(err).code === "CONFLICT");

    // Create Teams and reject case-insensitive duplicates.
    const aces = await harness.createTeam(teamLeague.id, teamSeason.season.id, "Baseline Aces");
    await expect(
      harness.createTeam(teamLeague.id, teamSeason.season.id, "baseline aces"),
    ).rejects.toSatisfy((err: unknown) => toAppError(err).code === "CONFLICT");

    const ninjas = await harness.createTeam(teamLeague.id, teamSeason.season.id, "Net Ninjas");
    const renamedNinjas = await harness.updateTeam(
      teamLeague.id,
      teamSeason.season.id,
      ninjas.id,
      "Net Mavericks",
    );
    expect(renamedNinjas.name).toBe("Net Mavericks");

    // Assign Alice to Baseline Aces.
    const acesWithAlice = await harness.assignPlayerToTeam(
      teamLeague.id,
      teamSeason.season.id,
      aces.id,
      alice.id,
    );
    expect(acesWithAlice.members.map((m) => m.id)).toEqual([alice.id]);

    // Reject assigning Alice to a second Team in the same Season.
    await expect(
      harness.assignPlayerToTeam(teamLeague.id, teamSeason.season.id, ninjas.id, alice.id),
    ).rejects.toSatisfy((err: unknown) => toAppError(err).code === "CONFLICT");

    // Reject assigning Sub List player, inactive player, or foreign League player.
    await expect(
      harness.assignPlayerToTeam(teamLeague.id, teamSeason.season.id, aces.id, subEve.id),
    ).rejects.toSatisfy((err: unknown) => toAppError(err).code === "CONFLICT");
    await expect(
      harness.assignPlayerToTeam(teamLeague.id, teamSeason.season.id, aces.id, inactiveCarl.id),
    ).rejects.toSatisfy((err: unknown) => toAppError(err).code === "CONFLICT");
    await expect(
      harness.assignPlayerToTeam(teamLeague.id, teamSeason.season.id, aces.id, foreignPlayer.id),
    ).rejects.toSatisfy((err: unknown) => toAppError(err).code === "NOT_FOUND");

    // Unassign Alice and reassign her to Net Mavericks.
    await harness.removePlayerFromTeam(teamLeague.id, teamSeason.season.id, aces.id, alice.id);
    const mavericksWithAlice = await harness.assignPlayerToTeam(
      teamLeague.id,
      teamSeason.season.id,
      ninjas.id,
      alice.id,
    );
    expect(mavericksWithAlice.members.map((m) => m.id)).toEqual([alice.id]);

    // Pool League: enroll Players into Season's Player Pool.
    const poolPlayer2 = await outsider.createPlayer(poolLeague.id, {
      name: "Evan Pool",
      email: "evan@example.com",
      preferredChannel: "email",
    });
    const poolSub = await outsider.createPlayer(poolLeague.id, {
      name: "Fiona Pool Sub",
      email: "fiona@example.com",
      preferredChannel: "email",
      isSubList: true,
    });
    const poolSeason = await outsider.createSeason(poolLeague.id, {
      name: "Summer Pool",
      startDate: "2026-06-01",
      endDate: "2026-07-20",
    });

    // Team creation is forbidden in a Pool League.
    await expect(
      outsider.createTeam(poolLeague.id, poolSeason.season.id, "Not Allowed"),
    ).rejects.toSatisfy((err: unknown) => toAppError(err).code === "CONFLICT");

    // Sub List player cannot be enrolled in the Player Pool.
    await expect(
      outsider.enrollPoolPlayers(poolLeague.id, poolSeason.season.id, [poolSub.id]),
    ).rejects.toSatisfy((err: unknown) => toAppError(err).code === "CONFLICT");

    const enrolled = await outsider.enrollPoolPlayers(poolLeague.id, poolSeason.season.id, [
      foreignPlayer.id,
      poolPlayer2.id,
    ]);
    expect(enrolled.poolPlayers.map((p) => p.id).toSorted()).toEqual(
      [foreignPlayer.id, poolPlayer2.id].toSorted(),
    );
    expect(enrolled.eligibleRegularPlayers).toHaveLength(0);

    await outsider.removePoolPlayer(poolLeague.id, poolSeason.season.id, poolPlayer2.id);
    const afterRemoval = await outsider.getSeasonDetail(poolLeague.id, poolSeason.season.id);
    expect(afterRemoval.poolPlayers.map((p) => p.id)).toEqual([foreignPlayer.id]);
    expect(afterRemoval.eligibleRegularPlayers.map((p) => p.id)).toEqual([poolPlayer2.id]);
  });

  it("carries over Teams (or Player Pool) and Sub List in one click while skipping inactive Players and isolating Seasons", async () => {
    harness = createTestHarness({ now: "2026-04-10T14:00:00.000Z" });

    // Team League rollover
    const teamLeague = await setupOrganizerWithLeague(harness, {
      leagueName: "Team Rollover League",
      format: "team",
    });

    const p1 = await harness.createPlayer(teamLeague.id, {
      name: "Alice Active",
      email: "alice@example.com",
      preferredChannel: "email",
    });
    const p2 = await harness.createPlayer(teamLeague.id, {
      name: "Bob DeactivatedLater",
      email: "bob@example.com",
      preferredChannel: "email",
    });
    const p3 = await harness.createPlayer(teamLeague.id, {
      name: "Carol MovedToSubLater",
      email: "carol@example.com",
      preferredChannel: "email",
    });
    const sub1 = await harness.createPlayer(teamLeague.id, {
      name: "Eve SubActive",
      email: "eve@example.com",
      preferredChannel: "email",
      isSubList: true,
    });
    const sub2 = await harness.createPlayer(teamLeague.id, {
      name: "Frank SubInactive",
      email: "frank@example.com",
      preferredChannel: "email",
      isSubList: true,
    });

    const spring = await harness.createSeason(teamLeague.id, {
      name: "Spring 2026",
      startDate: "2026-04-14",
      endDate: "2026-05-19",
    });
    const teamAlpha = await harness.createTeam(teamLeague.id, spring.season.id, "Alpha");
    const teamBeta = await harness.createTeam(teamLeague.id, spring.season.id, "Beta");
    await harness.assignPlayerToTeam(teamLeague.id, spring.season.id, teamAlpha.id, p1.id);
    await harness.assignPlayerToTeam(teamLeague.id, spring.season.id, teamAlpha.id, p2.id);
    await harness.assignPlayerToTeam(teamLeague.id, spring.season.id, teamBeta.id, p3.id);

    // Before next season: deactivate Bob, move Carol to Sub List, deactivate Frank.
    await harness.setPlayerActive(teamLeague.id, p2.id, false);
    await harness.setPlayerSubList(teamLeague.id, p3.id, true);
    await harness.setPlayerActive(teamLeague.id, sub2.id, false);

    // Creating a new Season WITHOUT rollover starts with empty Teams and empty Sub List.
    const blankSummer = await harness.createSeason(teamLeague.id, {
      name: "Blank Summer",
      startDate: "2026-06-02",
      endDate: "2026-07-07",
    });
    expect(blankSummer.teams).toHaveLength(0);
    expect(blankSummer.subListPlayers).toHaveLength(0);

    // Creating a new Season WITH one-click rollover copies Teams, active regular members, and active Sub List.
    const fall = await harness.createSeason(teamLeague.id, {
      name: "Fall 2026",
      startDate: "2026-09-01",
      endDate: "2026-10-06",
      rolloverFromSeasonId: spring.season.id,
    });

    expect(fall.season.rolledOverFromSeasonId).toBe(spring.season.id);
    expect(fall.teams.map((t) => ({ name: t.name, members: t.members.map((m) => m.id) }))).toEqual([
      { name: "Alpha", members: [p1.id] },
      { name: "Beta", members: [] },
    ]);
    // Sub List carries over active subs (Eve + Carol who moved to Sub List), excluding inactive Frank.
    expect(fall.subListPlayers.map((s) => s.id).toSorted()).toEqual([p3.id, sub1.id].toSorted());

    // Mutating Fall Season does not mutate Spring Season.
    const fallAlpha = fall.teams.find((t) => t.name === "Alpha");
    expect(fallAlpha).toBeDefined();
    if (fallAlpha) {
      await harness.removePlayerFromTeam(teamLeague.id, fall.season.id, fallAlpha.id, p1.id);
    }
    const springCheck = await harness.getSeasonDetail(teamLeague.id, spring.season.id);
    expect(springCheck.teams.find((t) => t.name === "Alpha")?.members.map((m) => m.id)).toEqual([
      p1.id,
    ]);

    // Pool League rollover (using explicit rolloverFromSeason action as well).
    const poolLeague = await harness.createLeague({
      name: "Pool Rollover League",
      discipline: "singles",
      format: "pool",
      timezone: "America/Chicago",
      defaultVenue: "Oak Park",
      defaultCourtSlots: [{ court: "Court 1", startTime: "18:00" }],
      defaultAskDaysBefore: 5,
      defaultReminderDaysBefore: 2,
    });
    const poolA = await harness.createPlayer(poolLeague.id, {
      name: "Pool A",
      email: "poola@example.com",
      preferredChannel: "email",
    });
    const poolB = await harness.createPlayer(poolLeague.id, {
      name: "Pool B",
      email: "poolb@example.com",
      preferredChannel: "email",
    });
    const poolSub = await harness.createPlayer(poolLeague.id, {
      name: "Pool Sub",
      email: "poolsub@example.com",
      preferredChannel: "email",
      isSubList: true,
    });

    const poolS1 = await harness.createSeason(poolLeague.id, {
      name: "Pool Spring",
      startDate: "2026-04-10",
      endDate: "2026-05-15",
    });
    await harness.enrollPoolPlayers(poolLeague.id, poolS1.season.id, [poolA.id, poolB.id]);
    await harness.setPlayerActive(poolLeague.id, poolB.id, false);

    // Cross-league rollover is rejected.
    await expect(
      harness.rolloverFromSeason(poolLeague.id, poolS1.season.id, spring.season.id),
    ).rejects.toSatisfy((err: unknown) => toAppError(err).code === "NOT_FOUND");

    const poolS2 = await harness.createSeason(poolLeague.id, {
      name: "Pool Summer",
      startDate: "2026-06-05",
      endDate: "2026-07-10",
    });
    const rolled = await harness.rolloverFromSeason(
      poolLeague.id,
      poolS2.season.id,
      poolS1.season.id,
    );
    expect(rolled.summary).toMatchObject({
      sourceSeasonId: poolS1.season.id,
      sourceSeasonName: "Pool Spring",
      teamsCopied: 0,
      playersCopied: 1,
      subListCopied: 1,
      skippedInactiveOrMovedCount: 1,
    });
    expect(rolled.season.poolPlayers.map((p) => p.id)).toEqual([poolA.id]);
    expect(rolled.season.subListPlayers.map((p) => p.id)).toEqual([poolSub.id]);
  });

  it("exposes an unguessable read-only Season shareable link with timezone-formatted League Days and zero PII", async () => {
    harness = createTestHarness({ now: "2026-04-10T14:00:00.000Z" });
    const league = await setupOrganizerWithLeague(harness, {
      email: "claire.private@clubtennis.org",
      leagueName: "Pacific Coast Doubles",
      format: "team",
      timezone: "America/Los_Angeles",
      defaultVenue: "Bayview Club",
      defaultCourtSlots: [
        { court: "Court 1", startTime: "18:30" },
        { court: "Court 2", startTime: "19:45" },
      ],
    });

    const alice = await harness.createPlayer(league.id, {
      name: "Alice Mercer",
      email: "alice.secret@example.com",
      phone: "(415) 555-0199",
      preferredChannel: "both",
      skillLabel: "4.0",
    });
    const eve = await harness.createPlayer(league.id, {
      name: "Eve Sub",
      email: "eve.secret@example.com",
      phone: "(415) 555-0188",
      preferredChannel: "both",
      isSubList: true,
    });

    const season = await harness.createSeason(league.id, {
      name: "Summer 2026",
      startDate: "2026-07-07",
      endDate: "2026-07-14",
      scheduleGenerator: { weekdays: [2], intervalWeeks: 1 },
    });
    const aces = await harness.createTeam(league.id, season.season.id, "Bay Aces");
    await harness.assignPlayerToTeam(league.id, season.season.id, aces.id, alice.id);

    // Override second League Day venue.
    const secondDay = season.leagueDays[1];
    expect(secondDay).toBeDefined();
    if (secondDay) {
      await harness.updateLeagueDay(league.id, season.season.id, secondDay.id, {
        date: secondDay.date,
        venue: "Presidio Courts",
        courtSlots: [{ court: "Court 3", startTime: "17:30" }],
        notes: "Twilight courts",
      });
    }

    // Separate from Player magic token and unguessable.
    expect(season.season.shareToken).not.toBe(alice.magicToken);
    expect(season.season.shareToken).not.toBe(eve.magicToken);
    expect(season.season.shareToken.length).toBeGreaterThanOrEqual(32);

    // Unauthenticated visitor reads invalid and valid share tokens.
    const anon = harness.createVisitor();
    expect(await anon.getPublicSeasonByToken("not-a-real-season-token")).toEqual({
      status: "invalid",
    });

    const publicView = await anon.getPublicSeasonByToken(season.season.shareToken);
    expect(publicView.status).toBe("valid");
    if (publicView.status !== "valid") {
      return;
    }

    // Player gender is Organizer-only; the public Season view never carries it.
    expect(JSON.stringify(publicView)).not.toContain('"gender":');

    expect(publicView.league).toEqual({
      id: league.id,
      name: "Pacific Coast Doubles",
      discipline: "doubles",
      format: "team",
      genderCategory: "open",
      timezone: "America/Los_Angeles",
      defaultVenue: "Bayview Club",
    });
    expect(publicView.season).toEqual({
      id: season.season.id,
      name: "Summer 2026",
      startDate: "2026-07-07",
      endDate: "2026-07-14",
    });

    expect(publicView.leagueDays).toHaveLength(2);
    expect(publicView.leagueDays[0]).toMatchObject({
      date: "2026-07-07",
      venue: "Bayview Club",
      timezoneAbbr: "PDT",
      status: "scheduled",
    });
    expect(publicView.leagueDays[0]?.formattedDate).toContain("Jul 7, 2026");
    expect(publicView.leagueDays[0]?.courtSlots).toEqual([
      { court: "Court 1", startTime: "18:30", formattedTime: "6:30 PM" },
      { court: "Court 2", startTime: "19:45", formattedTime: "7:45 PM" },
    ]);
    expect(publicView.leagueDays[1]).toMatchObject({
      date: "2026-07-14",
      venue: "Presidio Courts",
      notes: "Twilight courts",
      courtSlots: [{ court: "Court 3", startTime: "17:30", formattedTime: "5:30 PM" }],
    });

    expect(publicView.teams).toEqual([
      {
        id: aces.id,
        name: "Bay Aces",
        players: [{ id: alice.id, name: "Alice Mercer", skillLabel: "4.0" }],
      },
    ]);
    expect(publicView.subListPlayers).toEqual([{ id: eve.id, name: "Eve Sub", skillLabel: null }]);

    // Zero PII check across the entire serialized payload.
    const serialized = JSON.stringify(publicView);
    expect(serialized).not.toContain("alice.secret@example.com");
    expect(serialized).not.toContain("eve.secret@example.com");
    expect(serialized).not.toContain("claire.private@clubtennis.org");
    expect(serialized).not.toContain("4155550199");
    expect(serialized).not.toContain("4155550188");
    expect(serialized).not.toContain("555-0199");
    expect(serialized).not.toContain("555-0188");
    expect(serialized).not.toContain("email");
    expect(serialized).not.toContain("phone");
    expect(serialized).not.toContain("magicToken");
    if (alice.magicToken) {
      expect(serialized).not.toContain(alice.magicToken);
    }
    if (eve.magicToken) {
      expect(serialized).not.toContain(eve.magicToken);
    }
    expect(serialized).not.toContain(season.season.shareToken);

    // Regenerating the share link invalidates the old token.
    const regenerated = await harness.regenerateSeasonShareLink(league.id, season.season.id);
    expect(regenerated.shareToken).not.toBe(season.season.shareToken);
    expect(await anon.getPublicSeasonByToken(season.season.shareToken)).toEqual({
      status: "invalid",
    });
    const freshView = await anon.getPublicSeasonByToken(regenerated.shareToken);
    expect(freshView.status).toBe("valid");
  });

  it("removes deactivated or Sub-List-moved Players from Team/Pool rosters in getSeasonDetail and /s/$token while keeping past match results intact", async () => {
    harness = createTestHarness({ now: "2026-06-01T12:00:00.000Z" });
    const teamLeague = await setupOrganizerWithLeague(harness, {
      leagueName: "Midseason Team League",
      format: "team",
      defaultCourtSlots: [{ court: "Court 1", startTime: "18:00" }],
    });
    await harness.updateLeague(teamLeague.id, {
      name: teamLeague.name,
      discipline: "singles",
      format: "team",
      timezone: teamLeague.timezone,
      defaultVenue: teamLeague.defaultVenue,
      defaultCourtSlots: [{ court: "Court 1", startTime: "18:00" }],
      teamLinesPerMatch: 1,
      teamStandingsMode: "team_match_wins",
      defaultAskDaysBefore: teamLeague.defaultAskDaysBefore,
      defaultReminderDaysBefore: teamLeague.defaultReminderDaysBefore,
    });

    const alice = await harness.createPlayer(teamLeague.id, {
      name: "Alice Active",
      email: "alice@example.com",
      preferredChannel: "email",
    });
    const bob = await harness.createPlayer(teamLeague.id, {
      name: "Bob Deactivated",
      email: "bob@example.com",
      preferredChannel: "email",
    });
    const carol = await harness.createPlayer(teamLeague.id, {
      name: "Carol MovedToSub",
      email: "carol@example.com",
      preferredChannel: "email",
    });
    const dave = await harness.createPlayer(teamLeague.id, {
      name: "Dave SubToRoster",
      email: "dave@example.com",
      preferredChannel: "email",
      isSubList: true,
    });

    const teamSeason = await harness.createSeason(teamLeague.id, {
      name: "Summer Team",
      startDate: "2026-06-02",
      endDate: "2026-06-23",
      initialDates: ["2026-06-02", "2026-06-09"],
    });
    const alpha = await harness.createTeam(teamLeague.id, teamSeason.season.id, "Alpha");
    const beta = await harness.createTeam(teamLeague.id, teamSeason.season.id, "Beta");
    await harness.assignPlayerToTeam(teamLeague.id, teamSeason.season.id, alpha.id, alice.id);
    await harness.assignPlayerToTeam(teamLeague.id, teamSeason.season.id, alpha.id, bob.id);
    await harness.assignPlayerToTeam(teamLeague.id, teamSeason.season.id, beta.id, carol.id);

    const day1 = teamSeason.leagueDays[0];
    if (!day1) {
      throw new Error("Expected day1");
    }
    await harness.generateTeamSchedule(teamLeague.id, teamSeason.season.id, {
      replaceExisting: true,
    });
    const detailWithMatch = await harness.getSeasonDetail(teamLeague.id, teamSeason.season.id);
    const tm1 = detailWithMatch.teamMatches.find((m) => m.leagueDayId === day1.id);
    if (!tm1) {
      throw new Error("Expected tm1");
    }

    await harness.saveDraftLineup(teamLeague.id, teamSeason.season.id, day1.id, {
      teamLines: [
        {
          teamMatchId: tm1.id,
          lineNumber: 1,
          court: "Court 1",
          startTime: "18:00",
          sideAPlayerIds: [bob.id],
          sideBPlayerIds: [carol.id],
        },
      ],
    });
    await harness.publishLeagueDayLineup(teamLeague.id, teamSeason.season.id, day1.id);

    const day1Lineup = await harness.getLeagueDayLineup(
      teamLeague.id,
      teamSeason.season.id,
      day1.id,
    );
    const matchId = day1Lineup.teamMatches[0]?.lines[0]?.matchId;
    if (!matchId) {
      throw new Error("Expected matchId");
    }
    await harness.submitOrganizerMatchResult(teamLeague.id, teamSeason.season.id, matchId, {
      outcome: "completed",
      sets: [
        { sideAGames: 6, sideBGames: 4 },
        { sideAGames: 6, sideBGames: 3 },
      ],
    });

    // Mid-season: deactivate Bob, move Carol to Sub List via setPlayerSubList, move Dave off Sub List.
    await harness.setPlayerActive(teamLeague.id, bob.id, false);
    await harness.setPlayerSubList(teamLeague.id, carol.id, true);
    await harness.setPlayerSubList(teamLeague.id, dave.id, false);

    const refreshedTeamSeason = await harness.getSeasonDetail(teamLeague.id, teamSeason.season.id);
    expect(
      refreshedTeamSeason.teams.find((t) => t.id === alpha.id)?.members.map((m) => m.id),
    ).toEqual([alice.id]);
    expect(
      refreshedTeamSeason.teams.find((t) => t.id === beta.id)?.members.map((m) => m.id),
    ).toEqual([]);
    expect(refreshedTeamSeason.subListPlayers.map((p) => p.id)).toEqual([carol.id]);
    expect(refreshedTeamSeason.standings?.format).toBe("team");
    if (refreshedTeamSeason.standings?.format === "team") {
      expect(
        refreshedTeamSeason.standings.rows.find((s) => s.teamId === alpha.id)?.teamMatchWins,
      ).toBe(1);
    }

    const anon = harness.createVisitor();
    const publicTeamSeason = await anon.getPublicSeasonByToken(teamSeason.season.shareToken);
    expect(publicTeamSeason.status).toBe("valid");
    if (publicTeamSeason.status === "valid") {
      expect(
        publicTeamSeason.teams.find((t) => t.id === alpha.id)?.players.map((p) => p.id),
      ).toEqual([alice.id]);
      expect(
        publicTeamSeason.teams.find((t) => t.id === beta.id)?.players.map((p) => p.id),
      ).toEqual([]);
      expect(publicTeamSeason.subListPlayers.map((p) => p.id)).toEqual([carol.id]);
      if (publicTeamSeason.standings?.format === "team") {
        expect(
          publicTeamSeason.standings.rows.find((s) => s.teamId === alpha.id)?.teamMatchWins,
        ).toBe(1);
      }
      const day1Public = publicTeamSeason.leagueDays.find((d) => d.id === day1.id);
      expect(day1Public?.publishedLineup?.teamMatchLines[0]?.lines[0]?.result?.formattedScore).toBe(
        "6-4, 6-3",
      );
    }

    // Pool League: updatePlayer moving a Pool player onto Sub List and deactivating another.
    const poolLeague = await harness.createLeague({
      name: "Midseason Pool League",
      discipline: "singles",
      format: "pool",
      timezone: "America/New_York",
      defaultVenue: "Park Courts",
      defaultCourtSlots: [{ court: "Court 1", startTime: "18:00" }],
      defaultAskDaysBefore: 5,
      defaultReminderDaysBefore: 2,
    });
    const p1 = await harness.createPlayer(poolLeague.id, {
      name: "Pool Keep",
      email: "keep@example.com",
      preferredChannel: "email",
    });
    const p2 = await harness.createPlayer(poolLeague.id, {
      name: "Pool Deactivate",
      email: "deact@example.com",
      preferredChannel: "email",
    });
    const p3 = await harness.createPlayer(poolLeague.id, {
      name: "Pool MoveToSub",
      email: "movetosub@example.com",
      preferredChannel: "email",
    });

    const poolSeason = await harness.createSeason(poolLeague.id, {
      name: "Summer Pool",
      startDate: "2026-06-03",
      endDate: "2026-06-24",
      initialDates: ["2026-06-03"],
    });
    await harness.enrollPoolPlayers(poolLeague.id, poolSeason.season.id, [p1.id, p2.id, p3.id]);

    await harness.setPlayerActive(poolLeague.id, p2.id, false);
    await harness.updatePlayer(poolLeague.id, p3.id, {
      name: p3.name,
      email: p3.email ?? "",
      phone: "",
      preferredChannel: "email",
      skillLabel: "",
      isSubList: true,
    });

    const refreshedPoolSeason = await harness.getSeasonDetail(poolLeague.id, poolSeason.season.id);
    expect(refreshedPoolSeason.poolPlayers.map((p) => p.id)).toEqual([p1.id]);
    expect(refreshedPoolSeason.subListPlayers.map((p) => p.id)).toEqual([p3.id]);

    const publicPoolSeason = await anon.getPublicSeasonByToken(poolSeason.season.shareToken);
    expect(publicPoolSeason.status).toBe("valid");
    if (publicPoolSeason.status === "valid") {
      expect(publicPoolSeason.poolPlayers.map((p) => p.id)).toEqual([p1.id]);
      expect(publicPoolSeason.subListPlayers.map((p) => p.id)).toEqual([p3.id]);
    }
  });

  it("enforces bounded Season spans and League Day generation caps", async () => {
    harness = createTestHarness();
    const league = await setupOrganizerWithLeague(harness, {
      leagueName: "Bounded Season League",
      format: "pool",
    });

    // Rejects Season span > 731 days.
    await expect(
      harness.createSeason(league.id, {
        name: "Multi-Millennium Season",
        startDate: "2026-01-01",
        endDate: "2030-01-01",
      }),
    ).rejects.toSatisfy((err: unknown) => toAppError(err).code === "VALIDATION");

    // Rejects generating > 104 League Days within a valid 2-year span.
    await expect(
      harness.createSeason(league.id, {
        name: "Too Many Days",
        startDate: "2026-01-01",
        endDate: "2027-06-01",
        scheduleGenerator: { weekdays: [0, 1, 2, 3, 4, 5, 6], intervalWeeks: 1 },
      }),
    ).rejects.toSatisfy((err: unknown) => toAppError(err).code === "VALIDATION");
  });
});
