import { eq } from "drizzle-orm";
import { afterEach, describe, expect, it } from "vite-plus/test";
import { toAppError } from "#/server/errors.ts";
import { leagueDay } from "#/server/schema.ts";
import type { TestHarness } from "#/server/test-harness.ts";
import { createTestHarness } from "#/server/test-harness.ts";

function must<T>(value: T | null | undefined, label = "value"): T {
  if (value === null || value === undefined) {
    throw new Error(`Expected ${label} to be defined`);
  }
  return value;
}

function pairKey(a: string, b: string): string {
  return a < b ? `${a}:${b}` : `${b}:${a}`;
}

async function setupPoolDoublesLeague(harness: TestHarness, playerCount = 10, courtCount = 2) {
  await harness.signUp({
    name: "Claire Vance",
    email: "claire@clubtennis.org",
    password: "topspin-lob-99",
  });

  const courtSlots = Array.from({ length: courtCount }, (_, idx) => ({
    court: `Court ${idx + 1}`,
    startTime: idx === 0 ? "18:30" : "19:45",
  }));

  const league = await harness.createLeague({
    name: "Thursday Pool Doubles",
    discipline: "doubles",
    format: "pool",
    timezone: "America/New_York",
    defaultVenue: "Oakridge Tennis Center",
    defaultCourtSlots: courtSlots,
    teamLinesPerMatch: null,
    teamStandingsMode: null,
    defaultAskDaysBefore: 5,
    defaultReminderDaysBefore: 2,
  });

  const season = await harness.createSeason(league.id, {
    name: "Spring 2026",
    startDate: "2026-05-07",
    endDate: "2026-06-11",
    scheduleGenerator: {
      weekdays: [4],
      intervalWeeks: 1,
    },
  });

  const players = [];
  for (let i = 1; i <= playerCount; i += 1) {
    const p = await harness.createPlayer(league.id, {
      name: `Pool Player ${String(i).padStart(2, "0")}`,
      email: `pool${i}@example.com`,
      preferredChannel: "email",
    });
    players.push(p);
  }

  await harness.enrollPoolPlayers(
    league.id,
    season.season.id,
    players.map((p) => p.id),
  );

  return { league, season, players };
}

describe("auto-suggest draft generator & pool bye priority", () => {
  let harness: TestHarness | undefined;

  afterEach(() => {
    harness?.close();
    harness = undefined;
  });

  it("populates a deterministic draft Lineup from confirmed Yes Players only, excludes Maybe/No/non-responders, sends zero notifications, and blocks published or cancelled days", async () => {
    harness = createTestHarness({ now: "2026-05-01T14:00:00.000Z" });
    const setup = await setupPoolDoublesLeague(harness, 8, 1);
    const anon = harness.createVisitor();
    const day1 = setup.season.leagueDays[0];

    // 4 Yes, 1 Maybe, 1 No, 2 Non-responders.
    for (let i = 0; i < 4; i += 1) {
      await anon.submitPlayerAvailability(must(setup.players[i].magicToken), day1.id, "yes");
    }
    await anon.submitPlayerAvailability(must(setup.players[4].magicToken), day1.id, "maybe");
    await anon.submitPlayerAvailability(must(setup.players[5].magicToken), day1.id, "no");

    const draft1 = await harness.autoSuggestDraftLineup(
      setup.league.id,
      setup.season.season.id,
      day1.id,
    );

    expect(draft1.leagueDay.lineupStatus).toBe("draft");
    expect(harness.notifications.messages).toHaveLength(0);

    const assignedIds1 = draft1.poolMatches.flatMap((m) =>
      [...m.sideASlots, ...m.sideBSlots].flatMap((s) => (s.player?.id ? [s.player.id] : [])),
    );
    expect(assignedIds1.toSorted((a, b) => a.localeCompare(b))).toEqual(
      setup.players
        .slice(0, 4)
        .map((p) => p.id)
        .toSorted((a, b) => a.localeCompare(b)),
    );
    expect(draft1.poolByes).toHaveLength(0);

    // Excluded Maybe, No, and non-responders never appear in matches or Byes.
    const excludedIds = setup.players.slice(4).map((p) => p.id);
    for (const id of excludedIds) {
      expect(assignedIds1).not.toContain(id);
    }

    // Running Auto-suggest again produces the exact same deterministic draft.
    const draft2 = await harness.autoSuggestDraftLineup(
      setup.league.id,
      setup.season.season.id,
      day1.id,
    );
    expect(
      draft2.poolMatches.map((m) => ({
        a: m.sideASlots.map((s) => s.player?.id ?? null),
        b: m.sideBSlots.map((s) => s.player?.id ?? null),
      })),
    ).toEqual(
      draft1.poolMatches.map((m) => ({
        a: m.sideASlots.map((s) => s.player?.id ?? null),
        b: m.sideBSlots.map((s) => s.player?.id ?? null),
      })),
    );
    expect(harness.notifications.messages).toHaveLength(0);

    // Rejects Auto-suggest once published.
    await harness.publishLeagueDayLineup(setup.league.id, setup.season.season.id, day1.id);
    await expect(
      harness.autoSuggestDraftLineup(setup.league.id, setup.season.season.id, day1.id),
    ).rejects.toSatisfy((err: unknown) => toAppError(err).code === "CONFLICT");

    // Rejects Auto-suggest on a cancelled League Day.
    const day2 = setup.season.leagueDays[1];
    harness.db
      .update(leagueDay)
      .set({ status: "cancelled" })
      .where(eq(leagueDay.id, day2.id))
      .run();
    await expect(
      harness.autoSuggestDraftLineup(setup.league.id, setup.season.season.id, day2.id),
    ).rejects.toSatisfy((err: unknown) => toAppError(err).code === "CONFLICT");
  });

  it("prioritizes fewest Matches played and prior-day Pool Bye over response order (never first-come-first-served), rotating overflow Byes fairly across the Season", async () => {
    // Part A: Prior-day Bye beats non-Bye when tied at 0 matches played, regardless of response time.
    harness = createTestHarness({ now: "2026-05-01T14:00:00.000Z" });
    const setupA = await setupPoolDoublesLeague(harness, 9, 1);
    const anonA = harness.createVisitor();
    const day1A = setupA.season.leagueDays[0];
    const day2A = setupA.season.leagueDays[1];

    // On Day 1 (1 court = 4 spots): Player 05 responds Yes FIRST, Players 01..04 respond later.
    await anonA.submitPlayerAvailability(must(setupA.players[4].magicToken), day1A.id, "yes");
    for (let i = 0; i < 4; i += 1) {
      harness.clock.advanceBy(60_000);
      await anonA.submitPlayerAvailability(must(setupA.players[i].magicToken), day1A.id, "yes");
    }
    // Players 06..09 say No on Day 1.
    for (let i = 5; i < 9; i += 1) {
      await anonA.submitPlayerAvailability(must(setupA.players[i].magicToken), day1A.id, "no");
    }

    const d1Draft = await harness.autoSuggestDraftLineup(
      setupA.league.id,
      setupA.season.season.id,
      day1A.id,
    );
    // Not first-come-first-served: Player 05 gets overflow Bye despite responding first.
    expect(d1Draft.poolByes.map((b) => b.playerId)).toEqual([setupA.players[4].id]);
    await harness.publishLeagueDayLineup(setupA.league.id, setupA.season.season.id, day1A.id);

    // On Day 2 (4 spots): Players 06..09 (0 matches, no prior Bye) respond Yes FIRST,
    // and Player 05 (0 matches, HAD prior Bye) responds LAST.
    for (let i = 5; i < 9; i += 1) {
      harness.clock.advanceBy(60_000);
      await anonA.submitPlayerAvailability(must(setupA.players[i].magicToken), day2A.id, "yes");
    }
    harness.clock.advanceBy(60_000);
    await anonA.submitPlayerAvailability(must(setupA.players[4].magicToken), day2A.id, "yes");

    const d2Draft = await harness.autoSuggestDraftLineup(
      setupA.league.id,
      setupA.season.season.id,
      day2A.id,
    );
    const d2Scheduled = d2Draft.poolMatches.flatMap((m) =>
      [...m.sideASlots, ...m.sideBSlots].flatMap((s) => (s.player?.id ? [s.player.id] : [])),
    );
    // Player 05 MUST play on Day 2 due to prior Bye priority (despite responding last).
    expect(d2Scheduled).toContain(setupA.players[4].id);
    expect(d2Draft.poolByes).toHaveLength(1);
    expect(d2Draft.poolByes[0].playerId).not.toBe(setupA.players[4].id);

    harness.close();

    // Part B: Across 5 weeks with 10 Yes players and 2 courts (8 spots/week),
    // every player plays exactly 4 matches and receives exactly 1 Bye.
    harness = createTestHarness({ now: "2026-05-01T14:00:00.000Z" });
    const setupB = await setupPoolDoublesLeague(harness, 10, 2);
    const anonB = harness.createVisitor();

    const matchesByPlayer = new Map<string, number>(setupB.players.map((p) => [p.id, 0]));
    const byesByPlayer = new Map<string, number>(setupB.players.map((p) => [p.id, 0]));

    for (let week = 0; week < 5; week += 1) {
      const day = setupB.season.leagueDays[week];
      // Reverse response order each week to verify response timestamp never affects fairness.
      const order = week % 2 === 0 ? [...setupB.players] : [...setupB.players].reverse();
      for (const p of order) {
        harness.clock.advanceBy(30_000);
        await anonB.submitPlayerAvailability(must(p.magicToken), day.id, "yes");
      }

      const draft = await harness.autoSuggestDraftLineup(
        setupB.league.id,
        setupB.season.season.id,
        day.id,
      );
      expect(draft.poolByes).toHaveLength(2);
      const scheduled = draft.poolMatches.flatMap((m) =>
        [...m.sideASlots, ...m.sideBSlots].flatMap((s) => (s.player?.id ? [s.player.id] : [])),
      );
      expect(scheduled).toHaveLength(8);

      for (const pid of scheduled) {
        matchesByPlayer.set(pid, (matchesByPlayer.get(pid) ?? 0) + 1);
      }
      for (const b of draft.poolByes) {
        byesByPlayer.set(b.playerId, (byesByPlayer.get(b.playerId) ?? 0) + 1);
      }

      await harness.publishLeagueDayLineup(setupB.league.id, setupB.season.season.id, day.id);
    }

    for (const p of setupB.players) {
      expect(matchesByPlayer.get(p.id)).toBe(4);
      expect(byesByPlayer.get(p.id)).toBe(1);
    }
  });

  it("minimizes repeat partners (doubles) and repeat opponents across multiple League Days in both doubles and singles Pool Leagues", async () => {
    // Part A: 8 players on 2 doubles courts across 2 League Days -> 0 repeat partners & 0 repeat opponents on Day 2.
    harness = createTestHarness({ now: "2026-05-01T14:00:00.000Z" });
    const setup8 = await setupPoolDoublesLeague(harness, 8, 2);
    const anon8 = harness.createVisitor();

    const seenPartners = new Set<string>();
    const seenOpponents = new Set<string>();

    for (let dayIdx = 0; dayIdx < 2; dayIdx += 1) {
      const day = setup8.season.leagueDays[dayIdx];
      for (const p of setup8.players) {
        await anon8.submitPlayerAvailability(must(p.magicToken), day.id, "yes");
      }
      const draft = await harness.autoSuggestDraftLineup(
        setup8.league.id,
        setup8.season.season.id,
        day.id,
      );
      for (const m of draft.poolMatches) {
        const aIds = m.sideASlots.map((s) => must(s.player?.id));
        const bIds = m.sideBSlots.map((s) => must(s.player?.id));
        const pA = pairKey(aIds[0], aIds[1]);
        const pB = pairKey(bIds[0], bIds[1]);
        if (dayIdx === 1) {
          expect(seenPartners.has(pA)).toBe(false);
          expect(seenPartners.has(pB)).toBe(false);
        }
        seenPartners.add(pA);
        seenPartners.add(pB);

        for (const a of aIds) {
          for (const b of bIds) {
            const opp = pairKey(a, b);
            if (dayIdx === 1) {
              expect(seenOpponents.has(opp)).toBe(false);
            }
            seenOpponents.add(opp);
          }
        }
      }
      await harness.publishLeagueDayLineup(setup8.league.id, setup8.season.season.id, day.id);
    }

    harness.close();

    // Part B: 4 players on 1 doubles court across 3 League Days -> every player partners with each of the 3 others once.
    harness = createTestHarness({ now: "2026-05-01T14:00:00.000Z" });
    const setup4 = await setupPoolDoublesLeague(harness, 4, 1);
    const anon4 = harness.createVisitor();
    const partnersAcross3Days = new Set<string>();

    for (let dayIdx = 0; dayIdx < 3; dayIdx += 1) {
      const day = setup4.season.leagueDays[dayIdx];
      for (const p of setup4.players) {
        await anon4.submitPlayerAvailability(must(p.magicToken), day.id, "yes");
      }
      const draft = await harness.autoSuggestDraftLineup(
        setup4.league.id,
        setup4.season.season.id,
        day.id,
      );
      const m = draft.poolMatches[0];
      const aIds = m.sideASlots.map((s) => must(s.player?.id));
      const bIds = m.sideBSlots.map((s) => must(s.player?.id));
      const pA = pairKey(aIds[0], aIds[1]);
      const pB = pairKey(bIds[0], bIds[1]);
      expect(partnersAcross3Days.has(pA)).toBe(false);
      expect(partnersAcross3Days.has(pB)).toBe(false);
      partnersAcross3Days.add(pA);
      partnersAcross3Days.add(pB);
      await harness.publishLeagueDayLineup(setup4.league.id, setup4.season.season.id, day.id);
    }
    expect(partnersAcross3Days.size).toBe(6);

    harness.close();

    // Part C: Singles Pool League (4 players, 2 courts across 3 days) -> 0 repeat opponents.
    harness = createTestHarness({ now: "2026-05-01T14:00:00.000Z" });
    await harness.signUp({
      name: "Claire Vance",
      email: "claire@clubtennis.org",
      password: "topspin-lob-99",
    });
    const singlesLeague = await harness.createLeague({
      name: "Friday Pool Singles",
      discipline: "singles",
      format: "pool",
      timezone: "America/New_York",
      defaultVenue: "Oakridge Tennis Center",
      defaultCourtSlots: [
        { court: "Court 1", startTime: "18:00" },
        { court: "Court 2", startTime: "18:00" },
      ],
      teamLinesPerMatch: null,
      teamStandingsMode: null,
      defaultAskDaysBefore: 5,
      defaultReminderDaysBefore: 2,
    });
    const singlesSeason = await harness.createSeason(singlesLeague.id, {
      name: "Spring 2026",
      startDate: "2026-05-08",
      endDate: "2026-05-29",
      scheduleGenerator: { weekdays: [5], intervalWeeks: 1 },
    });
    const singlesPlayers = [];
    for (let i = 1; i <= 4; i += 1) {
      singlesPlayers.push(
        await harness.createPlayer(singlesLeague.id, {
          name: `Singles ${i}`,
          email: `singles${i}@example.com`,
          preferredChannel: "email",
        }),
      );
    }
    await harness.enrollPoolPlayers(
      singlesLeague.id,
      singlesSeason.season.id,
      singlesPlayers.map((p) => p.id),
    );
    const anonSingles = harness.createVisitor();
    const singlesOpponents = new Set<string>();

    for (let dayIdx = 0; dayIdx < 3; dayIdx += 1) {
      const day = singlesSeason.leagueDays[dayIdx];
      for (const p of singlesPlayers) {
        await anonSingles.submitPlayerAvailability(must(p.magicToken), day.id, "yes");
      }
      const draft = await harness.autoSuggestDraftLineup(
        singlesLeague.id,
        singlesSeason.season.id,
        day.id,
      );
      expect(draft.poolMatches).toHaveLength(2);
      for (const m of draft.poolMatches) {
        const a = must(m.sideASlots[0].player?.id);
        const b = must(m.sideBSlots[0].player?.id);
        const key = pairKey(a, b);
        expect(singlesOpponents.has(key)).toBe(false);
        singlesOpponents.add(key);
      }
      await harness.publishLeagueDayLineup(singlesLeague.id, singlesSeason.season.id, day.id);
    }
    expect(singlesOpponents.size).toBe(6);

    harness.close();

    // Part D: 12 players on 3 doubles courts across 2 League Days -> 0 repeat partners on Day 2.
    harness = createTestHarness({ now: "2026-05-01T14:00:00.000Z" });
    const setup12 = await setupPoolDoublesLeague(harness, 12, 3);
    const anon12 = harness.createVisitor();
    const partners12 = new Set<string>();

    for (let dayIdx = 0; dayIdx < 2; dayIdx += 1) {
      const day = setup12.season.leagueDays[dayIdx];
      for (const p of setup12.players) {
        await anon12.submitPlayerAvailability(must(p.magicToken), day.id, "yes");
      }
      const draft = await harness.autoSuggestDraftLineup(
        setup12.league.id,
        setup12.season.season.id,
        day.id,
      );
      expect(draft.poolMatches).toHaveLength(3);
      for (const m of draft.poolMatches) {
        const aIds = m.sideASlots.map((s) => must(s.player?.id));
        const bIds = m.sideBSlots.map((s) => must(s.player?.id));
        const pA = pairKey(aIds[0], aIds[1]);
        const pB = pairKey(bIds[0], bIds[1]);
        if (dayIdx === 1) {
          expect(partners12.has(pA)).toBe(false);
          expect(partners12.has(pB)).toBe(false);
        }
        partners12.add(pA);
        partners12.add(pB);
      }
      await harness.publishLeagueDayLineup(setup12.league.id, setup12.season.season.id, day.id);
    }
  });

  it("fills Team Lines from available Yes roster Players, orders Lines by static skill labels, balances play counts across the Season, and lets Organizers tweak drafts before Publish", async () => {
    harness = createTestHarness({ now: "2026-05-01T14:00:00.000Z" });
    await harness.signUp({
      name: "Claire Vance",
      email: "claire@clubtennis.org",
      password: "topspin-lob-99",
    });

    const league = await harness.createLeague({
      name: "Wednesday Team Doubles",
      discipline: "doubles",
      format: "team",
      timezone: "America/New_York",
      defaultVenue: "Oakridge Tennis Center",
      defaultCourtSlots: [
        { court: "Court 1", startTime: "18:30" },
        { court: "Court 2", startTime: "19:45" },
      ],
      teamLinesPerMatch: 2,
      teamStandingsMode: "team_match_wins",
      defaultAskDaysBefore: 5,
      defaultReminderDaysBefore: 2,
    });

    const season = await harness.createSeason(league.id, {
      name: "Spring 2026",
      startDate: "2026-05-06",
      endDate: "2026-05-27",
      scheduleGenerator: { weekdays: [3], intervalWeeks: 1 },
    });

    const teamA = await harness.createTeam(league.id, season.season.id, "Alpha");
    const teamB = await harness.createTeam(league.id, season.season.id, "Beta");

    // Create players in intentionally unsorted order (lowest skill first) to prove skill ordering.
    const alphaLow1 = await harness.createPlayer(league.id, {
      name: "Zara Alpha",
      email: "zara@example.com",
      preferredChannel: "email",
      skillLabel: "3.0",
    });
    const alphaMid1 = await harness.createPlayer(league.id, {
      name: "Mia Alpha",
      email: "mia@example.com",
      preferredChannel: "email",
      skillLabel: "3.5",
    });
    const alphaMid2 = await harness.createPlayer(league.id, {
      name: "Nina Alpha",
      email: "nina@example.com",
      preferredChannel: "email",
      skillLabel: "3.5",
    });
    const alphaTop1 = await harness.createPlayer(league.id, {
      name: "Alice Alpha",
      email: "alice@example.com",
      preferredChannel: "email",
      skillLabel: "4.5",
    });
    const alphaTop2 = await harness.createPlayer(league.id, {
      name: "Amy Alpha",
      email: "amy@example.com",
      preferredChannel: "email",
      skillLabel: "4.0",
    });
    const alphaMaybe = await harness.createPlayer(league.id, {
      name: "Maya Alpha",
      email: "maya@example.com",
      preferredChannel: "email",
      skillLabel: "5.0",
    });

    for (const p of [alphaLow1, alphaMid1, alphaMid2, alphaTop1, alphaTop2, alphaMaybe]) {
      await harness.assignPlayerToTeam(league.id, season.season.id, teamA.id, p.id);
    }

    // Team B has only 3 Yes players + 1 No player for 4 spots -> Line 2 gets 1 player + 1 open slot.
    const betaPlayers = [];
    for (const spec of [
      { name: "Bob Beta", email: "bob@example.com", skillLabel: "4.0" },
      { name: "Ben Beta", email: "ben@example.com", skillLabel: "4.0" },
      { name: "Bea Beta", email: "bea@example.com", skillLabel: "3.5" },
      { name: "Brie Beta", email: "brie@example.com", skillLabel: "4.5" },
    ]) {
      const p = await harness.createPlayer(league.id, { ...spec, preferredChannel: "email" });
      await harness.assignPlayerToTeam(league.id, season.season.id, teamB.id, p.id);
      betaPlayers.push(p);
    }

    const day1 = season.leagueDays[0];
    const day2 = season.leagueDays[1];
    const tm1 = await harness.createTeamMatch(league.id, season.season.id, {
      leagueDayId: day1.id,
      teamAId: teamA.id,
      teamBId: teamB.id,
    });
    const tm2 = await harness.createTeamMatch(league.id, season.season.id, {
      leagueDayId: day2.id,
      teamAId: teamA.id,
      teamBId: teamB.id,
    });

    const anon = harness.createVisitor();
    // Day 1 availability: 5 Alpha Yes + alphaMaybe=maybe; 3 Beta Yes + Brie=no.
    for (const p of [alphaLow1, alphaMid1, alphaMid2, alphaTop1, alphaTop2]) {
      await anon.submitPlayerAvailability(must(p.magicToken), day1.id, "yes");
    }
    await anon.submitPlayerAvailability(must(alphaMaybe.magicToken), day1.id, "maybe");
    for (const p of betaPlayers.slice(0, 3)) {
      await anon.submitPlayerAvailability(must(p.magicToken), day1.id, "yes");
    }
    await anon.submitPlayerAvailability(must(betaPlayers[3].magicToken), day1.id, "no");

    const day1MatchId = tm1.teamMatches[0].id;
    // Pre-assign a court slot on Line 1 to ensure Auto-suggest preserves Line court/time.
    await harness.saveDraftLineup(league.id, season.season.id, day1.id, {
      teamLines: [
        {
          teamMatchId: day1MatchId,
          lineNumber: 1,
          court: "Court 1",
          startTime: "18:30",
          sideAPlayerIds: [null, null],
          sideBPlayerIds: [null, null],
        },
        {
          teamMatchId: day1MatchId,
          lineNumber: 2,
          court: null,
          startTime: null,
          sideAPlayerIds: [null, null],
          sideBPlayerIds: [null, null],
        },
      ],
    });

    const day1Draft = await harness.autoSuggestDraftLineup(league.id, season.season.id, day1.id);
    expect(day1Draft.leagueDay.lineupStatus).toBe("draft");
    expect(harness.notifications.messages).toHaveLength(0);

    const lines1 = day1Draft.teamMatches[0].lines;
    // Line 1 preserves court/time and puts strongest Alpha Yes players (4.5, 4.0) on Line 1,
    // excluding alphaMaybe (even though 5.0!).
    expect(lines1[0].court).toBe("Court 1");
    expect(lines1[0].startTime).toBe("18:30");
    expect(lines1[0].sideASlots.map((s) => s.player?.id)).toEqual([alphaTop1.id, alphaTop2.id]);
    // Line 2 gets the two 3.5 Alpha players (Mia, Nina), while Zara (3.0) sits out on Day 1.
    expect(lines1[1].sideASlots.map((s) => s.player?.id)).toEqual([alphaMid1.id, alphaMid2.id]);

    // Team B: Line 1 gets Bob & Ben (4.0), Line 2 gets Bea (3.5) + open slot (Brie=no excluded).
    expect(lines1[0].sideBSlots.map((s) => s.player?.id)).toEqual([
      betaPlayers[1].id,
      betaPlayers[0].id,
    ]);
    expect(lines1[1].sideBSlots.map((s) => s.player?.id ?? null)).toEqual([
      betaPlayers[2].id,
      null,
    ]);

    // Organizer can freely tweak the Auto-suggest draft (e.g., manually place alphaMaybe on Line 2) before publishing.
    const tweaked = await harness.saveDraftLineup(league.id, season.season.id, day1.id, {
      teamLines: [
        {
          teamMatchId: day1MatchId,
          lineNumber: 1,
          court: "Court 1",
          startTime: "18:30",
          sideAPlayerIds: [alphaTop1.id, alphaTop2.id],
          sideBPlayerIds: [betaPlayers[0].id, betaPlayers[1].id],
        },
        {
          teamMatchId: day1MatchId,
          lineNumber: 2,
          court: "Court 2",
          startTime: "19:45",
          sideAPlayerIds: [alphaMid1.id, alphaMaybe.id],
          sideBPlayerIds: [betaPlayers[2].id, null],
        },
      ],
    });
    expect(tweaked.teamMatches[0].lines[1].sideASlots[1].player?.id).toBe(alphaMaybe.id);

    await harness.publishLeagueDayLineup(league.id, season.season.id, day1.id);

    // Day 2: All 5 regular Alpha Yes players say Yes (alphaMid2 and alphaLow1 sat out Day 1 -> 0 matches vs others' 1 match).
    for (const p of [alphaLow1, alphaMid1, alphaMid2, alphaTop1, alphaTop2]) {
      await anon.submitPlayerAvailability(must(p.magicToken), day2.id, "yes");
    }
    for (const p of betaPlayers) {
      await anon.submitPlayerAvailability(must(p.magicToken), day2.id, "yes");
    }

    const day2Draft = await harness.autoSuggestDraftLineup(league.id, season.season.id, day2.id);
    const lines2 = day2Draft.teamMatches[0].lines;
    const day2AlphaIds = lines2.flatMap((l) => l.sideASlots.map((s) => s.player?.id));

    // Zara (alphaLow1) and Nina (alphaMid2) had 0 matches on Day 1, so both MUST be selected on Day 2!
    expect(day2AlphaIds).toContain(alphaLow1.id);
    expect(day2AlphaIds).toContain(alphaMid2.id);
    // And Zara (3.0) is placed on Line 2 (ordered by skill labels descending: top on Line 1, 3.0 on Line 2).
    expect(lines2[1].sideASlots.map((s) => s.player?.id)).toContain(alphaLow1.id);

    // Team B on Day 2: Brie (0 matches, 4.5) must be selected and placed on Line 1!
    const day2BetaIds = lines2.flatMap((l) => l.sideBSlots.map((s) => s.player?.id));
    expect(day2BetaIds).toContain(betaPlayers[3].id);
    expect(lines2[0].sideBSlots.map((s) => s.player?.id)).toContain(betaPlayers[3].id);
    expect(tm2.teamMatches.length).toBeGreaterThanOrEqual(1);
  });
});

type GenderCategory = "open" | "mens" | "womens" | "mixed";
type PlayerGender = "man" | "woman" | "not_set";

type GenderPoolSetup = {
  league: Awaited<ReturnType<TestHarness["createLeague"]>>;
  season: Awaited<ReturnType<TestHarness["createSeason"]>>;
  players: Array<{ id: string; name: string; gender: PlayerGender; magicToken: string | null }>;
  genderById: Map<string, PlayerGender>;
};

async function setupGenderPoolLeague(
  harness: TestHarness,
  leagueName: string,
  category: GenderCategory,
  roster: { men: number; women: number; notSet: number },
  courtCount: number,
): Promise<GenderPoolSetup> {
  const courtSlots = Array.from({ length: courtCount }, (_, idx) => ({
    court: `Court ${idx + 1}`,
    startTime: "18:30",
  }));

  const league = await harness.createLeague({
    name: leagueName,
    discipline: "doubles",
    format: "pool",
    genderCategory: category,
    timezone: "America/New_York",
    defaultVenue: "Oakridge Tennis Center",
    defaultCourtSlots: courtSlots,
    teamLinesPerMatch: null,
    teamStandingsMode: null,
    defaultAskDaysBefore: 5,
    defaultReminderDaysBefore: 2,
  });

  const season = await harness.createSeason(league.id, {
    name: "Spring 2026",
    startDate: "2026-05-07",
    endDate: "2026-06-11",
    scheduleGenerator: { weekdays: [4], intervalWeeks: 1 },
  });

  const players: Array<{
    id: string;
    name: string;
    gender: PlayerGender;
    magicToken: string | null;
  }> = [];
  const specs: Array<{ prefix: string; gender: PlayerGender; count: number }> = [
    { prefix: "Man", gender: "man", count: roster.men },
    { prefix: "Woman", gender: "woman", count: roster.women },
    { prefix: "Unset", gender: "not_set", count: roster.notSet },
  ];
  for (const spec of specs) {
    for (let i = 1; i <= spec.count; i += 1) {
      const p = await harness.createPlayer(league.id, {
        name: `${spec.prefix} ${String(i).padStart(2, "0")}`,
        email: `${spec.prefix.toLowerCase()}${i}-${league.id}@example.com`,
        preferredChannel: "email",
        gender: spec.gender,
      });
      players.push({ id: p.id, name: p.name, gender: spec.gender, magicToken: p.magicToken });
    }
  }

  await harness.enrollPoolPlayers(
    league.id,
    season.season.id,
    players.map((p) => p.id),
  );

  return {
    league,
    season,
    players,
    genderById: new Map(players.map((p) => [p.id, p.gender])),
  };
}

function filledMatchSides(
  draft: Awaited<ReturnType<TestHarness["autoSuggestDraftLineup"]>>,
): Array<Array<string | null>> {
  return draft.poolMatches
    .map((m) => [
      ...m.sideASlots.map((s) => s.player?.id ?? null),
      ...m.sideBSlots.map((s) => s.player?.id ?? null),
    ])
    .filter((ids) => ids.every((id) => id !== null));
}

function sideGenders(
  side: Array<{ player: { id: string } | null }>,
  genderById: Map<string, PlayerGender>,
): Array<PlayerGender> {
  return side.map((s) => must(genderById.get(must(s.player?.id))));
}

async function signUpOrganizer(h: TestHarness) {
  await h.signUp({
    name: "Claire Vance",
    email: "claire@clubtennis.org",
    password: "topspin-lob-99",
  });
}

describe("auto-suggest Mixed gender rules", () => {
  let harness: TestHarness | undefined;

  afterEach(() => {
    harness?.close();
    harness = undefined;
  });

  it("drafts one Man and one Woman per side in a balanced Mixed pool", async () => {
    harness = createTestHarness({ now: "2026-05-01T14:00:00.000Z" });
    await signUpOrganizer(harness);
    const setup = await setupGenderPoolLeague(
      harness,
      "Mixed Balanced",
      "mixed",
      { men: 4, women: 4, notSet: 0 },
      2,
    );
    const day = setup.season.leagueDays[0];
    const anon = harness.createVisitor();
    for (const p of setup.players) {
      await anon.submitPlayerAvailability(must(p.magicToken), day.id, "yes");
    }

    const draft = await harness.autoSuggestDraftLineup(
      setup.league.id,
      setup.season.season.id,
      day.id,
    );

    expect(filledMatchSides(draft)).toHaveLength(2);
    for (const m of draft.poolMatches) {
      expect(sideGenders(m.sideASlots, setup.genderById).sort()).toEqual(["man", "woman"]);
      expect(sideGenders(m.sideBSlots, setup.genderById).sort()).toEqual(["man", "woman"]);
    }
    expect(draft.poolByes).toHaveLength(0);
  });

  it("fills a spare court with men's doubles from the larger surplus, and gives the rest Byes, when short of Women", async () => {
    harness = createTestHarness({ now: "2026-05-01T14:00:00.000Z" });
    await signUpOrganizer(harness);
    const setup = await setupGenderPoolLeague(
      harness,
      "Mixed Short Women",
      "mixed",
      { men: 9, women: 5, notSet: 0 },
      4,
    );
    const day = setup.season.leagueDays[0];
    const anon = harness.createVisitor();
    for (const p of setup.players) {
      await anon.submitPlayerAvailability(must(p.magicToken), day.id, "yes");
    }

    const draft = await harness.autoSuggestDraftLineup(
      setup.league.id,
      setup.season.season.id,
      day.id,
    );

    // 9 Men and 5 Women on 4 courts: 2 mixed matches, 1 men's doubles, 1 empty court.
    expect(filledMatchSides(draft)).toHaveLength(3);
    const fullyMixed = draft.poolMatches
      .filter((m) => [...m.sideASlots, ...m.sideBSlots].every((s) => s.player))
      .filter(
        (m) =>
          sideGenders(m.sideASlots, setup.genderById).sort().join() === "man,woman" &&
          sideGenders(m.sideBSlots, setup.genderById).sort().join() === "man,woman",
      );
    expect(fullyMixed).toHaveLength(2);

    const sameGender = filledMatchSides(draft).filter((ids) => {
      const genders = ids.map((id) => must(setup.genderById.get(must(id))));
      return genders.every((g) => g === genders[0]);
    });
    expect(sameGender).toHaveLength(1);
    for (const id of sameGender[0]) {
      expect(setup.genderById.get(must(id))).toBe("man");
    }

    expect(draft.poolByes).toHaveLength(2);
    const byeGenders = draft.poolByes.map((b) => must(setup.genderById.get(b.playerId))).sort();
    expect(byeGenders).toEqual(["man", "woman"]);
  });

  it("leaves Players whose gender is Not set out of Mixed matches and Byes", async () => {
    harness = createTestHarness({ now: "2026-05-01T14:00:00.000Z" });
    await signUpOrganizer(harness);
    const setup = await setupGenderPoolLeague(
      harness,
      "Mixed With Unset",
      "mixed",
      { men: 4, women: 4, notSet: 1 },
      2,
    );
    const day = setup.season.leagueDays[0];
    const anon = harness.createVisitor();
    for (const p of setup.players) {
      await anon.submitPlayerAvailability(must(p.magicToken), day.id, "yes");
    }

    const draft = await harness.autoSuggestDraftLineup(
      setup.league.id,
      setup.season.season.id,
      day.id,
    );

    const unsetIds = setup.players.filter((p) => p.gender === "not_set").map((p) => p.id);
    expect(unsetIds).toHaveLength(1);
    const placedIds = draft.poolMatches.flatMap((m) =>
      [...m.sideASlots, ...m.sideBSlots].flatMap((s) => (s.player?.id ? [s.player.id] : [])),
    );
    for (const id of unsetIds) {
      expect(placedIds).not.toContain(id);
      expect(draft.poolByes.map((b) => b.playerId)).not.toContain(id);
    }
    expect(placedIds).toHaveLength(8);
    expect(draft.poolByes).toHaveLength(0);
  });

  it("leaves an open spot on a Mixed Team Line when a Team is short on Women", async () => {
    harness = createTestHarness({ now: "2026-05-01T14:00:00.000Z" });
    await signUpOrganizer(harness);

    const league = await harness.createLeague({
      name: "Mixed Team",
      discipline: "doubles",
      format: "team",
      genderCategory: "mixed",
      timezone: "America/New_York",
      defaultVenue: "Oakridge Tennis Center",
      defaultCourtSlots: [
        { court: "Court 1", startTime: "18:30" },
        { court: "Court 2", startTime: "19:45" },
      ],
      teamLinesPerMatch: 2,
      teamStandingsMode: "team_match_wins",
      defaultAskDaysBefore: 5,
      defaultReminderDaysBefore: 2,
    });
    const season = await harness.createSeason(league.id, {
      name: "Spring 2026",
      startDate: "2026-05-06",
      endDate: "2026-05-27",
      scheduleGenerator: { weekdays: [3], intervalWeeks: 1 },
    });
    const teamA = await harness.createTeam(league.id, season.season.id, "Alpha");
    const teamB = await harness.createTeam(league.id, season.season.id, "Beta");

    const create = async (
      teamId: string,
      name: string,
      gender: PlayerGender,
      skillLabel: string,
    ) => {
      const p = await harness!.createPlayer(league.id, {
        name,
        email: `${name.toLowerCase().replaceAll(" ", "-")}@example.com`,
        preferredChannel: "email",
        skillLabel,
        gender,
      });
      await harness!.assignPlayerToTeam(league.id, season.season.id, teamId, p.id);
      return p;
    };

    const aManTop = await create(teamA.id, "Adam Alpha", "man", "4.5");
    const aManLow = await create(teamA.id, "Ari Alpha", "man", "3.5");
    const aWoman = await create(teamA.id, "Ava Alpha", "woman", "4.0");
    const aUnset = await create(teamA.id, "Ash Alpha", "not_set", "5.0");
    const bManTop = await create(teamB.id, "Bob Beta", "man", "4.0");
    const bManLow = await create(teamB.id, "Ben Beta", "man", "3.0");
    const bWomanTop = await create(teamB.id, "Bea Beta", "woman", "4.5");
    const bWomanLow = await create(teamB.id, "Brie Beta", "woman", "3.5");

    const day = season.leagueDays[0];
    await harness.createTeamMatch(league.id, season.season.id, {
      leagueDayId: day.id,
      teamAId: teamA.id,
      teamBId: teamB.id,
    });
    const anon = harness.createVisitor();
    for (const p of [aManTop, aManLow, aWoman, aUnset, bManTop, bManLow, bWomanTop, bWomanLow]) {
      await anon.submitPlayerAvailability(must(p.magicToken), day.id, "yes");
    }

    const draft = await harness.autoSuggestDraftLineup(league.id, season.season.id, day.id);
    const lines = must(draft.teamMatches[0]).lines;
    expect(lines).toHaveLength(2);

    // Skill-ordered, paired index-wise; Alpha is short one Woman, so Line 2 keeps an open spot.
    expect(lines[0].sideASlots.map((s) => s.player?.id ?? null)).toEqual([aManTop.id, aWoman.id]);
    expect(lines[1].sideASlots.map((s) => s.player?.id ?? null)).toEqual([aManLow.id, null]);
    expect(lines[0].sideBSlots.map((s) => s.player?.id ?? null)).toEqual([
      bManTop.id,
      bWomanTop.id,
    ]);
    expect(lines[1].sideBSlots.map((s) => s.player?.id ?? null)).toEqual([
      bManLow.id,
      bWomanLow.id,
    ]);

    const placedIds = lines.flatMap((l) =>
      [...l.sideASlots, ...l.sideBSlots].flatMap((s) => (s.player?.id ? [s.player.id] : [])),
    );
    expect(placedIds).not.toContain(aUnset.id);
  });

  it("leaves Open and Women's Leagues unchanged, placing every Yes Player regardless of gender", async () => {
    harness = createTestHarness({ now: "2026-05-01T14:00:00.000Z" });
    await signUpOrganizer(harness);

    const run = async (category: GenderCategory) => {
      const setup = await setupGenderPoolLeague(
        harness!,
        `Labels Only ${category}`,
        category,
        { men: 2, women: 2, notSet: 0 },
        1,
      );
      const day = setup.season.leagueDays[0];
      const anon = harness!.createVisitor();
      for (const p of setup.players) {
        await anon.submitPlayerAvailability(must(p.magicToken), day.id, "yes");
      }
      const draft = await harness!.autoSuggestDraftLineup(
        setup.league.id,
        setup.season.season.id,
        day.id,
      );
      const layout = draft.poolMatches.map((m) => [
        sideGenders(m.sideASlots, setup.genderById),
        sideGenders(m.sideBSlots, setup.genderById),
      ]);
      return { draft, layout };
    };

    const open = await run("open");
    const womens = await run("womens");

    for (const { draft } of [open, womens]) {
      expect(draft.poolByes).toHaveLength(0);
      expect(filledMatchSides(draft)).toHaveLength(1);
    }
    // Gender is never a constraint outside Mixed: a side of two Men is left alone.
    expect(open.layout[0][0]).toEqual(["man", "man"]);
    expect(womens.layout).toEqual(open.layout);
  });
});
