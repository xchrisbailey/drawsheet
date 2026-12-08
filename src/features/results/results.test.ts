import { afterEach, describe, expect, it } from "vite-plus/test";
import { toAppError } from "#/server/errors.ts";
import type { TestHarness } from "#/server/test-harness.ts";
import { createTestHarness } from "#/server/test-harness.ts";

function must<T>(value: T | null | undefined, label = "value"): T {
  if (value === null || value === undefined) {
    throw new Error(`Expected ${label} to be defined`);
  }
  return value;
}

async function setupTeamSeason(
  harness: TestHarness,
  teamStandingsMode: "team_match_wins" | "total_line_wins" = "team_match_wins",
  teamLinesPerMatch = 2,
) {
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
    teamLinesPerMatch,
    teamStandingsMode,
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
  const teamC = await harness.createTeam(league.id, season.season.id, "Gamma");

  const makeTeamPlayers = async (teamId: string, prefix: string) => {
    const list = [];
    for (let i = 1; i <= 4; i += 1) {
      const p = await harness.createPlayer(league.id, {
        name: `${prefix} Player ${i}`,
        email: `${prefix.toLowerCase()}${i}@example.com`,
        skillLabel: "4.0",
        preferredChannel: "email",
      });
      await harness.assignPlayerToTeam(league.id, season.season.id, teamId, p.id);
      list.push(p);
    }
    return list;
  };

  const playersA = await makeTeamPlayers(teamA.id, "Alpha");
  const playersB = await makeTeamPlayers(teamB.id, "Beta");
  const playersC = await makeTeamPlayers(teamC.id, "Gamma");

  return {
    league,
    season: season.season,
    leagueDays: season.leagueDays,
    teamA,
    teamB,
    teamC,
    playersA,
    playersB,
    playersC,
  };
}

describe("match score entry and season standings application seam", () => {
  const harnesses: Array<TestHarness> = [];

  function makeHarness(now = "2026-05-06T12:00:00.000Z"): TestHarness {
    const h = createTestHarness({ now });
    harnesses.push(h);
    return h;
  }

  afterEach(() => {
    while (harnesses.length > 0) {
      harnesses.pop()?.close();
    }
  });

  it("records scores from assigned Player and Organizer, logs audit trail, and ranks Team standings by Team Match wins then Line wins, set diff, and game diff", async () => {
    const harness = makeHarness("2026-05-06T22:00:00.000Z");
    const { league, season, leagueDays, teamA, teamB, teamC, playersA, playersB, playersC } =
      await setupTeamSeason(harness, "team_match_wins", 2);

    const day1 = must(leagueDays[0], "day1");
    const day2 = must(leagueDays[1], "day2");
    const day3 = must(leagueDays[2], "day3");

    // Day 1: Alpha vs Beta. Day 2: Alpha vs Gamma. Day 3: Beta vs Gamma.
    const day1Schedule = await harness.createTeamMatch(league.id, season.id, {
      leagueDayId: day1.id,
      teamAId: teamA.id,
      teamBId: teamB.id,
    });
    const tmDay1 = must(
      day1Schedule.teamMatches.find((m) => m.leagueDayId === day1.id),
      "day1 teamMatch",
    );

    const day2Schedule = await harness.createTeamMatch(league.id, season.id, {
      leagueDayId: day2.id,
      teamAId: teamA.id,
      teamBId: teamC.id,
    });
    const tmDay2 = must(
      day2Schedule.teamMatches.find((m) => m.leagueDayId === day2.id),
      "day2 teamMatch",
    );

    const day3Schedule = await harness.createTeamMatch(league.id, season.id, {
      leagueDayId: day3.id,
      teamAId: teamB.id,
      teamBId: teamC.id,
    });
    const tmDay3 = must(
      day3Schedule.teamMatches.find((m) => m.leagueDayId === day3.id),
      "day3 teamMatch",
    );

    // Build and publish Day 1, Day 2, Day 3 lineups.
    await harness.saveDraftLineup(league.id, season.id, day1.id, {
      teamLines: [
        {
          teamMatchId: tmDay1.id,
          lineNumber: 1,
          court: "Court 1",
          startTime: "18:30",
          sideAPlayerIds: [must(playersA[0]).id, must(playersA[1]).id],
          sideBPlayerIds: [must(playersB[0]).id, must(playersB[1]).id],
        },
        {
          teamMatchId: tmDay1.id,
          lineNumber: 2,
          court: "Court 2",
          startTime: "19:45",
          sideAPlayerIds: [must(playersA[2]).id, must(playersA[3]).id],
          sideBPlayerIds: [must(playersB[2]).id, must(playersB[3]).id],
        },
      ],
    });
    await harness.publishLeagueDayLineup(league.id, season.id, day1.id);

    await harness.saveDraftLineup(league.id, season.id, day2.id, {
      teamLines: [
        {
          teamMatchId: tmDay2.id,
          lineNumber: 1,
          court: "Court 1",
          startTime: "18:30",
          sideAPlayerIds: [must(playersA[0]).id, must(playersA[1]).id],
          sideBPlayerIds: [must(playersC[0]).id, must(playersC[1]).id],
        },
        {
          teamMatchId: tmDay2.id,
          lineNumber: 2,
          court: "Court 2",
          startTime: "19:45",
          sideAPlayerIds: [must(playersA[2]).id, must(playersA[3]).id],
          sideBPlayerIds: [must(playersC[2]).id, must(playersC[3]).id],
        },
      ],
    });
    await harness.publishLeagueDayLineup(league.id, season.id, day2.id);

    await harness.saveDraftLineup(league.id, season.id, day3.id, {
      teamLines: [
        {
          teamMatchId: tmDay3.id,
          lineNumber: 1,
          court: "Court 1",
          startTime: "18:30",
          sideAPlayerIds: [must(playersB[0]).id, must(playersB[1]).id],
          sideBPlayerIds: [must(playersC[0]).id, must(playersC[1]).id],
        },
        {
          teamMatchId: tmDay3.id,
          lineNumber: 2,
          court: "Court 2",
          startTime: "19:45",
          sideAPlayerIds: [must(playersB[2]).id, must(playersB[3]).id],
          sideBPlayerIds: [must(playersC[2]).id, must(playersC[3]).id],
        },
      ],
    });
    await harness.publishLeagueDayLineup(league.id, season.id, day3.id);

    const d1Lineup = await harness.getLeagueDayLineup(league.id, season.id, day1.id);
    const d1Match1 = must(d1Lineup.teamMatches[0]?.lines[0]?.matchId, "d1Match1");
    const d1Match2 = must(d1Lineup.teamMatches[0]?.lines[1]?.matchId, "d1Match2");

    const d2Lineup = await harness.getLeagueDayLineup(league.id, season.id, day2.id);
    const d2Match1 = must(d2Lineup.teamMatches[0]?.lines[0]?.matchId, "d2Match1");
    const d2Match2 = must(d2Lineup.teamMatches[0]?.lines[1]?.matchId, "d2Match2");

    const d3Lineup = await harness.getLeagueDayLineup(league.id, season.id, day3.id);
    const d3Match1 = must(d3Lineup.teamMatches[0]?.lines[0]?.matchId, "d3Match1");
    const d3Match2 = must(d3Lineup.teamMatches[0]?.lines[1]?.matchId, "d3Match2");

    // Assigned Player submits Day 1 Line 1 score via personal magic link.
    const alphaToken = must(must(playersA[0]).magicToken, "alpha token");
    const submitted = await harness.submitPlayerMatchResult(alphaToken, d1Match1, {
      outcome: "completed",
      sets: [
        { sideAGames: 6, sideBGames: 4 },
        { sideAGames: 6, sideBGames: 3 },
      ],
    });
    expect(submitted.winnerSide).toBe("a");
    expect(submitted.formattedScore).toBe("6-4, 6-3");
    expect(submitted.submittedByType).toBe("player");
    expect(submitted.submittedByName).toBe("Alpha Player 1");

    // Assigned Player on Side B edits Day 1 Line 1 score (correcting a game) — updates audit trail.
    harness.clock.advanceBy(15 * 60_000);
    const betaToken = must(must(playersB[0]).magicToken, "beta token");
    const edited = await harness.submitPlayerMatchResult(betaToken, d1Match1, {
      outcome: "completed",
      sets: [
        { sideAGames: 6, sideBGames: 4 },
        { sideAGames: 6, sideBGames: 2 },
      ],
    });
    expect(edited.submittedByName).toBe("Alpha Player 1");
    expect(edited.updatedByType).toBe("player");
    expect(edited.updatedByName).toBe("Beta Player 1");

    const audit = await harness.getMatchResultAudit(league.id, season.id, d1Match1);
    expect(audit.audit).toHaveLength(2);
    expect(audit.audit[0]?.action).toBe("edited");
    expect(audit.audit[0]?.actorName).toBe("Beta Player 1");
    expect(audit.audit[1]?.action).toBe("submitted");
    expect(audit.audit[1]?.actorName).toBe("Alpha Player 1");

    // Day 1 Line 2: Alpha wins 6-4, 4-6, 10-7 -> Alpha beats Beta 2-0 in Lines.
    await harness.submitOrganizerMatchResult(league.id, season.id, d1Match2, {
      outcome: "completed",
      sets: [
        { sideAGames: 6, sideBGames: 4 },
        { sideAGames: 4, sideBGames: 6 },
        { sideAGames: 10, sideBGames: 7 },
      ],
    });

    // Day 2 (Alpha vs Gamma): Alpha wins Line 1 (6-0, 6-0), Gamma wins Line 2 (6-4, 6-4) -> 1-1 Team Match tie!
    await harness.submitOrganizerMatchResult(league.id, season.id, d2Match1, {
      outcome: "completed",
      sets: [
        { sideAGames: 6, sideBGames: 0 },
        { sideAGames: 6, sideBGames: 0 },
      ],
    });
    await harness.submitOrganizerMatchResult(league.id, season.id, d2Match2, {
      outcome: "completed",
      sets: [
        { sideAGames: 4, sideBGames: 6 },
        { sideAGames: 4, sideBGames: 6 },
      ],
    });

    // Day 3 (Beta vs Gamma): Beta sweeps 2-0 -> Beta & Alpha both have 1 Team Match win, check Line wins tiebreaker!
    // Alpha: 1 Team Match W (0 L, 1 T), 3 Line wins (2+1), set diff +4 (2+1+2-1 - ... let's check)
    // Beta: 1 Team Match W (1 L, 0 T), 2 Line wins (0+2)
    await harness.submitOrganizerMatchResult(league.id, season.id, d3Match1, {
      outcome: "completed",
      sets: [
        { sideAGames: 6, sideBGames: 2 },
        { sideAGames: 6, sideBGames: 3 },
      ],
    });
    await harness.submitOrganizerMatchResult(league.id, season.id, d3Match2, {
      outcome: "completed",
      sets: [
        { sideAGames: 6, sideBGames: 1 },
        { sideAGames: 6, sideBGames: 2 },
      ],
    });

    const standings = await harness.getSeasonStandings(league.id, season.id);
    expect(standings.format).toBe("team");
    if (standings.format !== "team") {
      throw new Error("Expected team standings");
    }
    expect(standings.teamStandingsMode).toBe("team_match_wins");
    expect(standings.rows.map((r) => r.teamName)).toEqual(["Alpha", "Beta", "Gamma"]);

    const alphaRow = must(standings.rows[0]);
    expect(alphaRow.teamMatchWins).toBe(1);
    expect(alphaRow.teamMatchTies).toBe(1);
    expect(alphaRow.lineWins).toBe(3);
    expect(alphaRow.lineLosses).toBe(1);
    // Alpha sets won: d1L1 (2) + d1L2 (2) + d2L1 (2) + d2L2 (0) = 6; sets lost: 0 + 1 + 0 + 2 = 3 => setDiff +3
    expect(alphaRow.setDiff).toBe(3);

    const betaRow = must(standings.rows[1]);
    expect(betaRow.teamMatchWins).toBe(1);
    expect(betaRow.teamMatchLosses).toBe(1);
    expect(betaRow.lineWins).toBe(2);
    expect(betaRow.lineLosses).toBe(2);

    // Switch League to total_line_wins mode and verify ranking updates immediately.
    await harness.updateLeague(league.id, {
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
      teamStandingsMode: "total_line_wins",
      defaultAskDaysBefore: 5,
      defaultReminderDaysBefore: 2,
    });

    const lineModeStandings = await harness.getSeasonStandings(league.id, season.id);
    if (lineModeStandings.format !== "team") {
      throw new Error("Expected team standings");
    }
    expect(lineModeStandings.teamStandingsMode).toBe("total_line_wins");
    expect(lineModeStandings.rows.map((r) => r.teamName)).toEqual(["Alpha", "Beta", "Gamma"]);
  });

  it("enforces player authorization boundaries (assigned match only, published lineup only, dropout blocked) and organizer lock/unlock/clear controls", async () => {
    const harness = makeHarness("2026-05-06T22:00:00.000Z");
    const { league, season, leagueDays, teamA, teamB, playersA, playersB, playersC } =
      await setupTeamSeason(harness, "team_match_wins", 2);

    const day1 = must(leagueDays[0], "day1");
    const sched = await harness.createTeamMatch(league.id, season.id, {
      leagueDayId: day1.id,
      teamAId: teamA.id,
      teamBId: teamB.id,
    });
    const tm = must(sched.teamMatches[0]);

    await harness.saveDraftLineup(league.id, season.id, day1.id, {
      teamLines: [
        {
          teamMatchId: tm.id,
          lineNumber: 1,
          court: "Court 1",
          startTime: "18:30",
          sideAPlayerIds: [must(playersA[0]).id, must(playersA[1]).id],
          sideBPlayerIds: [must(playersB[0]).id, must(playersB[1]).id],
        },
        {
          teamMatchId: tm.id,
          lineNumber: 2,
          court: "Court 2",
          startTime: "19:45",
          sideAPlayerIds: [must(playersA[2]).id, must(playersA[3]).id],
          sideBPlayerIds: [must(playersB[2]).id, must(playersB[3]).id],
        },
      ],
    });

    const draftLineup = await harness.getLeagueDayLineup(league.id, season.id, day1.id);
    const line1MatchId = must(draftLineup.teamMatches[0]?.lines[0]?.matchId);
    const line2MatchId = must(draftLineup.teamMatches[0]?.lines[1]?.matchId);

    const line1AlphaToken = must(must(playersA[0]).magicToken);
    const line2AlphaToken = must(must(playersA[2]).magicToken);
    const gammaToken = must(must(playersC[0]).magicToken);

    // Unpublished draft cannot be scored by assigned player.
    await expect(
      harness.submitPlayerMatchResult(line1AlphaToken, line1MatchId, {
        outcome: "completed",
        sets: [{ sideAGames: 6, sideBGames: 4 }],
      }),
    ).rejects.toSatisfy((err) => toAppError(err).code === "FORBIDDEN");

    // Publish lineup.
    await harness.publishLeagueDayLineup(league.id, season.id, day1.id);

    // Player in Line 2 cannot score Line 1.
    await expect(
      harness.submitPlayerMatchResult(line2AlphaToken, line1MatchId, {
        outcome: "completed",
        sets: [{ sideAGames: 6, sideBGames: 4 }],
      }),
    ).rejects.toSatisfy((err) => toAppError(err).code === "FORBIDDEN");

    // Player on another team (Gamma) cannot score Line 1.
    await expect(
      harness.submitPlayerMatchResult(gammaToken, line1MatchId, {
        outcome: "completed",
        sets: [{ sideAGames: 6, sideBGames: 4 }],
      }),
    ).rejects.toSatisfy((err) => toAppError(err).code === "FORBIDDEN");

    // Player who drops out after publish loses permission for that Match.
    await harness.submitPlayerAvailability(line2AlphaToken, day1.id, "no");
    await expect(
      harness.submitPlayerMatchResult(line2AlphaToken, line2MatchId, {
        outcome: "completed",
        sets: [{ sideAGames: 6, sideBGames: 3 }],
      }),
    ).rejects.toSatisfy((err) => toAppError(err).code === "FORBIDDEN");

    // Assigned Player on Line 1 submits score, then Organizer locks it.
    await harness.submitPlayerMatchResult(line1AlphaToken, line1MatchId, {
      outcome: "completed",
      sets: [
        { sideAGames: 6, sideBGames: 4 },
        { sideAGames: 6, sideBGames: 4 },
      ],
    });

    const locked = await harness.setMatchResultLock(league.id, season.id, line1MatchId, true);
    expect(locked.isLocked).toBe(true);

    // Locked result blocks further player edits.
    await expect(
      harness.submitPlayerMatchResult(line1AlphaToken, line1MatchId, {
        outcome: "completed",
        sets: [
          { sideAGames: 4, sideBGames: 6 },
          { sideAGames: 4, sideBGames: 6 },
        ],
      }),
    ).rejects.toSatisfy((err) => toAppError(err).code === "FORBIDDEN");

    // Organizer can still edit a locked result, unlock it, and clear it.
    const orgEdited = await harness.submitOrganizerMatchResult(league.id, season.id, line1MatchId, {
      outcome: "completed",
      sets: [{ sideAGames: 8, sideBGames: 6 }],
    });
    expect(orgEdited.isLocked).toBe(true);
    expect(orgEdited.formattedScore).toBe("8-6");

    const unlocked = await harness.setMatchResultLock(league.id, season.id, line1MatchId, false);
    expect(unlocked.isLocked).toBe(false);

    // Player can edit again after unlock.
    const reEdited = await harness.submitPlayerMatchResult(line1AlphaToken, line1MatchId, {
      outcome: "completed",
      sets: [{ sideAGames: 8, sideBGames: 5 }],
    });
    expect(reEdited.formattedScore).toBe("8-5");

    // Organizer clears result -> standings reset to 0 and audit records cleared.
    await harness.clearMatchResult(league.id, season.id, line1MatchId);
    const standingsAfterClear = await harness.getSeasonStandings(league.id, season.id);
    if (standingsAfterClear.format !== "team") {
      throw new Error("Expected team standings");
    }
    expect(standingsAfterClear.completedMatchesCount).toBe(0);
    expect(standingsAfterClear.rows.every((r) => r.lineWins === 0 && r.teamMatchWins === 0)).toBe(
      true,
    );

    const audit = await harness.getMatchResultAudit(league.id, season.id, line1MatchId);
    expect(audit.result).toBeNull();
    expect(audit.audit[0]?.action).toBe("cleared");
  });

  it("supports pro sets, timed game counts, Walkover (zero set/game diff), Incomplete (no W/L), and Team set/game tiebreakers", async () => {
    const harness = makeHarness("2026-05-06T22:00:00.000Z");
    const { league, season, leagueDays, teamA, teamB, teamC, playersA, playersB, playersC } =
      await setupTeamSeason(harness, "team_match_wins", 2);

    const day1 = must(leagueDays[0]);
    const day2 = must(leagueDays[1]);
    const day3 = must(leagueDays[2]);

    const s1 = await harness.createTeamMatch(league.id, season.id, {
      leagueDayId: day1.id,
      teamAId: teamA.id,
      teamBId: teamB.id,
    });
    const tm1 = must(s1.teamMatches.find((m) => m.leagueDayId === day1.id));

    const s2 = await harness.createTeamMatch(league.id, season.id, {
      leagueDayId: day2.id,
      teamAId: teamA.id,
      teamBId: teamC.id,
    });
    const tm2 = must(s2.teamMatches.find((m) => m.leagueDayId === day2.id));

    const s3 = await harness.createTeamMatch(league.id, season.id, {
      leagueDayId: day3.id,
      teamAId: teamB.id,
      teamBId: teamC.id,
    });
    const tm3 = must(s3.teamMatches.find((m) => m.leagueDayId === day3.id));

    for (const [day, tm, p1, p2] of [
      [day1, tm1, playersA, playersB],
      [day2, tm2, playersA, playersC],
      [day3, tm3, playersB, playersC],
    ] as const) {
      await harness.saveDraftLineup(league.id, season.id, day.id, {
        teamLines: [
          {
            teamMatchId: tm.id,
            lineNumber: 1,
            court: "Court 1",
            startTime: "18:30",
            sideAPlayerIds: [must(p1[0]).id, must(p1[1]).id],
            sideBPlayerIds: [must(p2[0]).id, must(p2[1]).id],
          },
          {
            teamMatchId: tm.id,
            lineNumber: 2,
            court: "Court 2",
            startTime: "19:45",
            sideAPlayerIds: [must(p1[2]).id, must(p1[3]).id],
            sideBPlayerIds: [must(p2[2]).id, must(p2[3]).id],
          },
        ],
      });
      await harness.publishLeagueDayLineup(league.id, season.id, day.id);
    }

    const d1 = await harness.getLeagueDayLineup(league.id, season.id, day1.id);
    const d2 = await harness.getLeagueDayLineup(league.id, season.id, day2.id);
    const d3 = await harness.getLeagueDayLineup(league.id, season.id, day3.id);

    const d1L1 = must(d1.teamMatches[0]?.lines[0]?.matchId);
    const d1L2 = must(d1.teamMatches[0]?.lines[1]?.matchId);
    const d2L1 = must(d2.teamMatches[0]?.lines[0]?.matchId);
    const d2L2 = must(d2.teamMatches[0]?.lines[1]?.matchId);
    const d3L1 = must(d3.teamMatches[0]?.lines[0]?.matchId);
    const d3L2 = must(d3.teamMatches[0]?.lines[1]?.matchId);

    // Day 1 (Alpha vs Beta):
    // Line 1: Pro set 8-5 to Alpha.
    await harness.submitOrganizerMatchResult(league.id, season.id, d1L1, {
      outcome: "completed",
      sets: [{ sideAGames: 8, sideBGames: 5 }],
    });
    // Line 2: Incomplete (rained out at 3-2) -> neither win nor loss, zero diff impact!
    const inc = await harness.submitOrganizerMatchResult(league.id, season.id, d1L2, {
      outcome: "incomplete",
      sets: [{ sideAGames: 3, sideBGames: 2 }],
      notes: "Rained out in 1st set",
    });
    expect(inc.winnerSide).toBeNull();
    expect(inc.formattedScore).toBe("3-2 (Incomplete)");

    // Day 2 (Alpha vs Gamma):
    // Line 1: Walkover to Gamma (side B) -> zero set/game diff impact!
    const wo = await harness.submitOrganizerMatchResult(league.id, season.id, d2L1, {
      outcome: "walkover",
      winnerSide: "b",
      notes: "Alpha defaulted Line 1",
    });
    expect(wo.sets).toEqual([]);
    expect(wo.winnerSide).toBe("b");

    // Line 2: Timed game count 4-4 with explicit winnerSide "b" (Gamma won sudden-death point) -> +1 set, 0 game diff!
    await harness.submitOrganizerMatchResult(league.id, season.id, d2L2, {
      outcome: "completed",
      winnerSide: "b",
      sets: [{ sideAGames: 4, sideBGames: 4 }],
    });

    // Day 3 (Beta vs Gamma):
    // Line 1: Timed 5-3 to Beta.
    await harness.submitOrganizerMatchResult(league.id, season.id, d3L1, {
      outcome: "completed",
      sets: [{ sideAGames: 5, sideBGames: 3 }],
    });
    // Line 2: Timed 5-2 to Beta.
    await harness.submitOrganizerMatchResult(league.id, season.id, d3L2, {
      outcome: "completed",
      sets: [{ sideAGames: 5, sideBGames: 2 }],
    });

    const standings = await harness.getSeasonStandings(league.id, season.id);
    if (standings.format !== "team") {
      throw new Error("Expected team standings");
    }

    // All three teams have 1 Team Match Win!
    // Beta has 2 Line wins (from Day 3; Day 1 Line 2 Incomplete did NOT count as loss!).
    // Gamma has 2 Line wins (Day 2 Line 1 walkover + Day 2 Line 2).
    // Alpha has 1 Line win (Day 1 Line 1).
    // Between Beta and Gamma (both 1 Team Match Win, 2 Line Wins):
    // Beta setDiff: Day 1 L1 (-1) + Day 3 L1 (+1) + Day 3 L2 (+1) = +1
    // Gamma setDiff: Day 2 L1 walkover (0!) + Day 2 L2 (0 since 4-4!) + Day 3 (-2) = -2
    // So Beta ranks #1, Gamma #2, Alpha #3!
    expect(standings.rows.map((r) => r.teamName)).toEqual(["Beta", "Gamma", "Alpha"]);

    const beta = must(standings.rows[0]);
    expect(beta.teamMatchWins).toBe(1);
    expect(beta.teamMatchLosses).toBe(1);
    expect(beta.lineWins).toBe(2);
    expect(beta.lineLosses).toBe(1);
    expect(beta.setDiff).toBe(1);
    expect(beta.gameDiff).toBe(2); // -3 + 2 + 3 = +2

    const gamma = must(standings.rows[1]);
    expect(gamma.teamMatchWins).toBe(1);
    expect(gamma.lineWins).toBe(2);
    expect(gamma.lineLosses).toBe(2);
    expect(gamma.setDiff).toBe(-2); // walkover had 0 set diff impact
    expect(gamma.gameDiff).toBe(-5); // walkover had 0 game diff impact; 4-4 had 0; Day 3 was -5
  });

  it("ranks Pool standings by Match wins with Games Won % tiebreaker, excludes Subs from leaderboard while counting their matches for regulars, and lets assigned Subs enter scores", async () => {
    const harness = makeHarness("2026-05-06T22:00:00.000Z");
    await harness.signUp({
      name: "Claire Vance",
      email: "claire@clubtennis.org",
      password: "topspin-lob-99",
    });

    const league = await harness.createLeague({
      name: "Thursday Open Pool Doubles",
      discipline: "doubles",
      format: "pool",
      timezone: "America/New_York",
      defaultVenue: "Oakridge Tennis Center",
      defaultCourtSlots: [
        { court: "Court 1", startTime: "18:30" },
        { court: "Court 2", startTime: "18:30" },
      ],
      defaultAskDaysBefore: 5,
      defaultReminderDaysBefore: 2,
    });

    const season = await harness.createSeason(league.id, {
      name: "Summer 2026",
      startDate: "2026-05-07",
      endDate: "2026-05-28",
      scheduleGenerator: { weekdays: [4], intervalWeeks: 1 },
    });

    const regulars = [];
    for (const name of [
      "Alice Pool",
      "Bob Pool",
      "Cara Pool",
      "Dan Pool",
      "Eva Pool",
      "Finn Pool",
      "Gina Pool",
      "Hank Pool",
    ]) {
      const p = await harness.createPlayer(league.id, {
        name,
        email: `${name.split(" ")[0]?.toLowerCase()}@example.com`,
        preferredChannel: "email",
      });
      regulars.push(p);
    }
    await harness.enrollPoolPlayers(
      league.id,
      season.season.id,
      regulars.map((p) => p.id),
    );

    const subPlayer = await harness.createPlayer(league.id, {
      name: "Sam Sub",
      email: "sam.sub@example.com",
      preferredChannel: "email",
      isSubList: true,
    });

    const day1 = must(season.leagueDays[0]);
    const day2 = must(season.leagueDays[1]);

    // Day 1: two matches.
    await harness.saveDraftLineup(league.id, season.season.id, day1.id, {
      poolMatches: [
        {
          court: "Court 1",
          startTime: "18:30",
          sideAPlayerIds: [must(regulars[0]).id, must(regulars[1]).id], // Alice & Bob
          sideBPlayerIds: [must(regulars[2]).id, must(regulars[3]).id], // Cara & Dan
        },
        {
          court: "Court 2",
          startTime: "18:30",
          sideAPlayerIds: [must(regulars[4]).id, must(regulars[5]).id], // Eva & Finn
          sideBPlayerIds: [must(regulars[6]).id, must(regulars[7]).id], // Gina & Hank
        },
      ],
    });
    await harness.publishLeagueDayLineup(league.id, season.season.id, day1.id);

    // Day 2: Match 1 has Alice & Sub Sam vs Bob & Cara (via dropout + sub assignment).
    await harness.saveDraftLineup(league.id, season.season.id, day2.id, {
      poolMatches: [
        {
          court: "Court 1",
          startTime: "18:30",
          sideAPlayerIds: [must(regulars[0]).id, must(regulars[3]).id], // Alice & Dan (Dan will drop out -> Sub Sam)
          sideBPlayerIds: [must(regulars[1]).id, must(regulars[2]).id], // Bob & Cara
        },
        {
          court: "Court 2",
          startTime: "18:30",
          sideAPlayerIds: [must(regulars[4]).id, must(regulars[6]).id], // Eva & Gina
          sideBPlayerIds: [must(regulars[5]).id, must(regulars[7]).id], // Finn & Hank
        },
      ],
    });
    await harness.publishLeagueDayLineup(league.id, season.season.id, day2.id);

    // Dan drops out on Day 2 and Sam Sub is assigned directly.
    await harness.submitPlayerAvailability(must(must(regulars[3]).magicToken), day2.id, "no");
    const d2BeforeSub = await harness.getLeagueDayLineup(league.id, season.season.id, day2.id);
    const d2SlotId = must(d2BeforeSub.poolMatches[0]?.sideASlots[1]?.slotId);
    await harness.assignSubToSlot(league.id, season.season.id, day2.id, {
      slotTarget: { kind: "slot_id", slotId: d2SlotId },
      subPlayerId: subPlayer.id,
      notifyMatchPlayers: false,
    });

    const d1 = await harness.getLeagueDayLineup(league.id, season.season.id, day1.id);
    const d2 = await harness.getLeagueDayLineup(league.id, season.season.id, day2.id);

    const d1m1 = must(d1.poolMatches[0]?.matchId);
    const d1m2 = must(d1.poolMatches[1]?.matchId);
    const d2m1 = must(d2.poolMatches[0]?.matchId);
    const d2m2 = must(d2.poolMatches[1]?.matchId);

    // Day 1 Match 1: Alice & Bob defeat Cara & Dan 6-4, 6-4 (12-8 games => 60.0% games won).
    await harness.submitOrganizerMatchResult(league.id, season.season.id, d1m1, {
      outcome: "completed",
      sets: [
        { sideAGames: 6, sideBGames: 4 },
        { sideAGames: 6, sideBGames: 4 },
      ],
    });

    // Day 1 Match 2: Eva & Finn defeat Gina & Hank 6-0, 6-1 (12-1 games => 92.3% games won).
    await harness.submitOrganizerMatchResult(league.id, season.season.id, d1m2, {
      outcome: "completed",
      sets: [
        { sideAGames: 6, sideBGames: 0 },
        { sideAGames: 6, sideBGames: 1 },
      ],
    });

    // Day 2 Match 1: Sub Sam submits score via Sub's personal magic link!
    // Alice & Sam Sub defeat Bob & Cara 6-2, 6-3 (12-5 games).
    const subResult = await harness.submitPlayerMatchResult(must(subPlayer.magicToken), d2m1, {
      outcome: "completed",
      sets: [
        { sideAGames: 6, sideBGames: 2 },
        { sideAGames: 6, sideBGames: 3 },
      ],
    });
    expect(subResult.submittedByName).toBe("Sam Sub");

    // Day 2 Match 2: Walkover to Eva & Gina (side A) -> 0 games impact!
    await harness.submitOrganizerMatchResult(league.id, season.season.id, d2m2, {
      outcome: "walkover",
      winnerSide: "a",
    });

    const standings = await harness.getSeasonStandings(league.id, season.season.id);
    expect(standings.format).toBe("pool");
    if (standings.format !== "pool") {
      throw new Error("Expected pool standings");
    }

    // Sub must be excluded from main individual leaderboard.
    expect(standings.rows).toHaveLength(8);
    expect(standings.rows.some((r) => r.playerId === subPlayer.id)).toBe(false);

    // Alice and Eva both have 2 Wins, 0 Losses (100% Win %).
    // Tiebreaker is Games Won %:
    // Eva: Day 1 (12-1) + Day 2 walkover (0-0) => 12/13 = 92.3%
    // Alice: Day 1 (12-8) + Day 2 with Sub (12-5) => 24/37 = 64.9%
    // So Eva ranks #1, Alice ranks #2!
    const topTwo = standings.rows.slice(0, 2);
    expect(topTwo.map((r) => r.playerName)).toEqual(["Eva Pool", "Alice Pool"]);
    expect(topTwo[0]?.wins).toBe(2);
    expect(topTwo[0]?.losses).toBe(0);
    expect(topTwo[0]?.winPct).toBeCloseTo(1, 5);
    expect(topTwo[0]?.gamesWonPct).toBeCloseTo(12 / 13, 5);

    expect(topTwo[1]?.wins).toBe(2);
    expect(topTwo[1]?.losses).toBe(0);
    expect(topTwo[1]?.gamesWon).toBe(24);
    expect(topTwo[1]?.gamesLost).toBe(13);
    expect(topTwo[1]?.gamesWonPct).toBeCloseTo(24 / 37, 5);

    // Bob played Day 1 (W 12-8) and Day 2 vs Sub (L 5-12): 1 W, 1 L, 50% Win %.
    const bobRow = must(standings.rows.find((r) => r.playerName === "Bob Pool"));
    expect(bobRow.wins).toBe(1);
    expect(bobRow.losses).toBe(1);
    expect(bobRow.winPct).toBeCloseTo(0.5, 5);
    expect(bobRow.gamesWon).toBe(17);
    expect(bobRow.gamesLost).toBe(20);
  });

  it("projects live standings and match results to organizer Season/Lineup details, player magic links, and read-only Season links without PII", async () => {
    const harness = makeHarness("2026-05-06T15:00:00.000Z");
    const { league, season, leagueDays, teamA, teamB, playersA, playersB } = await setupTeamSeason(
      harness,
      "team_match_wins",
      1,
    );

    const day1 = must(leagueDays[0]);
    const sched = await harness.createTeamMatch(league.id, season.id, {
      leagueDayId: day1.id,
      teamAId: teamA.id,
      teamBId: teamB.id,
    });
    const tm = must(sched.teamMatches[0]);

    await harness.saveDraftLineup(league.id, season.id, day1.id, {
      teamLines: [
        {
          teamMatchId: tm.id,
          lineNumber: 1,
          court: "Court 1",
          startTime: "18:30",
          sideAPlayerIds: [must(playersA[0]).id, must(playersA[1]).id],
          sideBPlayerIds: [must(playersB[0]).id, must(playersB[1]).id],
        },
      ],
    });
    await harness.publishLeagueDayLineup(league.id, season.id, day1.id);

    const lineup = await harness.getLeagueDayLineup(league.id, season.id, day1.id);
    const matchId = must(lineup.teamMatches[0]?.lines[0]?.matchId);

    const alphaToken = must(must(playersA[0]).magicToken);
    await harness.submitPlayerMatchResult(alphaToken, matchId, {
      outcome: "completed",
      sets: [
        { sideAGames: 6, sideBGames: 4 },
        { sideAGames: 7, sideBGames: 5 },
      ],
    });

    // Organizer SeasonDetail & LeagueDayLineupDetail reflect live standings and result.
    const seasonDetail = await harness.getSeasonDetail(league.id, season.id);
    expect(seasonDetail.standings?.format).toBe("team");
    if (seasonDetail.standings?.format === "team") {
      expect(seasonDetail.standings.rows[0]?.teamName).toBe("Alpha");
      expect(seasonDetail.standings.rows[0]?.teamMatchWins).toBe(1);
    }

    const updatedLineup = await harness.getLeagueDayLineup(league.id, season.id, day1.id);
    expect(updatedLineup.teamMatches[0]?.lines[0]?.result?.formattedScore).toBe("6-4, 7-5");

    // Player portal magic link reflects live standings and assignment result.
    const portal = await harness.getPlayerPortalByToken(alphaToken);
    expect(portal.status).toBe("valid");
    if (portal.status === "valid") {
      expect(portal.seasons[0]?.standings?.format).toBe("team");
      if (portal.seasons[0]?.standings?.format === "team") {
        expect(portal.seasons[0].standings.rows[0]?.teamName).toBe("Alpha");
        expect(portal.seasons[0].standings.rows[0]?.teamMatchWins).toBe(1);
      }
      expect(portal.nextLeagueDay?.playerAssignment?.kind).toBe("match");
      if (portal.nextLeagueDay?.playerAssignment?.kind === "match") {
        expect(portal.nextLeagueDay.playerAssignment.result?.formattedScore).toBe("6-4, 7-5");
      }
      const lineResult =
        portal.seasons[0]?.leagueDays[0]?.publishedLineup?.teamMatchLines[0]?.lines[0]?.result;
      expect(lineResult?.formattedScore).toBe("6-4, 7-5");
    }

    // Read-only Season link reflects live standings and match result with zero PII.
    const publicSeason = await harness.getPublicSeasonByToken(season.shareToken);
    expect(publicSeason.status).toBe("valid");
    if (publicSeason.status === "valid") {
      expect(publicSeason.standings?.format).toBe("team");
      if (publicSeason.standings?.format === "team") {
        expect(publicSeason.standings.rows[0]?.teamName).toBe("Alpha");
        expect(publicSeason.standings.rows[0]?.teamMatchWins).toBe(1);
      }
      const pubLine = publicSeason.leagueDays[0]?.publishedLineup?.teamMatchLines[0]?.lines[0];
      expect(pubLine?.result?.formattedScore).toBe("6-4, 7-5");
      const serialized = JSON.stringify(publicSeason);
      expect(serialized).not.toContain("claire@clubtennis.org");
      expect(serialized).not.toContain("alpha1@example.com");
    }
  });

  it("blocks same-day Player dropout (No) once a Match result has been recorded", async () => {
    const harness = makeHarness("2026-05-06T22:00:00.000Z");
    await harness.signUp({
      name: "Claire Coach",
      email: "claire@clubtennis.org",
      password: "serve-and-volley-99",
    });

    const league = await harness.createLeague({
      name: "Wednesday Pool Singles",
      discipline: "singles",
      format: "pool",
      timezone: "America/New_York",
      defaultVenue: "Riverside Park",
      defaultCourtSlots: [{ court: "Court 1", startTime: "18:00" }],
      defaultAskDaysBefore: 5,
      defaultReminderDaysBefore: 2,
    });

    const alice = await harness.createPlayer(league.id, {
      name: "Alice Winner",
      email: "alice@example.com",
      preferredChannel: "email",
    });
    const bob = await harness.createPlayer(league.id, {
      name: "Bob Loser",
      email: "bob@example.com",
      preferredChannel: "email",
    });

    const season = await harness.createSeason(league.id, {
      name: "Spring 2026",
      startDate: "2026-05-06",
      endDate: "2026-05-20",
      initialDates: ["2026-05-06"],
    });
    await harness.enrollPoolPlayers(league.id, season.season.id, [alice.id, bob.id]);
    const day1 = must(season.leagueDays[0]);

    await harness.saveDraftLineup(league.id, season.season.id, day1.id, {
      poolMatches: [
        {
          court: "Court 1",
          startTime: "18:00",
          sideAPlayerIds: [alice.id],
          sideBPlayerIds: [bob.id],
        },
      ],
    });
    await harness.publishLeagueDayLineup(league.id, season.season.id, day1.id);

    const lineup = await harness.getLeagueDayLineup(league.id, season.season.id, day1.id);
    const matchId = must(lineup.poolMatches[0]?.matchId);

    // Record and lock the result on match day (2026-05-06 local).
    await harness.submitOrganizerMatchResult(league.id, season.season.id, matchId, {
      outcome: "completed",
      sets: [{ sideAGames: 6, sideBGames: 2 }],
    });
    await harness.setMatchResultLock(league.id, season.season.id, matchId, true);

    const anon = harness.createVisitor();
    await expect(
      anon.submitPlayerAvailability(must(bob.magicToken), day1.id, "no"),
    ).rejects.toSatisfy((err: unknown) => toAppError(err).code === "CONFLICT");

    // Bob's slot and recorded loss in Standings remain intact.
    const standings = await harness.getSeasonStandings(league.id, season.season.id);
    expect(standings.format).toBe("pool");
    if (standings.format === "pool") {
      expect(standings.rows.find((r) => r.playerId === bob.id)?.losses).toBe(1);
    }
  });
});
