import fc from "fast-check";
import { describe, expect, it } from "vite-plus/test";
import { generateRoundRobinSchedule } from "./round-robin.ts";

function makeIds(prefix: string, count: number): Array<string> {
  return Array.from({ length: count }, (_, idx) => `${prefix}-${idx + 1}`);
}

function pairKey(a: string, b: string): string {
  return a < b ? `${a}:${b}` : `${b}:${a}`;
}

describe("generateRoundRobinSchedule property invariants", () => {
  it("keeps every team disjoint per day and pairs every valid match without self-play", () => {
    fc.assert(
      fc.property(
        fc.integer({ min: 2, max: 14 }),
        fc.integer({ min: 1, max: 20 }),
        (teamCount, dayCount) => {
          const teamIds = makeIds("team", teamCount);
          const dayIds = makeIds("day", dayCount);
          const schedule = generateRoundRobinSchedule(teamIds, dayIds);

          expect(schedule).toHaveLength(dayCount);
          expect(schedule.map((d) => d.leagueDayId)).toEqual(dayIds);

          const isEven = teamCount % 2 === 0;
          const expectedMatchesPerDay = Math.floor(teamCount / 2);

          for (const day of schedule) {
            expect(day.matches).toHaveLength(expectedMatchesPerDay);
            if (isEven) {
              expect(day.byeTeamId).toBeNull();
            } else {
              expect(day.byeTeamId).not.toBeNull();
              expect(teamIds).toContain(day.byeTeamId);
            }

            const activeTeams = new Set<string>();
            if (day.byeTeamId) {
              activeTeams.add(day.byeTeamId);
            }

            for (const match of day.matches) {
              expect(match.teamAId).not.toBe(match.teamBId);
              expect(teamIds).toContain(match.teamAId);
              expect(teamIds).toContain(match.teamBId);
              expect(activeTeams.has(match.teamAId)).toBe(false);
              expect(activeTeams.has(match.teamBId)).toBe(false);
              activeTeams.add(match.teamAId);
              activeTeams.add(match.teamBId);
            }

            expect(activeTeams.size).toBe(teamCount);
          }
        },
      ),
      { numRuns: 100 },
    );
  });

  it("pairs every unique team combination exactly once in a complete cycle and balances byes within 1", () => {
    fc.assert(
      fc.property(
        fc.integer({ min: 2, max: 12 }),
        fc.integer({ min: 1, max: 24 }),
        (teamCount, dayCount) => {
          const teamIds = makeIds("team", teamCount);
          const roundsPerCycle = teamCount % 2 === 0 ? teamCount - 1 : teamCount;
          const singleCycleDays = makeIds("cycle", roundsPerCycle);
          const cycleSchedule = generateRoundRobinSchedule(teamIds, singleCycleDays);

          const seenPairs = new Set<string>();
          const cycleByeCounts = new Map<string, number>(teamIds.map((id) => [id, 0]));

          for (const day of cycleSchedule) {
            if (day.byeTeamId) {
              cycleByeCounts.set(day.byeTeamId, (cycleByeCounts.get(day.byeTeamId) ?? 0) + 1);
            }
            for (const match of day.matches) {
              const key = pairKey(match.teamAId, match.teamBId);
              expect(seenPairs.has(key)).toBe(false);
              seenPairs.add(key);
            }
          }

          expect(seenPairs.size).toBe((teamCount * (teamCount - 1)) / 2);
          if (teamCount % 2 === 1) {
            for (const id of teamIds) {
              expect(cycleByeCounts.get(id)).toBe(1);
            }
          }

          const arbitraryDays = makeIds("day", dayCount);
          const arbitrarySchedule = generateRoundRobinSchedule(teamIds, arbitraryDays);
          const byeCounts = new Map<string, number>(teamIds.map((id) => [id, 0]));
          for (const day of arbitrarySchedule) {
            if (day.byeTeamId) {
              byeCounts.set(day.byeTeamId, (byeCounts.get(day.byeTeamId) ?? 0) + 1);
            }
          }
          const counts = Array.from(byeCounts.values());
          expect(Math.max(...counts) - Math.min(...counts)).toBeLessThanOrEqual(1);
        },
      ),
      { numRuns: 100 },
    );
  });

  it("is deterministic across repeated invocations and returns empty on degenerate inputs", () => {
    fc.assert(
      fc.property(
        fc.integer({ min: 0, max: 10 }),
        fc.integer({ min: 0, max: 10 }),
        (teamCount, dayCount) => {
          const teamIds = makeIds("team", teamCount);
          const dayIds = makeIds("day", dayCount);

          const first = generateRoundRobinSchedule(teamIds, dayIds);
          const second = generateRoundRobinSchedule(teamIds, dayIds);
          expect(first).toEqual(second);

          if (teamCount < 2 || dayCount === 0) {
            expect(first).toEqual([]);
          }
        },
      ),
      { numRuns: 100 },
    );
  });
});
