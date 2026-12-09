import fc from "fast-check";
import { describe, expect, it } from "vite-plus/test";
import type { AutoSuggestCandidatePlayer, AutoSuggestTeamMatchSpec } from "./auto-suggest.ts";
import {
  generateAutoSuggestPoolLineup,
  generateAutoSuggestTeamLineup,
  makePlayerPairKey,
} from "./auto-suggest.ts";

function compareExpectedPoolPriority(
  a: AutoSuggestCandidatePlayer,
  b: AutoSuggestCandidatePlayer,
): number {
  if (a.matchesPlayed !== b.matchesPlayed) {
    return a.matchesPlayed - b.matchesPlayed;
  }
  if (a.hadByeOnPreviousDay !== b.hadByeOnPreviousDay) {
    return a.hadByeOnPreviousDay ? -1 : 1;
  }
  if (a.totalByes !== b.totalByes) {
    return b.totalByes - a.totalByes;
  }
  if (a.lastByeDate !== b.lastByeDate) {
    if (a.lastByeDate === null) {
      return 1;
    }
    if (b.lastByeDate === null) {
      return -1;
    }
    return b.lastByeDate.localeCompare(a.lastByeDate);
  }
  const nameCmp = a.name.localeCompare(b.name, "en-US", {
    numeric: true,
    sensitivity: "base",
  });
  if (nameCmp !== 0) {
    return nameCmp;
  }
  return a.playerId.localeCompare(b.playerId, "en-US");
}

function shuffleWithSeed<T>(
  items: ReadonlyArray<T>,
  permutationValues: ReadonlyArray<number>,
): Array<T> {
  return items
    .map((item, idx) => ({ item, weight: permutationValues[idx] ?? idx }))
    .sort((a, b) => a.weight - b.weight)
    .map((entry) => entry.item);
}

const poolScenarioArb = fc.record({
  discipline: fc.constantFrom<"singles" | "doubles">("singles", "doubles"),
  courtCount: fc.integer({ min: 0, max: 6 }),
  players: fc.array(
    fc.record({
      nameSuffix: fc.integer({ min: 1, max: 40 }),
      matchesPlayed: fc.integer({ min: 0, max: 12 }),
      hadByeOnPreviousDay: fc.boolean(),
      totalByes: fc.integer({ min: 0, max: 6 }),
      lastByeDate: fc.constantFrom<string | null>(null, "2026-05-01", "2026-05-08", "2026-05-15"),
      skillLabel: fc.constantFrom<string | null>(null, "3.5", "4.0", "4.5"),
    }),
    { minLength: 0, maxLength: 18 },
  ),
  pairRepeats: fc.array(
    fc.record({
      a: fc.integer({ min: 0, max: 17 }),
      b: fc.integer({ min: 0, max: 17 }),
      partnerCount: fc.integer({ min: 0, max: 5 }),
      opponentCount: fc.integer({ min: 0, max: 5 }),
    }),
    { maxLength: 20 },
  ),
  shuffleWeights: fc.array(fc.integer({ min: 0, max: 100_000 }), { minLength: 18, maxLength: 18 }),
});

const teamScenarioArb = fc.record({
  discipline: fc.constantFrom<"singles" | "doubles">("singles", "doubles"),
  linesPerMatch: fc.integer({ min: 1, max: 4 }),
  teamMatchCount: fc.integer({ min: 1, max: 3 }),
  rosterSpecs: fc.array(
    fc.record({
      sideAssignment: fc.integer({ min: 0, max: 5 }),
      matchesPlayed: fc.integer({ min: 0, max: 10 }),
      skillLabel: fc.constantFrom<string | null>(
        null,
        "3.0",
        "3.5+",
        "4.0-",
        "4.0-4.5",
        "Intermediate",
      ),
    }),
    { minLength: 0, maxLength: 30 },
  ),
  shuffleWeights: fc.array(fc.integer({ min: 0, max: 100_000 }), { minLength: 30, maxLength: 30 }),
});

describe("auto-suggest property invariants", () => {
  it("maintains partition, capacity, priority fairness, and permutation invariance for Pool Lineups", () => {
    fc.assert(
      fc.property(poolScenarioArb, (scenario) => {
        const players: Array<AutoSuggestCandidatePlayer> = scenario.players.map((p, idx) => ({
          playerId: `player-${idx + 1}`,
          name: `Player ${p.nameSuffix}`,
          skillLabel: p.skillLabel,
          teamId: null,
          matchesPlayed: p.matchesPlayed,
          hadByeOnPreviousDay: p.hadByeOnPreviousDay,
          totalByes: p.totalByes,
          lastByeDate: p.lastByeDate,
        }));

        const courtSlots = Array.from({ length: scenario.courtCount }, (_, idx) => ({
          court: `Court ${idx + 1}`,
          startTime: "18:30",
        }));

        const partnerCounts = new Map<string, number>();
        const opponentCounts = new Map<string, number>();
        for (const repeat of scenario.pairRepeats) {
          const pA = players[repeat.a];
          const pB = players[repeat.b];
          if (!pA || !pB || pA.playerId === pB.playerId) {
            continue;
          }
          const key = makePlayerPairKey(pA.playerId, pB.playerId);
          partnerCounts.set(key, repeat.partnerCount);
          opponentCounts.set(key, repeat.opponentCount);
        }

        const result = generateAutoSuggestPoolLineup({
          discipline: scenario.discipline,
          courtSlots,
          yesPlayers: players,
          partnerCounts,
          opponentCounts,
        });

        const slotsPerSide = scenario.discipline === "singles" ? 1 : 2;
        const playersPerMatch = slotsPerSide * 2;
        const expectedFullMatches = Math.min(
          courtSlots.length,
          Math.floor(players.length / playersPerMatch),
        );

        expect(result.poolMatches).toHaveLength(courtSlots.length);

        const scheduledIds: Array<string> = [];
        for (let idx = 0; idx < result.poolMatches.length; idx += 1) {
          const match = result.poolMatches[idx];
          expect(match).toBeDefined();
          if (!match) {
            continue;
          }
          expect(match.sideAPlayerIds).toHaveLength(slotsPerSide);
          expect(match.sideBPlayerIds).toHaveLength(slotsPerSide);

          const matchPlayers = [...match.sideAPlayerIds, ...match.sideBPlayerIds];
          if (idx < expectedFullMatches) {
            expect(matchPlayers.every((id) => id !== null)).toBe(true);
            for (const id of matchPlayers) {
              if (id !== null) {
                scheduledIds.push(id);
              }
            }
          } else {
            expect(matchPlayers.every((id) => id === null)).toBe(true);
          }
        }

        const allCombined = [...scheduledIds, ...result.poolByePlayerIds];
        expect(new Set(allCombined).size).toBe(players.length);
        expect(allCombined).toHaveLength(players.length);
        expect(new Set(players.map((p) => p.playerId))).toEqual(new Set(allCombined));

        const playerById = new Map(players.map((p) => [p.playerId, p]));
        for (const sId of scheduledIds) {
          const sPlayer = playerById.get(sId);
          expect(sPlayer).toBeDefined();
          if (!sPlayer) {
            continue;
          }
          for (const byeId of result.poolByePlayerIds) {
            const bPlayer = playerById.get(byeId);
            expect(bPlayer).toBeDefined();
            if (bPlayer) {
              expect(compareExpectedPoolPriority(sPlayer, bPlayer)).toBeLessThan(0);
            }
          }
        }

        const shuffledPlayers = shuffleWithSeed(players, scenario.shuffleWeights);
        const shuffledResult = generateAutoSuggestPoolLineup({
          discipline: scenario.discipline,
          courtSlots,
          yesPlayers: shuffledPlayers,
          partnerCounts,
          opponentCounts,
        });
        expect(shuffledResult).toEqual(result);
      }),
      { numRuns: 100 },
    );
  });

  it("assigns valid disjoint team members per line and stays deterministic under input shuffling", () => {
    fc.assert(
      fc.property(teamScenarioArb, (scenario) => {
        const teamMatches: Array<AutoSuggestTeamMatchSpec> = Array.from(
          { length: scenario.teamMatchCount },
          (_, idx) => ({
            teamMatchId: `tm-${idx + 1}`,
            teamAId: `team-${idx * 2 + 1}`,
            teamBId: `team-${idx * 2 + 2}`,
            existingLines: Array.from({ length: scenario.linesPerMatch }, (_, lineIdx) => ({
              lineNumber: lineIdx + 1,
              court: `Court ${idx * scenario.linesPerMatch + lineIdx + 1}`,
              startTime: "19:00",
            })),
          }),
        );

        const activeTeamCount = scenario.teamMatchCount * 2;
        const yesPlayers: Array<AutoSuggestCandidatePlayer> = scenario.rosterSpecs.map(
          (spec, idx) => ({
            playerId: `tp-${idx + 1}`,
            name: `TeamPlayer ${idx + 1}`,
            skillLabel: spec.skillLabel,
            teamId: `team-${(spec.sideAssignment % activeTeamCount) + 1}`,
            matchesPlayed: spec.matchesPlayed,
            hadByeOnPreviousDay: false,
            totalByes: 0,
            lastByeDate: null,
          }),
        );

        const lines = generateAutoSuggestTeamLineup({
          discipline: scenario.discipline,
          linesPerMatch: scenario.linesPerMatch,
          teamMatches,
          yesPlayers,
        });

        const slotsPerSide = scenario.discipline === "singles" ? 1 : 2;
        expect(lines).toHaveLength(scenario.teamMatchCount * scenario.linesPerMatch);

        const teamMatchById = new Map(teamMatches.map((tm) => [tm.teamMatchId, tm]));
        const playerById = new Map(yesPlayers.map((p) => [p.playerId, p]));
        const seenPlayers = new Set<string>();
        const selectedByTeam = new Map<string, Set<string>>();

        for (const line of lines) {
          const tm = teamMatchById.get(line.teamMatchId);
          expect(tm).toBeDefined();
          if (!tm) {
            continue;
          }

          expect(line.sideAPlayerIds).toHaveLength(slotsPerSide);
          expect(line.sideBPlayerIds).toHaveLength(slotsPerSide);

          for (const id of line.sideAPlayerIds) {
            if (id === null) {
              continue;
            }
            expect(seenPlayers.has(id)).toBe(false);
            seenPlayers.add(id);
            expect(playerById.get(id)?.teamId).toBe(tm.teamAId);
            const set = selectedByTeam.get(tm.teamAId) ?? new Set<string>();
            set.add(id);
            selectedByTeam.set(tm.teamAId, set);
          }

          for (const id of line.sideBPlayerIds) {
            if (id === null) {
              continue;
            }
            expect(seenPlayers.has(id)).toBe(false);
            seenPlayers.add(id);
            expect(playerById.get(id)?.teamId).toBe(tm.teamBId);
            const set = selectedByTeam.get(tm.teamBId) ?? new Set<string>();
            set.add(id);
            selectedByTeam.set(tm.teamBId, set);
          }
        }

        for (const tm of teamMatches) {
          for (const teamId of [tm.teamAId, tm.teamBId]) {
            const roster = yesPlayers.filter((p) => p.teamId === teamId);
            const selected = selectedByTeam.get(teamId) ?? new Set<string>();
            let maxSelectedPlayed = -1;
            let minUnselectedPlayed = Number.POSITIVE_INFINITY;
            for (const p of roster) {
              if (selected.has(p.playerId)) {
                if (p.matchesPlayed > maxSelectedPlayed) {
                  maxSelectedPlayed = p.matchesPlayed;
                }
              } else if (p.matchesPlayed < minUnselectedPlayed) {
                minUnselectedPlayed = p.matchesPlayed;
              }
            }
            expect(maxSelectedPlayed).toBeLessThanOrEqual(minUnselectedPlayed);
          }
        }

        const shuffledPlayers = shuffleWithSeed(yesPlayers, scenario.shuffleWeights);
        const shuffledLines = generateAutoSuggestTeamLineup({
          discipline: scenario.discipline,
          linesPerMatch: scenario.linesPerMatch,
          teamMatches,
          yesPlayers: shuffledPlayers,
        });
        expect(shuffledLines).toEqual(lines);
      }),
      { numRuns: 100 },
    );
  });
});
