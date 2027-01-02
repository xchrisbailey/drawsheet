import { afterEach, describe, expect, it } from "vite-plus/test";
import { leagueDay, match, matchResult, matchSlot, team, teamMatch } from "#/server/schema.ts";
import type { TestHarness } from "#/server/test-harness.ts";
import { createTestHarness } from "#/server/test-harness.ts";
import { consumeClaim, generateClaim, listLinkedPlayers, unlinkPlayer } from "./claims.server.ts";
import {
  formatScoreForSide,
  getPlayerPerformance,
  getPlayerRecentResults,
} from "./stats.server.ts";

function tokenFromPath(claimPath: string): string {
  return new URLSearchParams(claimPath.split("#")[1]).get("claim") ?? "";
}

type SideSlot = {
  playerId: string;
  isSub?: boolean;
};

async function createCompetition(
  harness: TestHarness,
  name: string,
  format: "team" | "pool",
  discipline: "singles" | "doubles",
) {
  const league = await harness.createLeague({
    name,
    discipline,
    format,
    timezone: "America/New_York",
    defaultVenue: "Oakridge Tennis Center",
    defaultCourtSlots: [{ court: "Court 1", startTime: "18:30" }],
    teamLinesPerMatch: format === "team" ? 2 : null,
    teamStandingsMode: format === "team" ? "team_match_wins" : null,
    defaultAskDaysBefore: 5,
    defaultReminderDaysBefore: 2,
  });
  const season = await harness.createSeason(league.id, {
    name: format === "team" ? "Team Spring 2026" : "Pool Spring 2026",
    startDate: "2026-05-01",
    endDate: "2026-06-30",
  });
  return { league, seasonId: season.season.id };
}

async function linkPlayer(
  harness: TestHarness,
  organizerId: string,
  leagueId: string,
  playerId: string,
  userId: string,
) {
  const claim = await generateClaim(harness.db, harness.clock, organizerId, leagueId, playerId);
  await consumeClaim(harness.db, harness.clock, userId, tokenFromPath(claim.claimPath));
}

function seedMatch(
  harness: TestHarness,
  input: {
    leagueId: string;
    seasonId: string;
    format: "team" | "pool";
    matchId: string;
    date: string;
    sides: { a: Array<SideSlot>; b: Array<SideSlot> };
  },
) {
  const now = harness.clock.now();
  const leagueDayId = `day-${input.matchId}`;
  harness.db
    .insert(leagueDay)
    .values({
      id: leagueDayId,
      seasonId: input.seasonId,
      leagueId: input.leagueId,
      date: input.date,
      venue: "Oakridge Tennis Center",
      courtSlots: [{ court: "Court 1", startTime: "18:30" }],
      status: "scheduled",
      lineupStatus: "draft",
      createdAt: now,
      updatedAt: now,
    })
    .run();

  let teamMatchId: string | null = null;
  if (input.format === "team") {
    const teamAId = `${input.matchId}-team-a`;
    const teamBId = `${input.matchId}-team-b`;
    harness.db
      .insert(team)
      .values([
        {
          id: teamAId,
          seasonId: input.seasonId,
          leagueId: input.leagueId,
          name: `Alpha ${input.matchId}`,
          nameNormalized: `alpha ${input.matchId}`,
          createdAt: now,
          updatedAt: now,
        },
        {
          id: teamBId,
          seasonId: input.seasonId,
          leagueId: input.leagueId,
          name: `Beta ${input.matchId}`,
          nameNormalized: `beta ${input.matchId}`,
          createdAt: now,
          updatedAt: now,
        },
      ])
      .run();
    teamMatchId = `tm-${input.matchId}`;
    harness.db
      .insert(teamMatch)
      .values({
        id: teamMatchId,
        seasonId: input.seasonId,
        leagueId: input.leagueId,
        leagueDayId,
        teamAId,
        teamBId,
        sortOrder: 0,
        createdAt: now,
        updatedAt: now,
      })
      .run();
  }

  harness.db
    .insert(match)
    .values({
      id: input.matchId,
      leagueId: input.leagueId,
      seasonId: input.seasonId,
      leagueDayId,
      teamMatchId,
      lineNumber: input.format === "team" ? 1 : null,
      court: "Court 1",
      startTime: "18:30",
      sortOrder: 0,
      createdAt: now,
      updatedAt: now,
    })
    .run();

  for (const side of ["a", "b"] as const) {
    input.sides[side].forEach((slot, position) => {
      harness.db
        .insert(matchSlot)
        .values({
          id: `${input.matchId}-${side}-${position}`,
          matchId: input.matchId,
          leagueId: input.leagueId,
          seasonId: input.seasonId,
          leagueDayId,
          side,
          position,
          playerId: slot.playerId,
          status: "assigned",
          isSub: slot.isSub ?? false,
          createdAt: now,
          updatedAt: now,
        })
        .run();
    });
  }
}

async function recordCompleted(
  harness: TestHarness,
  leagueId: string,
  seasonId: string,
  matchId: string,
  winnerSide: "a" | "b",
  sets = [
    { sideAGames: 6, sideBGames: 4 },
    { sideAGames: 6, sideBGames: 3 },
  ],
) {
  harness.clock.advanceBy(1000);
  return harness.submitOrganizerMatchResult(leagueId, seasonId, matchId, {
    outcome: "completed",
    winnerSide,
    sets,
  });
}

async function recordOutcome(
  harness: TestHarness,
  leagueId: string,
  seasonId: string,
  matchId: string,
  outcome: "incomplete" | "walkover",
  winnerSide: "a" | "b" | null,
) {
  harness.clock.advanceBy(1000);
  if (outcome === "walkover") {
    return harness.submitOrganizerMatchResult(leagueId, seasonId, matchId, {
      outcome,
      winnerSide,
      sets: [],
    });
  }
  return harness.submitOrganizerMatchResult(leagueId, seasonId, matchId, {
    outcome,
    winnerSide: null,
    sets: [{ sideAGames: 3, sideBGames: 2 }],
  });
}

describe("player consolidated performance statistics", () => {
  const harnesses: Array<TestHarness> = [];

  function makeHarness(now = "2026-05-01T12:00:00.000Z"): TestHarness {
    const harness = createTestHarness({ now });
    harnesses.push(harness);
    return harness;
  }

  afterEach(() => {
    while (harnesses.length > 0) {
      harnesses.pop()?.close();
    }
  });

  it("aggregates known Team and Pool fixtures with partners, frequent opponents, sub appearances and recent five", async () => {
    const harness = makeHarness();
    const { organizer } = await harness.signUp({
      name: "Claire Vance",
      email: "claire@club.org",
      password: "topspin-lob-99",
    });
    const { account } = await harness.createVisitor().signUpPlayer({
      name: "Riley Owner",
      email: "riley.owner@example.org",
      password: "baseline-volley-88",
      adultConfirmed: true,
    });

    const team = await createCompetition(harness, "Team Doubles", "team", "doubles");
    const pool = await createCompetition(harness, "Pool Singles", "pool", "singles");

    const teamPlayer = async (name: string) =>
      (
        await harness.createPlayer(team.league.id, {
          name,
          email: `${name.toLowerCase().replaceAll(" ", ".")}@example.org`,
          preferredChannel: "email",
        })
      ).id;
    const poolPlayer = async (name: string) =>
      (
        await harness.createPlayer(pool.league.id, {
          name,
          email: `${name.toLowerCase().replaceAll(" ", ".")}@example.org`,
          preferredChannel: "email",
        })
      ).id;

    const ownerTeam = await teamPlayer("Riley Owner");
    const partnerA = await teamPlayer("Sam Partner");
    const partnerB = await teamPlayer("Jordan Alternate");
    const opp1 = await teamPlayer("Alex One");
    const opp2 = await teamPlayer("Blair Two");
    const opp3 = await teamPlayer("Casey Three");

    const ownerPool = await poolPlayer("Riley Owner");
    const poolOpp1 = await poolPlayer("Morgan Pool");
    const poolOpp2 = await poolPlayer("Taylor Pool");

    await linkPlayer(harness, organizer.id, team.league.id, ownerTeam, account.id);
    await linkPlayer(harness, organizer.id, pool.league.id, ownerPool, account.id);

    seedMatch(harness, {
      leagueId: team.league.id,
      seasonId: team.seasonId,
      format: "team",
      matchId: "t1",
      date: "2026-05-05",
      sides: {
        a: [{ playerId: ownerTeam }, { playerId: partnerA }],
        b: [{ playerId: opp1 }, { playerId: opp2 }],
      },
    });
    seedMatch(harness, {
      leagueId: team.league.id,
      seasonId: team.seasonId,
      format: "team",
      matchId: "t2",
      date: "2026-05-12",
      sides: {
        a: [{ playerId: ownerTeam }, { playerId: partnerA }],
        b: [{ playerId: opp1 }, { playerId: opp3 }],
      },
    });
    seedMatch(harness, {
      leagueId: team.league.id,
      seasonId: team.seasonId,
      format: "team",
      matchId: "t3",
      date: "2026-05-19",
      sides: {
        a: [{ playerId: ownerTeam }, { playerId: partnerB }],
        b: [{ playerId: opp2 }, { playerId: opp3 }],
      },
    });
    seedMatch(harness, {
      leagueId: team.league.id,
      seasonId: team.seasonId,
      format: "team",
      matchId: "t4",
      date: "2026-05-26",
      sides: {
        a: [{ playerId: ownerTeam }, { playerId: partnerA }],
        b: [{ playerId: opp1 }, { playerId: opp2 }],
      },
    });
    seedMatch(harness, {
      leagueId: team.league.id,
      seasonId: team.seasonId,
      format: "team",
      matchId: "t5",
      date: "2026-06-02",
      sides: {
        a: [{ playerId: ownerTeam }, { playerId: partnerA }],
        b: [{ playerId: opp1 }, { playerId: opp3 }],
      },
    });

    seedMatch(harness, {
      leagueId: pool.league.id,
      seasonId: pool.seasonId,
      format: "pool",
      matchId: "p1",
      date: "2026-05-06",
      sides: { a: [{ playerId: ownerPool }], b: [{ playerId: poolOpp1 }] },
    });
    seedMatch(harness, {
      leagueId: pool.league.id,
      seasonId: pool.seasonId,
      format: "pool",
      matchId: "p2",
      date: "2026-05-13",
      sides: { a: [{ playerId: ownerPool, isSub: true }], b: [{ playerId: poolOpp1 }] },
    });
    seedMatch(harness, {
      leagueId: pool.league.id,
      seasonId: pool.seasonId,
      format: "pool",
      matchId: "p3",
      date: "2026-05-20",
      sides: { a: [{ playerId: poolOpp2 }], b: [{ playerId: ownerPool }] },
    });
    seedMatch(harness, {
      leagueId: pool.league.id,
      seasonId: pool.seasonId,
      format: "pool",
      matchId: "p4",
      date: "2026-05-27",
      sides: { a: [{ playerId: ownerPool }], b: [{ playerId: poolOpp1 }] },
    });

    await recordCompleted(harness, team.league.id, team.seasonId, "t1", "a");
    await recordCompleted(harness, pool.league.id, pool.seasonId, "p1", "a");
    await recordCompleted(harness, team.league.id, team.seasonId, "t2", "b");
    await recordCompleted(harness, pool.league.id, pool.seasonId, "p2", "b");
    await recordCompleted(harness, team.league.id, team.seasonId, "t3", "a");
    await recordCompleted(harness, pool.league.id, pool.seasonId, "p3", "b");
    await recordOutcome(harness, team.league.id, team.seasonId, "t4", "incomplete", null);
    await recordCompleted(harness, pool.league.id, pool.seasonId, "p4", "a");
    await recordOutcome(harness, team.league.id, team.seasonId, "t5", "walkover", "a");

    const performance = await getPlayerPerformance(harness.db, account.id);
    expect(performance.totals).toMatchObject({
      matchesPlayed: 7,
      wins: 5,
      losses: 2,
      subAppearances: 1,
      currentStreak: { result: "win", count: 3 },
      longestWinStreak: 3,
      longestLossStreak: 2,
    });
    expect(performance.totals.winPct).toBeCloseTo(5 / 7, 6);

    expect(performance.partners).toEqual([
      {
        playerId: partnerA,
        playerName: "Sam Partner",
        matchesPlayed: 2,
        wins: 1,
        losses: 1,
        winPct: 0.5,
      },
      {
        playerId: partnerB,
        playerName: "Jordan Alternate",
        matchesPlayed: 1,
        wins: 1,
        losses: 0,
        winPct: 1,
      },
    ]);

    expect(performance.opponents[0]).toMatchObject({
      playerId: poolOpp1,
      playerName: "Morgan Pool",
      matchesPlayed: 3,
      wins: 2,
      losses: 1,
    });
    expect(performance.opponents.find((row) => row.playerId === opp1)).toMatchObject({
      matchesPlayed: 2,
      wins: 1,
      losses: 1,
    });
    expect(performance.opponents.find((row) => row.playerId === poolOpp2)).toMatchObject({
      matchesPlayed: 1,
      wins: 1,
      losses: 0,
    });
    expect(performance.opponents).toHaveLength(5);

    const teamLeague = performance.leagues.find((row) => row.leagueId === team.league.id);
    expect(teamLeague).toMatchObject({
      leagueName: "Team Doubles",
      discipline: "doubles",
      format: "team",
      matchesPlayed: 3,
      wins: 2,
      losses: 1,
      subAppearances: 0,
    });
    expect(teamLeague?.seasons).toEqual([
      expect.objectContaining({
        seasonId: team.seasonId,
        seasonName: "Team Spring 2026",
        matchesPlayed: 3,
        wins: 2,
        losses: 1,
      }),
    ]);

    const poolLeague = performance.leagues.find((row) => row.leagueId === pool.league.id);
    expect(poolLeague).toMatchObject({
      leagueName: "Pool Singles",
      discipline: "singles",
      format: "pool",
      matchesPlayed: 4,
      wins: 3,
      losses: 1,
      subAppearances: 1,
    });
    expect(poolLeague?.seasons).toEqual([
      expect.objectContaining({
        seasonId: pool.seasonId,
        seasonName: "Pool Spring 2026",
        matchesPlayed: 4,
        wins: 3,
        losses: 1,
        subAppearances: 1,
      }),
    ]);

    const recent = await getPlayerRecentResults(harness.db, account.id);
    expect(recent.map((result) => result.matchId)).toEqual(["p4", "p3", "t3", "p2", "t2"]);
    expect(recent[0]).toMatchObject({
      matchId: "p4",
      leagueName: "Pool Singles",
      seasonName: "Pool Spring 2026",
      date: "2026-05-27",
      result: "win",
      partnerName: null,
      opponentNames: ["Morgan Pool"],
      isSub: false,
      formattedScore: "6-4, 6-3",
    });
    expect(recent[2]).toMatchObject({
      matchId: "t3",
      result: "win",
      partnerName: "Jordan Alternate",
      opponentNames: ["Blair Two", "Casey Three"],
    });
    expect(recent[3]).toMatchObject({
      matchId: "p2",
      result: "loss",
      isSub: true,
    });
  });

  it("counts a result once, reflects corrections and excludes incomplete and walkover results and duplicate slots", async () => {
    const harness = makeHarness();
    const { organizer } = await harness.signUp({
      name: "Claire Vance",
      email: "claire@club.org",
      password: "topspin-lob-99",
    });
    const { account } = await harness.createVisitor().signUpPlayer({
      name: "Riley Owner",
      email: "riley.owner@example.org",
      password: "baseline-volley-88",
      adultConfirmed: true,
    });
    const pool = await createCompetition(harness, "Correction Doubles", "pool", "doubles");
    const created = async (name: string) =>
      (
        await harness.createPlayer(pool.league.id, {
          name,
          email: `${name.toLowerCase().replaceAll(" ", ".")}@example.org`,
          preferredChannel: "email",
        })
      ).id;

    const owner = await created("Riley Owner");
    const partner = await created("Sam Partner");
    const opponentOne = await created("Alex One");
    const opponentTwo = await created("Blair Two");
    await linkPlayer(harness, organizer.id, pool.league.id, owner, account.id);

    seedMatch(harness, {
      leagueId: pool.league.id,
      seasonId: pool.seasonId,
      format: "pool",
      matchId: "m1",
      date: "2026-05-10",
      sides: {
        a: [{ playerId: owner }, { playerId: partner }, { playerId: owner }],
        b: [{ playerId: opponentOne }, { playerId: opponentTwo }, { playerId: opponentOne }],
      },
    });

    await recordCompleted(harness, pool.league.id, pool.seasonId, "m1", "a");
    let performance = await getPlayerPerformance(harness.db, account.id);
    expect(performance.totals).toMatchObject({ matchesPlayed: 1, wins: 1, losses: 0 });
    expect(performance.partners).toHaveLength(1);
    expect(performance.partners[0]).toMatchObject({ matchesPlayed: 1, wins: 1 });
    expect(performance.opponents).toHaveLength(2);
    expect(performance.opponents.every((row) => row.matchesPlayed === 1)).toBe(true);
    expect(await getPlayerRecentResults(harness.db, account.id)).toEqual([
      expect.objectContaining({ matchId: "m1", result: "win", formattedScore: "6-4, 6-3" }),
    ]);

    await recordCompleted(harness, pool.league.id, pool.seasonId, "m1", "b", [
      { sideAGames: 5, sideBGames: 7 },
      { sideAGames: 4, sideBGames: 6 },
    ]);
    performance = await getPlayerPerformance(harness.db, account.id);
    expect(performance.totals).toMatchObject({
      matchesPlayed: 1,
      wins: 0,
      losses: 1,
      winPct: 0,
      currentStreak: { result: "loss", count: 1 },
    });
    expect(performance.partners[0]).toMatchObject({ matchesPlayed: 1, wins: 0, losses: 1 });
    expect(performance.opponents.every((row) => row.matchesPlayed === 1 && row.losses === 1)).toBe(
      true,
    );
    expect(await getPlayerRecentResults(harness.db, account.id)).toEqual([
      expect.objectContaining({
        matchId: "m1",
        result: "loss",
        formattedScore: "5-7, 4-6",
      }),
    ]);

    await recordOutcome(harness, pool.league.id, pool.seasonId, "m1", "incomplete", null);
    performance = await getPlayerPerformance(harness.db, account.id);
    expect(performance.totals).toMatchObject({ matchesPlayed: 0, wins: 0, losses: 0 });
    expect(performance.partners).toEqual([]);
    expect(performance.opponents).toEqual([]);
    expect(performance.leagues).toEqual([]);
    expect(await getPlayerRecentResults(harness.db, account.id)).toEqual([]);

    await recordOutcome(harness, pool.league.id, pool.seasonId, "m1", "walkover", "a");
    performance = await getPlayerPerformance(harness.db, account.id);
    expect(performance.totals).toMatchObject({ matchesPlayed: 0, wins: 0, losses: 0 });
    expect(await getPlayerRecentResults(harness.db, account.id)).toEqual([]);

    await recordCompleted(harness, pool.league.id, pool.seasonId, "m1", "a");
    await harness.clearMatchResult(pool.league.id, pool.seasonId, "m1");
    performance = await getPlayerPerformance(harness.db, account.id);
    expect(performance.totals.matchesPlayed).toBe(0);
  });

  it("keeps historical access after leaving while linked, isolates accounts, and follows unlink", async () => {
    const harness = makeHarness();
    const { organizer } = await harness.signUp({
      name: "Claire Vance",
      email: "claire@club.org",
      password: "topspin-lob-99",
    });
    const { account } = await harness.createVisitor().signUpPlayer({
      name: "Riley Owner",
      email: "riley.owner@example.org",
      password: "baseline-volley-88",
      adultConfirmed: true,
    });
    const { account: otherAccount } = await harness.createVisitor().signUpPlayer({
      name: "Other Account",
      email: "other.account@example.org",
      password: "baseline-volley-88",
      adultConfirmed: true,
    });

    const pool = await createCompetition(harness, "History Pool", "pool", "singles");
    const owner = (
      await harness.createPlayer(pool.league.id, {
        name: "Riley Owner",
        email: "riley.history@example.org",
        preferredChannel: "email",
      })
    ).id;
    const opponent = (
      await harness.createPlayer(pool.league.id, {
        name: "Alex One",
        email: "alex.history@example.org",
        preferredChannel: "email",
      })
    ).id;
    await linkPlayer(harness, organizer.id, pool.league.id, owner, account.id);
    await harness.enrollPoolPlayers(pool.league.id, pool.seasonId, [owner, opponent]);
    seedMatch(harness, {
      leagueId: pool.league.id,
      seasonId: pool.seasonId,
      format: "pool",
      matchId: "hist-1",
      date: "2026-05-15",
      sides: { a: [{ playerId: owner }], b: [{ playerId: opponent }] },
    });
    await recordCompleted(harness, pool.league.id, pool.seasonId, "hist-1", "a");

    await harness.removePoolPlayer(pool.league.id, pool.seasonId, owner);
    await harness.setPlayerActive(pool.league.id, owner, false);

    expect((await listLinkedPlayers(harness.db, account.id)).map((row) => row.playerId)).toEqual([
      owner,
    ]);
    expect((await getPlayerPerformance(harness.db, account.id)).totals).toMatchObject({
      matchesPlayed: 1,
      wins: 1,
      losses: 0,
    });
    expect(await getPlayerRecentResults(harness.db, account.id)).toHaveLength(1);
    expect((await getPlayerPerformance(harness.db, otherAccount.id)).totals.matchesPlayed).toBe(0);
    expect(await getPlayerRecentResults(harness.db, otherAccount.id)).toEqual([]);

    const sample = harness.db.select().from(matchResult).get();
    if (!sample) {
      throw new Error("Expected a recorded result");
    }
    harness.db.transaction(() => {
      for (let index = 0; index < 1000; index++) {
        const matchId = `archive-${index}`;
        seedMatch(harness, {
          leagueId: pool.league.id,
          seasonId: pool.seasonId,
          format: "pool",
          matchId,
          date: new Date(Date.UTC(2020, 0, index + 1)).toISOString().slice(0, 10),
          sides: { a: [{ playerId: owner }], b: [{ playerId: opponent }] },
        });
        harness.db
          .insert(matchResult)
          .values({ ...sample, id: `score-${index}`, matchId, leagueDayId: `day-${matchId}` })
          .run();
      }
    });
    const archive = await getPlayerPerformance(harness.db, account.id, `season:${pool.seasonId}`);
    expect(archive.totals.matchesPlayed).toBe(1001);
    expect(archive.opponents[0]?.matchesPlayed).toBe(1001);
    expect(await getPlayerRecentResults(harness.db, account.id)).toHaveLength(5);
    await unlinkPlayer(harness.db, harness.clock, account.id, owner);
    expect(await listLinkedPlayers(harness.db, account.id)).toEqual([]);
    const afterUnlink = await getPlayerPerformance(harness.db, account.id);
    expect(afterUnlink.totals).toMatchObject({ matchesPlayed: 0, wins: 0, losses: 0 });
    expect(afterUnlink.partners).toEqual([]);
    expect(afterUnlink.opponents).toEqual([]);
    expect(afterUnlink.leagues).toEqual([]);
    expect(await getPlayerRecentResults(harness.db, account.id)).toEqual([]);
  });

  it("returns empty history for an account with no links or a linked record with no completed matches", async () => {
    const harness = makeHarness();
    const { organizer } = await harness.signUp({
      name: "Claire Vance",
      email: "claire@club.org",
      password: "topspin-lob-99",
    });
    const { account } = await harness.createVisitor().signUpPlayer({
      name: "New Player",
      email: "new.player@example.org",
      password: "baseline-volley-88",
      adultConfirmed: true,
    });

    expect(await getPlayerPerformance(harness.db, account.id)).toEqual({
      totals: {
        matchesPlayed: 0,
        wins: 0,
        losses: 0,
        winPct: 0,
        currentStreak: null,
        longestWinStreak: 0,
        longestLossStreak: 0,
        subAppearances: 0,
      },
      partners: [],
      opponents: [],
      leagues: [],
    });
    expect(await getPlayerRecentResults(harness.db, account.id)).toEqual([]);

    const pool = await createCompetition(harness, "Empty Pool", "pool", "singles");
    const owner = (
      await harness.createPlayer(pool.league.id, {
        name: "New Player",
        email: "new.player.record@example.org",
        preferredChannel: "email",
      })
    ).id;
    await linkPlayer(harness, organizer.id, pool.league.id, owner, account.id);
    const linked = await getPlayerPerformance(harness.db, account.id);
    expect(linked.totals.matchesPlayed).toBe(0);
    expect(linked.leagues).toEqual([]);
    expect(await getPlayerRecentResults(harness.db, account.id)).toEqual([]);
  });

  it("formats recent result scores from the logged-in player's perspective for Side A and Side B wins and losses", async () => {
    // Unit coverage across 2-set, tiebreak, 3-set super-tiebreak, pro-set, and empty scores.
    expect(
      formatScoreForSide(
        [
          { sideAGames: 6, sideBGames: 4 },
          { sideAGames: 6, sideBGames: 3 },
        ],
        "a",
        "a",
      ),
    ).toBe("6-4, 6-3");
    expect(
      formatScoreForSide(
        [
          { sideAGames: 4, sideBGames: 6 },
          { sideAGames: 3, sideBGames: 6 },
        ],
        "a",
        "b",
      ),
    ).toBe("4-6, 3-6");
    expect(
      formatScoreForSide(
        [
          { sideAGames: 4, sideBGames: 6 },
          { sideAGames: 3, sideBGames: 6 },
        ],
        "b",
        "b",
      ),
    ).toBe("6-4, 6-3");
    expect(
      formatScoreForSide(
        [
          { sideAGames: 6, sideBGames: 4 },
          { sideAGames: 6, sideBGames: 3 },
        ],
        "b",
        "a",
      ),
    ).toBe("4-6, 3-6");
    expect(
      formatScoreForSide(
        [
          { sideAGames: 6, sideBGames: 7 },
          { sideAGames: 7, sideBGames: 6 },
          { sideAGames: 8, sideBGames: 10 },
        ],
        "b",
        "b",
      ),
    ).toBe("7-6, 6-7, 10-8");
    expect(
      formatScoreForSide(
        [
          { sideAGames: 6, sideBGames: 7 },
          { sideAGames: 7, sideBGames: 6 },
          { sideAGames: 8, sideBGames: 10 },
        ],
        "a",
        "b",
      ),
    ).toBe("6-7, 7-6, 8-10");
    expect(formatScoreForSide([{ sideAGames: 8, sideBGames: 6 }], "b", "a")).toBe("6-8");
    expect(formatScoreForSide([], "b", "b")).toBe("Completed");

    const harness = makeHarness();
    const { organizer } = await harness.signUp({
      name: "Claire Vance",
      email: "claire@club.org",
      password: "topspin-lob-99",
    });
    const { account } = await harness.createVisitor().signUpPlayer({
      name: "Riley Owner",
      email: "riley.perspective@example.org",
      password: "baseline-volley-88",
      adultConfirmed: true,
    });
    const pool = await createCompetition(harness, "Perspective Pool", "pool", "singles");
    const owner = (
      await harness.createPlayer(pool.league.id, {
        name: "Riley Owner",
        email: "riley.p@example.org",
        preferredChannel: "email",
      })
    ).id;
    const opponent = (
      await harness.createPlayer(pool.league.id, {
        name: "Morgan Rival",
        email: "morgan.r@example.org",
        preferredChannel: "email",
      })
    ).id;
    await linkPlayer(harness, organizer.id, pool.league.id, owner, account.id);

    // Side A win
    seedMatch(harness, {
      leagueId: pool.league.id,
      seasonId: pool.seasonId,
      format: "pool",
      matchId: "side-a-win",
      date: "2026-05-05",
      sides: { a: [{ playerId: owner }], b: [{ playerId: opponent }] },
    });
    await recordCompleted(harness, pool.league.id, pool.seasonId, "side-a-win", "a", [
      { sideAGames: 6, sideBGames: 4 },
      { sideAGames: 7, sideBGames: 5 },
    ]);

    // Side A loss
    seedMatch(harness, {
      leagueId: pool.league.id,
      seasonId: pool.seasonId,
      format: "pool",
      matchId: "side-a-loss",
      date: "2026-05-12",
      sides: { a: [{ playerId: owner }], b: [{ playerId: opponent }] },
    });
    await recordCompleted(harness, pool.league.id, pool.seasonId, "side-a-loss", "b", [
      { sideAGames: 4, sideBGames: 6 },
      { sideAGames: 3, sideBGames: 6 },
    ]);

    // Side B win (3-set with 10-pt super-tiebreak)
    seedMatch(harness, {
      leagueId: pool.league.id,
      seasonId: pool.seasonId,
      format: "pool",
      matchId: "side-b-win",
      date: "2026-05-19",
      sides: { a: [{ playerId: opponent }], b: [{ playerId: owner }] },
    });
    await recordCompleted(harness, pool.league.id, pool.seasonId, "side-b-win", "b", [
      { sideAGames: 6, sideBGames: 4 },
      { sideAGames: 6, sideBGames: 7 },
      { sideAGames: 7, sideBGames: 10 },
    ]);

    // Side B loss (pro-set)
    seedMatch(harness, {
      leagueId: pool.league.id,
      seasonId: pool.seasonId,
      format: "pool",
      matchId: "side-b-loss",
      date: "2026-05-26",
      sides: { a: [{ playerId: opponent }], b: [{ playerId: owner }] },
    });
    await recordCompleted(harness, pool.league.id, pool.seasonId, "side-b-loss", "a", [
      { sideAGames: 8, sideBGames: 5 },
    ]);

    const recent = await getPlayerRecentResults(harness.db, account.id);
    expect(
      recent.map((row) => ({
        matchId: row.matchId,
        result: row.result,
        formattedScore: row.formattedScore,
      })),
    ).toEqual([
      { matchId: "side-b-loss", result: "loss", formattedScore: "5-8" },
      { matchId: "side-b-win", result: "win", formattedScore: "4-6, 7-6, 10-7" },
      { matchId: "side-a-loss", result: "loss", formattedScore: "4-6, 3-6" },
      { matchId: "side-a-win", result: "win", formattedScore: "6-4, 7-5" },
    ]);
  });
});
