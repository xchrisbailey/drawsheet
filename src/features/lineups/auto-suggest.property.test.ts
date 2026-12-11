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
  genderCategory: fc.constantFrom<"open" | "mens" | "womens" | "mixed">(
    "open",
    "mens",
    "womens",
    "mixed",
  ),
  courtCount: fc.integer({ min: 0, max: 6 }),
  players: fc.array(
    fc.record({
      nameSuffix: fc.integer({ min: 1, max: 40 }),
      gender: fc.constantFrom<"man" | "woman" | "not_set">("man", "woman", "not_set"),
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
  genderCategory: fc.constantFrom<"open" | "mens" | "womens" | "mixed">(
    "open",
    "mens",
    "womens",
    "mixed",
  ),
  linesPerMatch: fc.integer({ min: 1, max: 4 }),
  teamMatchCount: fc.integer({ min: 1, max: 3 }),
  rosterSpecs: fc.array(
    fc.record({
      sideAssignment: fc.integer({ min: 0, max: 5 }),
      gender: fc.constantFrom<"man" | "woman" | "not_set">("man", "woman", "not_set"),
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
          gender: p.gender,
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
          genderCategory: scenario.genderCategory,
          courtSlots,
          yesPlayers: players,
          partnerCounts,
          opponentCounts,
        });

        const slotsPerSide = scenario.discipline === "singles" ? 1 : 2;
        const playersPerMatch = slotsPerSide * 2;
        const isMixed = scenario.genderCategory === "mixed" && scenario.discipline === "doubles";
        const playerById = new Map(players.map((p) => [p.playerId, p]));
        const genderOf = (id: string) => playerById.get(id)?.gender ?? null;
        const isMixedSide = (ids: ReadonlyArray<string | null>) => {
          const genders = ids.flatMap((id) => (id === null ? [] : [genderOf(id)]));
          return genders.length === 2 && genders.includes("man") && genders.includes("woman");
        };

        expect(result.poolMatches).toHaveLength(courtSlots.length);

        const scheduledIds: Array<string> = [];
        let sawEmptyCourt = false;
        for (let idx = 0; idx < result.poolMatches.length; idx += 1) {
          const match = result.poolMatches[idx];
          expect(match).toBeDefined();
          if (!match) {
            continue;
          }
          expect(match.sideAPlayerIds).toHaveLength(slotsPerSide);
          expect(match.sideBPlayerIds).toHaveLength(slotsPerSide);

          const matchPlayers = [...match.sideAPlayerIds, ...match.sideBPlayerIds];
          if (matchPlayers.every((id) => id === null)) {
            sawEmptyCourt = true;
          } else {
            expect(sawEmptyCourt).toBe(false);
            for (const id of matchPlayers) {
              if (id !== null) {
                scheduledIds.push(id);
              }
            }
          }
        }

        if (isMixed) {
          const men = players.filter((p) => p.gender === "man");
          const women = players.filter((p) => p.gender === "woman");
          const notSet = players.filter((p) => p.gender === "not_set");
          const expectedMixed = Math.min(
            courtSlots.length,
            Math.floor(men.length / 2),
            Math.floor(women.length / 2),
          );

          let sameGenderMatches = 0;
          result.poolMatches.forEach((match, idx) => {
            const filled = [...match.sideAPlayerIds, ...match.sideBPlayerIds].every(
              (id) => id !== null,
            );
            if (!filled) {
              return;
            }
            // Not set Players are never placed in a Mixed draft.
            for (const id of [...match.sideAPlayerIds, ...match.sideBPlayerIds]) {
              expect(genderOf(id ?? "")).not.toBe("not_set");
            }
            const mixed = isMixedSide(match.sideAPlayerIds) && isMixedSide(match.sideBPlayerIds);
            // Mixed matches are filled first, up to the number the squad allows.
            expect(mixed).toBe(idx < expectedMixed);
            if (!mixed) {
              sameGenderMatches += 1;
            }
          });

          if (sameGenderMatches > 0) {
            // A same-gender court only appears when a further mixed match no longer fits.
            expect(
              courtSlots.length === expectedMixed ||
                men.length - expectedMixed * 2 < 2 ||
                women.length - expectedMixed * 2 < 2,
            ).toBe(true);
          }

          const activeIds = [...men, ...women].map((p) => p.playerId);
          const allCombined = [...scheduledIds, ...result.poolByePlayerIds];
          expect(new Set(allCombined)).toEqual(new Set(activeIds));
          expect(allCombined).toHaveLength(activeIds.length);
          expect(new Set(allCombined).size).toBe(allCombined.length);
          for (const p of notSet) {
            expect(allCombined).not.toContain(p.playerId);
          }

          // Bye rotation stays within each gender's existing priority order.
          for (const gender of ["man", "woman"] as const) {
            const placed = scheduledIds.flatMap((id) => {
              const p = playerById.get(id);
              return p?.gender === gender ? [p] : [];
            });
            const byes = result.poolByePlayerIds.flatMap((id) => {
              const p = playerById.get(id);
              return p?.gender === gender ? [p] : [];
            });
            for (const sPlayer of placed) {
              for (const bPlayer of byes) {
                expect(compareExpectedPoolPriority(sPlayer, bPlayer)).toBeLessThan(0);
              }
            }
          }
        } else {
          const expectedFullMatches = Math.min(
            courtSlots.length,
            Math.floor(players.length / playersPerMatch),
          );
          let filledMatches = 0;
          for (const match of result.poolMatches) {
            if ([...match.sideAPlayerIds, ...match.sideBPlayerIds].every((id) => id !== null)) {
              filledMatches += 1;
            }
          }
          expect(filledMatches).toBe(expectedFullMatches);

          const allCombined = [...scheduledIds, ...result.poolByePlayerIds];
          expect(new Set(allCombined).size).toBe(players.length);
          expect(allCombined).toHaveLength(players.length);
          expect(new Set(players.map((p) => p.playerId))).toEqual(new Set(allCombined));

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
        }

        const shuffledPlayers = shuffleWithSeed(players, scenario.shuffleWeights);
        const shuffledResult = generateAutoSuggestPoolLineup({
          discipline: scenario.discipline,
          genderCategory: scenario.genderCategory,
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
            gender: spec.gender,
            matchesPlayed: spec.matchesPlayed,
            hadByeOnPreviousDay: false,
            totalByes: 0,
            lastByeDate: null,
          }),
        );

        const lines = generateAutoSuggestTeamLineup({
          discipline: scenario.discipline,
          genderCategory: scenario.genderCategory,
          linesPerMatch: scenario.linesPerMatch,
          teamMatches,
          yesPlayers,
        });

        const slotsPerSide = scenario.discipline === "singles" ? 1 : 2;
        const isMixed = scenario.genderCategory === "mixed" && scenario.discipline === "doubles";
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

          if (isMixed) {
            // Every Line side is one Man and one Woman at most; Not set Players never appear.
            for (const side of [line.sideAPlayerIds, line.sideBPlayerIds]) {
              const genders = side.flatMap((id) =>
                id === null ? [] : [playerById.get(id)?.gender],
              );
              expect(genders).not.toContain("not_set");
              expect(genders.filter((g) => g === "man").length).toBeLessThanOrEqual(1);
              expect(genders.filter((g) => g === "woman").length).toBeLessThanOrEqual(1);
            }
          }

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
            const selected = selectedByTeam.get(teamId) ?? new Set<string>();
            // Mixed selects each gender separately, so fairness only compares within a gender.
            for (const gender of isMixed ? (["man", "woman"] as const) : ([null] as const)) {
              const roster = yesPlayers.filter(
                (p) => p.teamId === teamId && (gender === null || p.gender === gender),
              );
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
        }

        const shuffledPlayers = shuffleWithSeed(yesPlayers, scenario.shuffleWeights);
        const shuffledLines = generateAutoSuggestTeamLineup({
          discipline: scenario.discipline,
          genderCategory: scenario.genderCategory,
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
