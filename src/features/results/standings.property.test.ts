import fc from "fast-check";
import { describe, expect, it } from "vite-plus/test";
import type { MatchOutcome, MatchSetScore, MatchSide, TeamStandingsMode } from "#/server/schema.ts";
import { deriveWinnerSideFromSets } from "./results.schema.ts";
import type { StandingsMatchResultRecord } from "./standings.ts";
import { calculatePoolStandings, calculateTeamStandings } from "./standings.ts";

function shuffleArray<T>(items: ReadonlyArray<T>, weights: ReadonlyArray<number>): Array<T> {
  return items
    .map((item, idx) => ({ item, w: weights[idx] ?? idx }))
    .sort((a, b) => a.w - b.w)
    .map((entry) => entry.item);
}

const setScoreArb: fc.Arbitrary<MatchSetScore> = fc.record({
  sideAGames: fc.integer({ min: 0, max: 10 }),
  sideBGames: fc.integer({ min: 0, max: 10 }),
});

const matchOutcomeArb = fc.constantFrom<MatchOutcome>("completed", "walkover", "incomplete");
const matchSideArb = fc.constantFrom<MatchSide>("a", "b");

const teamStandingsScenarioArb = fc.record({
  mode: fc.constantFrom<TeamStandingsMode>("team_match_wins", "total_line_wins"),
  teamCount: fc.integer({ min: 2, max: 6 }),
  linesPerMatch: fc.integer({ min: 1, max: 4 }),
  teamMatches: fc.array(
    fc.record({
      aIndex: fc.integer({ min: 0, max: 5 }),
      bIndex: fc.integer({ min: 0, max: 5 }),
      lineOutcomes: fc.array(
        fc.record({
          hasResult: fc.boolean(),
          outcome: matchOutcomeArb,
          winnerSide: fc.option(matchSideArb, { nil: null }),
          sets: fc.array(setScoreArb, { maxLength: 3 }),
        }),
        { minLength: 4, maxLength: 4 },
      ),
    }),
    { maxLength: 10 },
  ),
  shuffleWeights: fc.array(fc.integer({ min: 0, max: 100_000 }), { minLength: 40, maxLength: 40 }),
});

const poolStandingsScenarioArb = fc.record({
  regularCount: fc.integer({ min: 2, max: 10 }),
  subCount: fc.integer({ min: 0, max: 3 }),
  onlyRegulars: fc.boolean(),
  matches: fc.array(
    fc.record({
      sideAIndices: fc.array(fc.integer({ min: 0, max: 12 }), { minLength: 1, maxLength: 2 }),
      sideBIndices: fc.array(fc.integer({ min: 0, max: 12 }), { minLength: 1, maxLength: 2 }),
      hasResult: fc.boolean(),
      outcome: matchOutcomeArb,
      winnerSide: fc.option(matchSideArb, { nil: null }),
      sets: fc.array(setScoreArb, { maxLength: 3 }),
    }),
    { maxLength: 16 },
  ),
  shuffleWeights: fc.array(fc.integer({ min: 0, max: 100_000 }), { minLength: 40, maxLength: 40 }),
});

describe("standings & score math property invariants", () => {
  it("maintains symmetry when swapping Side A and Side B set scores", () => {
    fc.assert(
      fc.property(fc.array(setScoreArb, { minLength: 0, maxLength: 3 }), (sets) => {
        const winner = deriveWinnerSideFromSets(sets);
        const swapped = sets.map((s) => ({
          sideAGames: s.sideBGames,
          sideBGames: s.sideAGames,
        }));
        const swappedWinner = deriveWinnerSideFromSets(swapped);

        if (winner === "a") {
          expect(swappedWinner).toBe("b");
        } else if (winner === "b") {
          expect(swappedWinner).toBe("a");
        } else {
          expect(swappedWinner).toBeNull();
        }
      }),
      { numRuns: 100 },
    );
  });

  it("satisfies zero-sum conservation, competition ranking, and order invariance for Team standings", () => {
    fc.assert(
      fc.property(teamStandingsScenarioArb, (scenario) => {
        const teams = Array.from({ length: scenario.teamCount }, (_, idx) => ({
          id: `team-${idx + 1}`,
          name: `Team ${String.fromCharCode(65 + idx)}`,
        }));

        const teamMatches: Array<{ id: string; teamAId: string; teamBId: string }> = [];
        const lineMatches: Array<{ id: string; teamMatchId: string | null }> = [];
        const resultsByMatchId = new Map<string, StandingsMatchResultRecord>();

        for (let tmIdx = 0; tmIdx < scenario.teamMatches.length; tmIdx += 1) {
          const spec = scenario.teamMatches[tmIdx];
          if (!spec) {
            continue;
          }
          const teamA = teams[spec.aIndex % scenario.teamCount];
          let teamBIdx = spec.bIndex % scenario.teamCount;
          if (teamBIdx === spec.aIndex % scenario.teamCount) {
            teamBIdx = (teamBIdx + 1) % scenario.teamCount;
          }
          const teamB = teams[teamBIdx];
          if (!teamA || !teamB) {
            continue;
          }

          const tmId = `tm-${tmIdx + 1}`;
          teamMatches.push({ id: tmId, teamAId: teamA.id, teamBId: teamB.id });

          for (let lineIdx = 0; lineIdx < scenario.linesPerMatch; lineIdx += 1) {
            const matchId = `${tmId}-line-${lineIdx + 1}`;
            lineMatches.push({ id: matchId, teamMatchId: tmId });
            const lineOutcome = spec.lineOutcomes[lineIdx];
            if (lineOutcome?.hasResult) {
              resultsByMatchId.set(matchId, {
                matchId,
                outcome: lineOutcome.outcome,
                winnerSide: lineOutcome.winnerSide,
                sets: lineOutcome.sets,
              });
            }
          }
        }

        const standings = calculateTeamStandings({
          seasonId: "season-1",
          mode: scenario.mode,
          teams,
          teamMatches,
          lineMatches,
          resultsByMatchId,
        });

        expect(standings.rows).toHaveLength(teams.length);

        let sumTmWins = 0;
        let sumTmLosses = 0;
        let sumLineWins = 0;
        let sumLineLosses = 0;
        let sumSetsWon = 0;
        let sumSetsLost = 0;
        let sumGamesWon = 0;
        let sumGamesLost = 0;
        let sumSetDiff = 0;
        let sumGameDiff = 0;

        for (let i = 0; i < standings.rows.length; i += 1) {
          const row = standings.rows[i];
          expect(row).toBeDefined();
          if (!row) {
            continue;
          }

          expect(row.teamMatchPlayed).toBe(
            row.teamMatchWins + row.teamMatchLosses + row.teamMatchTies,
          );
          expect(row.winPct).toBeGreaterThanOrEqual(0);
          expect(row.winPct).toBeLessThanOrEqual(1);
          expect(row.setDiff).toBe(row.setsWon - row.setsLost);
          expect(row.gameDiff).toBe(row.gamesWon - row.gamesLost);
          expect(row.rank).toBeGreaterThanOrEqual(1);
          expect(row.rank).toBeLessThanOrEqual(i + 1);

          sumTmWins += row.teamMatchWins;
          sumTmLosses += row.teamMatchLosses;
          sumLineWins += row.lineWins;
          sumLineLosses += row.lineLosses;
          sumSetsWon += row.setsWon;
          sumSetsLost += row.setsLost;
          sumGamesWon += row.gamesWon;
          sumGamesLost += row.gamesLost;
          sumSetDiff += row.setDiff;
          sumGameDiff += row.gameDiff;

          if (i > 0) {
            const prev = standings.rows[i - 1];
            expect(prev).toBeDefined();
            if (prev) {
              const isTied =
                prev.teamMatchWins === row.teamMatchWins &&
                prev.lineWins === row.lineWins &&
                prev.setDiff === row.setDiff &&
                prev.gameDiff === row.gameDiff;
              if (isTied) {
                expect(row.rank).toBe(prev.rank);
              } else {
                expect(row.rank).toBe(i + 1);
              }
            }
          }
        }

        expect(sumTmWins).toBe(sumTmLosses);
        expect(sumLineWins).toBe(sumLineLosses);
        expect(sumLineWins).toBe(standings.completedMatchesCount);
        expect(sumSetsWon).toBe(sumSetsLost);
        expect(sumGamesWon).toBe(sumGamesLost);
        expect(sumSetDiff).toBe(0);
        expect(sumGameDiff).toBe(0);

        const reordered = calculateTeamStandings({
          seasonId: "season-1",
          mode: scenario.mode,
          teams,
          teamMatches: shuffleArray(teamMatches, scenario.shuffleWeights),
          lineMatches: shuffleArray(lineMatches, scenario.shuffleWeights),
          resultsByMatchId,
        });
        expect(reordered).toEqual(standings);
      }),
      { numRuns: 100 },
    );
  });

  it("excludes subs/guests, preserves bounds & competition ranks, and conserves regular-only Pool stats", () => {
    fc.assert(
      fc.property(poolStandingsScenarioArb, (scenario) => {
        const regulars = Array.from({ length: scenario.regularCount }, (_, idx) => ({
          playerId: `reg-${idx + 1}`,
          playerName: `Player ${String.fromCharCode(65 + idx)}`,
          skillLabel: "4.0",
          isSubList: false,
          isGuest: false,
        }));
        const subs = Array.from({ length: scenario.subCount }, (_, idx) => ({
          playerId: `sub-${idx + 1}`,
          playerName: `Sub ${idx + 1}`,
          skillLabel: "4.0",
          isSubList: idx % 2 === 0,
          isGuest: idx % 2 === 1,
        }));
        const allPlayers = [...regulars, ...subs];
        const candidatePool = scenario.onlyRegulars ? regulars : allPlayers;

        const matches: Array<{ id: string; teamMatchId: string | null }> = [];
        const slots: Array<{ matchId: string; playerId: string | null; side: MatchSide }> = [];
        const resultsByMatchId = new Map<string, StandingsMatchResultRecord>();

        for (let mIdx = 0; mIdx < scenario.matches.length; mIdx += 1) {
          const spec = scenario.matches[mIdx];
          if (!spec || candidatePool.length < 2) {
            continue;
          }
          const matchId = `pm-${mIdx + 1}`;
          matches.push({ id: matchId, teamMatchId: null });

          const usedInMatch = new Set<string>();
          const sideSize = scenario.onlyRegulars ? 1 : spec.sideAIndices.length;

          for (let sIdx = 0; sIdx < sideSize; sIdx += 1) {
            const p = candidatePool[(spec.sideAIndices[sIdx] ?? sIdx) % candidatePool.length];
            if (p && !usedInMatch.has(p.playerId)) {
              usedInMatch.add(p.playerId);
              slots.push({ matchId, playerId: p.playerId, side: "a" });
            }
          }

          const sideBCount = scenario.onlyRegulars ? 1 : spec.sideBIndices.length;
          for (let sIdx = 0; sIdx < sideBCount; sIdx += 1) {
            let pIdx = (spec.sideBIndices[sIdx] ?? sIdx + 1) % candidatePool.length;
            let attempts = 0;
            while (
              attempts < candidatePool.length &&
              usedInMatch.has(candidatePool[pIdx]?.playerId ?? "")
            ) {
              pIdx = (pIdx + 1) % candidatePool.length;
              attempts += 1;
            }
            const p = candidatePool[pIdx];
            if (p && !usedInMatch.has(p.playerId)) {
              usedInMatch.add(p.playerId);
              slots.push({ matchId, playerId: p.playerId, side: "b" });
            }
          }

          if (spec.hasResult) {
            resultsByMatchId.set(matchId, {
              matchId,
              outcome: spec.outcome,
              winnerSide: spec.winnerSide,
              sets: spec.sets,
            });
          }
        }

        const standings = calculatePoolStandings({
          seasonId: "season-pool",
          players: allPlayers,
          matches,
          slots,
          resultsByMatchId,
        });

        expect(standings.rows).toHaveLength(regulars.length);
        const subIds = new Set(subs.map((s) => s.playerId));

        let sumWins = 0;
        let sumLosses = 0;
        let sumGameDiff = 0;

        for (let i = 0; i < standings.rows.length; i += 1) {
          const row = standings.rows[i];
          expect(row).toBeDefined();
          if (!row) {
            continue;
          }

          expect(subIds.has(row.playerId)).toBe(false);
          expect(row.matchesPlayed).toBe(row.wins + row.losses);
          expect(row.winPct).toBeGreaterThanOrEqual(0);
          expect(row.winPct).toBeLessThanOrEqual(1);
          expect(row.gamesWonPct).toBeGreaterThanOrEqual(0);
          expect(row.gamesWonPct).toBeLessThanOrEqual(1);
          expect(row.gameDiff).toBe(row.gamesWon - row.gamesLost);
          expect(row.rank).toBeGreaterThanOrEqual(1);
          expect(row.rank).toBeLessThanOrEqual(i + 1);

          sumWins += row.wins;
          sumLosses += row.losses;
          sumGameDiff += row.gameDiff;

          if (i > 0) {
            const prev = standings.rows[i - 1];
            expect(prev).toBeDefined();
            if (prev) {
              const isTied =
                prev.wins === row.wins &&
                Math.abs(prev.gamesWonPct - row.gamesWonPct) <= 1e-9 &&
                Math.abs(prev.winPct - row.winPct) <= 1e-9;
              if (isTied) {
                expect(row.rank).toBe(prev.rank);
              } else {
                expect(row.rank).toBe(i + 1);
              }
            }
          }
        }

        if (scenario.onlyRegulars) {
          expect(sumWins).toBe(sumLosses);
          expect(sumWins).toBe(standings.completedMatchesCount);
          expect(sumGameDiff).toBe(0);
        }

        const reordered = calculatePoolStandings({
          seasonId: "season-pool",
          players: allPlayers,
          matches: shuffleArray(matches, scenario.shuffleWeights),
          slots: shuffleArray(slots, scenario.shuffleWeights),
          resultsByMatchId,
        });
        expect(reordered).toEqual(standings);
      }),
      { numRuns: 100 },
    );
  });
});
