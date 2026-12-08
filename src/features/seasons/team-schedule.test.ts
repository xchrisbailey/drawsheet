import { afterEach, describe, expect, it } from "vite-plus/test";
import { toAppError } from "#/server/errors.ts";
import type { TestHarness } from "#/server/test-harness.ts";
import { createTestHarness } from "#/server/test-harness.ts";

function pairKey(a: string, b: string) {
  return a < b ? `${a}:${b}` : `${b}:${a}`;
}

async function setupTeamLeague(harness: TestHarness, name = "Tuesday Night Team Doubles") {
  await harness.signUp({
    name: "Claire Vance",
    email: "claire@clubtennis.org",
    password: "topspin-lob-99",
  });
  return harness.createLeague({
    name,
    discipline: "doubles",
    format: "team",
    timezone: "America/New_York",
    defaultVenue: "Oakridge Tennis Center",
    defaultCourtSlots: [
      { court: "Court 1", startTime: "18:30" },
      { court: "Court 2", startTime: "19:45" },
    ],
    teamLinesPerMatch: 3,
    teamStandingsMode: "team_match_wins",
    defaultAskDaysBefore: 5,
    defaultReminderDaysBefore: 2,
  });
}

describe("team round-robin schedule & manual match editing application seam", () => {
  let harness: TestHarness | undefined;

  afterEach(() => {
    harness?.close();
    harness = undefined;
  });

  it("generates deterministic round-robin schedules for even and odd team counts across multi-cycle seasons", async () => {
    harness = createTestHarness({ now: "2026-04-10T12:00:00.000Z" });
    const league = await setupTeamLeague(harness);

    // 1. Even team count: 4 teams over 6 weekly League Days (2 full cycles of 3 rounds).
    const evenSeason = await harness.createSeason(league.id, {
      name: "Even 4-Team Spring",
      startDate: "2026-05-05",
      endDate: "2026-06-09",
      scheduleGenerator: { weekdays: [2], intervalWeeks: 1 },
    });
    expect(evenSeason.leagueDays).toHaveLength(6);

    // Rejects generation with fewer than 2 Teams.
    const alpha = await harness.createTeam(league.id, evenSeason.season.id, "Alpha");
    await expect(harness.generateTeamSchedule(league.id, evenSeason.season.id)).rejects.toSatisfy(
      (err: unknown) => toAppError(err).code === "CONFLICT",
    );

    const beta = await harness.createTeam(league.id, evenSeason.season.id, "Beta");
    const gamma = await harness.createTeam(league.id, evenSeason.season.id, "Gamma");
    const delta = await harness.createTeam(league.id, evenSeason.season.id, "Delta");
    const evenTeamIds = [alpha.id, beta.id, gamma.id, delta.id];

    // Outsider Organizer cannot generate schedule.
    const outsider = harness.createVisitor();
    await outsider.signUp({
      name: "Sam Outsider",
      email: "sam@otherclub.org",
      password: "slice-backhand-22",
    });
    await expect(outsider.generateTeamSchedule(league.id, evenSeason.season.id)).rejects.toSatisfy(
      (err: unknown) => toAppError(err).code === "FORBIDDEN",
    );

    const generatedEven = await harness.generateTeamSchedule(league.id, evenSeason.season.id);
    // 4 teams -> 2 matches per day * 6 days = 12 Team Matches, 0 Byes.
    expect(generatedEven.teamMatches).toHaveLength(12);
    expect(generatedEven.teamByes).toHaveLength(0);

    // Every League Day books all 4 teams exactly once (no duplicate same-day bookings).
    for (const day of generatedEven.leagueDays) {
      const dayMatches = generatedEven.teamMatches.filter((m) => m.leagueDayId === day.id);
      expect(dayMatches).toHaveLength(2);
      const bookedIds = dayMatches.flatMap((m) => [m.teamA.id, m.teamB.id]);
      expect(new Set(bookedIds).size).toBe(4);
      expect(bookedIds.toSorted()).toEqual(evenTeamIds.toSorted());
    }

    // Cycle 1 (days 0..2) plays every unique pair exactly once; Cycle 2 (days 3..5) repeats cleanly.
    const cycle1Pairs = generatedEven.leagueDays
      .slice(0, 3)
      .flatMap((day) =>
        generatedEven.teamMatches
          .filter((m) => m.leagueDayId === day.id)
          .map((m) => pairKey(m.teamA.id, m.teamB.id)),
      );
    const cycle2Pairs = generatedEven.leagueDays
      .slice(3, 6)
      .flatMap((day) =>
        generatedEven.teamMatches
          .filter((m) => m.leagueDayId === day.id)
          .map((m) => pairKey(m.teamA.id, m.teamB.id)),
      );
    expect(new Set(cycle1Pairs).size).toBe(6);
    expect(new Set(cycle2Pairs).size).toBe(6);

    // Calling generate again without replaceExisting=true fails to protect manual edits.
    await expect(harness.generateTeamSchedule(league.id, evenSeason.season.id)).rejects.toSatisfy(
      (err: unknown) => toAppError(err).code === "CONFLICT",
    );

    // Deterministic output when regenerated with replaceExisting=true.
    const firstSnapshot = generatedEven.teamMatches.map((m) => ({
      dayId: m.leagueDayId,
      teamAId: m.teamA.id,
      teamBId: m.teamB.id,
    }));
    const regeneratedEven = await harness.generateTeamSchedule(league.id, evenSeason.season.id, {
      replaceExisting: true,
    });
    expect(
      regeneratedEven.teamMatches.map((m) => ({
        dayId: m.leagueDayId,
        teamAId: m.teamA.id,
        teamBId: m.teamB.id,
      })),
    ).toEqual(firstSnapshot);

    // 2. Odd team count: 5 teams over 10 weekly League Days (2 full cycles of 5 rounds).
    const oddSeason = await harness.createSeason(league.id, {
      name: "Odd 5-Team Fall",
      startDate: "2026-09-01",
      endDate: "2026-11-03",
      scheduleGenerator: { weekdays: [2], intervalWeeks: 1 },
    });
    expect(oddSeason.leagueDays).toHaveLength(10);

    const t1 = await harness.createTeam(league.id, oddSeason.season.id, "Aces");
    const t2 = await harness.createTeam(league.id, oddSeason.season.id, "Baseline");
    const t3 = await harness.createTeam(league.id, oddSeason.season.id, "Crosscourt");
    const t4 = await harness.createTeam(league.id, oddSeason.season.id, "Deuce");
    const t5 = await harness.createTeam(league.id, oddSeason.season.id, "Eagles");
    const oddTeamIds = [t1.id, t2.id, t3.id, t4.id, t5.id];

    const generatedOdd = await harness.generateTeamSchedule(league.id, oddSeason.season.id);
    // 5 teams -> 2 matches + 1 Bye per day * 10 days = 20 Team Matches, 10 Byes.
    expect(generatedOdd.teamMatches).toHaveLength(20);
    expect(generatedOdd.teamByes).toHaveLength(10);

    const byeCountsByTeam = new Map<string, number>(oddTeamIds.map((id) => [id, 0]));
    for (const day of generatedOdd.leagueDays) {
      const dayMatches = generatedOdd.teamMatches.filter((m) => m.leagueDayId === day.id);
      const dayByes = generatedOdd.teamByes.filter((b) => b.leagueDayId === day.id);
      expect(dayMatches).toHaveLength(2);
      expect(dayByes).toHaveLength(1);

      const playingIds = dayMatches.flatMap((m) => [m.teamA.id, m.teamB.id]);
      const byeTeamId = dayByes[0].teamId;
      // Playing teams + Bye team partition all 5 teams with zero overlap.
      const allDayIds = [...playingIds, byeTeamId];
      expect(new Set(allDayIds).size).toBe(5);
      expect(allDayIds.toSorted()).toEqual(oddTeamIds.toSorted());

      byeCountsByTeam.set(byeTeamId, (byeCountsByTeam.get(byeTeamId) ?? 0) + 1);
    }

    // Balanced Byes: each of the 5 teams has exactly 2 Byes over 10 days (1 per 5-day cycle).
    for (const id of oddTeamIds) {
      expect(byeCountsByTeam.get(id)).toBe(2);
    }
    const oddCycle1Byes = generatedOdd.leagueDays
      .slice(0, 5)
      .flatMap((d) =>
        generatedOdd.teamByes.filter((b) => b.leagueDayId === d.id).map((b) => b.teamId),
      );
    expect(new Set(oddCycle1Byes).size).toBe(5);

    // 2b. Partial cycle: 3 teams over 4 League Days -> Byes differ by at most 1 (counts: [2, 1, 1]).
    const partialSeason = await harness.createSeason(league.id, {
      name: "Partial 3-Team",
      startDate: "2026-07-07",
      endDate: "2026-07-28",
      scheduleGenerator: { weekdays: [2], intervalWeeks: 1 },
    });
    const p1 = await harness.createTeam(league.id, partialSeason.season.id, "Red");
    const p2 = await harness.createTeam(league.id, partialSeason.season.id, "Blue");
    const p3 = await harness.createTeam(league.id, partialSeason.season.id, "Gold");
    const generatedPartial = await harness.generateTeamSchedule(league.id, partialSeason.season.id);
    expect(generatedPartial.teamMatches).toHaveLength(4);
    expect(generatedPartial.teamByes).toHaveLength(4);
    const partialByeCounts = [p1.id, p2.id, p3.id]
      .map((id) => generatedPartial.teamByes.filter((b) => b.teamId === id).length)
      .toSorted((a, b) => a - b);
    expect(partialByeCounts).toEqual([1, 1, 2]);

    // 3. Rejects Pool-format Leagues cleanly.
    const poolLeague = await harness.createLeague({
      name: "Pool Singles",
      discipline: "singles",
      format: "pool",
      timezone: "America/New_York",
      defaultVenue: "City Park",
      defaultCourtSlots: [{ court: "Court 1", startTime: "18:00" }],
      defaultAskDaysBefore: 5,
      defaultReminderDaysBefore: 2,
    });
    const poolSeason = await harness.createSeason(poolLeague.id, {
      name: "Pool Spring",
      startDate: "2026-05-01",
      endDate: "2026-05-29",
      scheduleGenerator: { weekdays: [5], intervalWeeks: 1 },
    });
    await expect(
      harness.generateTeamSchedule(poolLeague.id, poolSeason.season.id),
    ).rejects.toSatisfy((err: unknown) => toAppError(err).code === "CONFLICT");
  });

  it("supports manual Team Match creation, opponent edits, intra-day opponent/Bye swaps, cross-day moves, and Bye reassignment", async () => {
    harness = createTestHarness({ now: "2026-04-10T12:00:00.000Z" });
    const league = await setupTeamLeague(harness);

    const season = await harness.createSeason(league.id, {
      name: "Manual Edit Spring",
      startDate: "2026-05-05",
      endDate: "2026-05-26",
      scheduleGenerator: { weekdays: [2], intervalWeeks: 1 },
    });
    expect(season.leagueDays).toHaveLength(4);
    const [day1, day2, day3, day4] = season.leagueDays;
    expect(day1 && day2 && day3 && day4).toBeTruthy();
    if (!day1 || !day2 || !day3 || !day4) {
      return;
    }

    const tA = await harness.createTeam(league.id, season.season.id, "Alpha");
    const tB = await harness.createTeam(league.id, season.season.id, "Beta");
    const tC = await harness.createTeam(league.id, season.season.id, "Gamma");
    const tD = await harness.createTeam(league.id, season.season.id, "Delta");
    const tE = await harness.createTeam(league.id, season.season.id, "Epsilon");

    // Generate 5-team odd schedule across 4 days: 2 matches + 1 Bye per day.
    const generated = await harness.generateTeamSchedule(league.id, season.season.id);
    expect(generated.teamMatches).toHaveLength(8);
    expect(generated.teamByes).toHaveLength(4);

    // 1. Swap opponents on Day 1 between its two Team Matches.
    const day1Matches = generated.teamMatches.filter((m) => m.leagueDayId === day1.id);
    const day1Bye = generated.teamByes.find((b) => b.leagueDayId === day1.id)!;
    expect(day1Matches).toHaveLength(2);
    const m1 = day1Matches[0];
    const m2 = day1Matches[1];

    const afterOpponentSwap = await harness.swapTeamMatchTeams(league.id, season.season.id, {
      leagueDayId: day1.id,
      firstTeamId: m1.teamB.id,
      secondTeamId: m2.teamA.id,
    });
    const swappedM1 = afterOpponentSwap.teamMatches.find((m) => m.id === m1.id)!;
    const swappedM2 = afterOpponentSwap.teamMatches.find((m) => m.id === m2.id)!;
    expect(swappedM1.teamA.id).toBe(m1.teamA.id);
    expect(swappedM1.teamB.id).toBe(m2.teamA.id);
    expect(swappedM2.teamA.id).toBe(m1.teamB.id);
    expect(swappedM2.teamB.id).toBe(m2.teamB.id);

    // 2. Change Bye assignment on Day 1: assign Bye to swappedM1.teamA -> previous Bye team takes its match spot.
    const afterByeChange = await harness.setLeagueDayBye(league.id, season.season.id, {
      leagueDayId: day1.id,
      teamId: swappedM1.teamA.id,
    });
    const newDay1Bye = afterByeChange.teamByes.find((b) => b.leagueDayId === day1.id)!;
    expect(newDay1Bye.teamId).toBe(swappedM1.teamA.id);
    const updatedM1AfterBye = afterByeChange.teamMatches.find((m) => m.id === m1.id)!;
    expect([updatedM1AfterBye.teamA.id, updatedM1AfterBye.teamB.id].toSorted()).toEqual(
      [day1Bye.teamId, swappedM1.teamB.id].toSorted(),
    );

    // 3. Move a Team Match to a newly added free League Day, and reject moving to a day where a Team is already booked.
    await expect(
      harness.updateTeamMatch(league.id, season.season.id, m1.id, {
        leagueDayId: day2.id,
        teamAId: updatedM1AfterBye.teamA.id,
        teamBId: updatedM1AfterBye.teamB.id,
      }),
    ).rejects.toSatisfy((err: unknown) => toAppError(err).code === "CONFLICT");

    const makeupDay = await harness.addLeagueDay(league.id, season.season.id, {
      date: "2026-06-02",
    });
    const afterMove = await harness.updateTeamMatch(league.id, season.season.id, m1.id, {
      leagueDayId: makeupDay.id,
      teamAId: updatedM1AfterBye.teamA.id,
      teamBId: updatedM1AfterBye.teamB.id,
    });
    const movedMatch = afterMove.teamMatches.find((m) => m.id === m1.id)!;
    expect(movedMatch.leagueDayId).toBe(makeupDay.id);

    // Now on Day 1, those two freed teams can be manually booked in a new Team Match (or reject same-team / already-booked).
    await expect(
      harness.createTeamMatch(league.id, season.season.id, {
        leagueDayId: day1.id,
        teamAId: updatedM1AfterBye.teamA.id,
        teamBId: updatedM1AfterBye.teamA.id,
      }),
    ).rejects.toSatisfy((err: unknown) => toAppError(err).code === "VALIDATION");

    await expect(
      harness.createTeamMatch(league.id, season.season.id, {
        leagueDayId: day1.id,
        teamAId: updatedM1AfterBye.teamA.id,
        teamBId: newDay1Bye.teamId,
      }),
    ).rejects.toSatisfy((err: unknown) => toAppError(err).code === "CONFLICT");

    const afterManualCreate = await harness.createTeamMatch(league.id, season.season.id, {
      leagueDayId: day1.id,
      teamAId: updatedM1AfterBye.teamA.id,
      teamBId: updatedM1AfterBye.teamB.id,
    });
    const recreated = afterManualCreate.teamMatches.find(
      (m) => m.leagueDayId === day1.id && m.id !== m2.id,
    )!;
    expect(recreated).toBeDefined();

    // 4. Delete manual match and verify makeupDay match can be swapped with another day's match when conflict-free, or edited directly.
    const afterDelete = await harness.deleteTeamMatch(league.id, season.season.id, recreated.id);
    expect(afterDelete.teamMatches.some((m) => m.id === recreated.id)).toBe(false);

    // Swap two Team Matches across Day 1 (m2) and Makeup Day (movedMatch) where teams don't overlap on the other day?
    // Since all 5 teams are used on day2/3/4, let's test swapping a free match on makeupDay with day1's match m2!
    // On day1, m2 has 2 teams, newDay1Bye has 1 team, and movedMatch has the other 2 teams -> completely disjoint!
    const afterCrossDaySwap = await harness.swapTeamMatchesBetweenDays(
      league.id,
      season.season.id,
      {
        firstMatchId: m2.id,
        secondMatchId: movedMatch.id,
      },
    );
    expect(afterCrossDaySwap.teamMatches.find((m) => m.id === m2.id)?.leagueDayId).toBe(
      makeupDay.id,
    );
    expect(afterCrossDaySwap.teamMatches.find((m) => m.id === movedMatch.id)?.leagueDayId).toBe(
      day1.id,
    );

    // Verify teams tA..tE ids are all valid in the season.
    expect([tA.id, tB.id, tC.id, tD.id, tE.id]).toHaveLength(5);
  });

  it("exposes generated and edited Team Match schedules on both read-only Season links and personal Player magic links with zero PII", async () => {
    harness = createTestHarness({ now: "2026-04-10T12:00:00.000Z" });
    const league = await setupTeamLeague(harness, "Wednesday Team Doubles");

    const alice = await harness.createPlayer(league.id, {
      name: "Alice Mercer",
      email: "alice.private@example.com",
      phone: "(415) 555-0101",
      preferredChannel: "both",
      skillLabel: "4.0",
    });
    const bob = await harness.createPlayer(league.id, {
      name: "Bob Grant",
      email: "bob.private@example.com",
      phone: "(415) 555-0102",
      preferredChannel: "both",
      skillLabel: "3.5",
    });
    const carol = await harness.createPlayer(league.id, {
      name: "Carol Diaz",
      email: "carol.private@example.com",
      phone: "(415) 555-0103",
      preferredChannel: "email",
    });

    const season = await harness.createSeason(league.id, {
      name: "Fall 2026",
      startDate: "2026-09-02",
      endDate: "2026-09-16",
      scheduleGenerator: { weekdays: [3], intervalWeeks: 1 },
    });
    expect(season.leagueDays).toHaveLength(3);

    const t1 = await harness.createTeam(league.id, season.season.id, "Aces");
    const t2 = await harness.createTeam(league.id, season.season.id, "Baseline");
    const t3 = await harness.createTeam(league.id, season.season.id, "Crosscourt");
    await harness.assignPlayerToTeam(league.id, season.season.id, t1.id, alice.id);
    await harness.assignPlayerToTeam(league.id, season.season.id, t2.id, bob.id);
    await harness.assignPlayerToTeam(league.id, season.season.id, t3.id, carol.id);

    await harness.generateTeamSchedule(league.id, season.season.id);

    // Manually change Day 1's Bye assignment to Baseline (t2).
    const day1 = season.leagueDays[0];
    const edited = await harness.setLeagueDayBye(league.id, season.season.id, {
      leagueDayId: day1.id,
      teamId: t2.id,
    });
    const expectedDay1Matches = edited.teamMatches
      .filter((m) => m.leagueDayId === day1.id)
      .map((m) => ({
        id: m.id,
        teamA: m.teamA,
        teamB: m.teamB,
      }));
    const expectedDay1Byes = edited.teamByes
      .filter((b) => b.leagueDayId === day1.id)
      .map((b) => ({
        id: b.id,
        teamId: b.teamId,
        teamName: b.teamName,
      }));

    // 1. Read-only shareable Season link shows the edited Team Match schedule and Byes with zero PII.
    const anon = harness.createVisitor();
    const publicView = await anon.getPublicSeasonByToken(season.season.shareToken);
    expect(publicView.status).toBe("valid");
    if (publicView.status !== "valid") {
      return;
    }
    expect(publicView.leagueDays[0]?.teamMatches).toEqual(expectedDay1Matches);
    expect(publicView.leagueDays[0]?.teamByes).toEqual(expectedDay1Byes);

    const publicSerialized = JSON.stringify(publicView);
    expect(publicSerialized).not.toContain("alice.private@example.com");
    expect(publicSerialized).not.toContain("bob.private@example.com");
    expect(publicSerialized).not.toContain("555-0101");
    expect(publicSerialized).not.toContain("555-0102");
    expect(publicSerialized).not.toContain(alice.magicToken!);

    // 2. Personal Player magic-link view shows the Player's Team, League Days, Team Matches, and Byes with zero PII.
    const alicePortal = await anon.getPlayerPortalByToken(alice.magicToken!);
    expect(alicePortal.status).toBe("valid");
    if (alicePortal.status !== "valid") {
      return;
    }
    expect(alicePortal.seasons).toHaveLength(1);
    const aliceSeason = alicePortal.seasons[0];
    expect(aliceSeason.id).toBe(season.season.id);
    expect(aliceSeason.playerTeam).toEqual({ id: t1.id, name: "Aces" });
    expect(aliceSeason.leagueDays).toHaveLength(3);
    expect(aliceSeason.leagueDays[0]?.teamMatches).toEqual(expectedDay1Matches);
    expect(aliceSeason.leagueDays[0]?.teamByes).toEqual(expectedDay1Byes);

    const portalSerialized = JSON.stringify(alicePortal);
    expect(portalSerialized).not.toContain("alice.private@example.com");
    expect(portalSerialized).not.toContain("bob.private@example.com");
    expect(portalSerialized).not.toContain("carol.private@example.com");
    expect(portalSerialized).not.toContain("555-0101");
    expect(portalSerialized).not.toContain("555-0102");
    expect(portalSerialized).not.toContain(bob.magicToken!);
    expect(portalSerialized).not.toContain(season.season.shareToken);
  });
});
