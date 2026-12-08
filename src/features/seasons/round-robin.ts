export type GeneratedRoundRobinMatch = {
  teamAId: string;
  teamBId: string;
};

export type GeneratedRoundRobinDay = {
  leagueDayId: string;
  matches: Array<GeneratedRoundRobinMatch>;
  byeTeamId: string | null;
};

/**
 * Generates a deterministic circle-method round-robin Team Match schedule across
 * the given League Days. Odd team counts assign exactly one Bye per League Day
 * rotated evenly across Teams; seasons longer than one cycle repeat cleanly.
 */
export function generateRoundRobinSchedule(
  teamIds: ReadonlyArray<string>,
  leagueDayIds: ReadonlyArray<string>,
): Array<GeneratedRoundRobinDay> {
  if (teamIds.length < 2 || leagueDayIds.length === 0) {
    return [];
  }

  const ring: Array<string | null> = teamIds.length % 2 === 1 ? [...teamIds, null] : [...teamIds];
  const slotCount = ring.length;
  const roundsPerCycle = slotCount - 1;
  const anchor = ring[0] ?? null;
  const baseTail = ring.slice(1);

  const schedule: Array<GeneratedRoundRobinDay> = [];

  for (let dayIndex = 0; dayIndex < leagueDayIds.length; dayIndex += 1) {
    const leagueDayId = leagueDayIds[dayIndex];
    if (!leagueDayId) {
      continue;
    }

    const roundInCycle = dayIndex % roundsPerCycle;
    const cycleIndex = Math.floor(dayIndex / roundsPerCycle);

    // Rotate baseTail clockwise by `roundInCycle` positions.
    const rotatedTail: Array<string | null> = [];
    for (let i = 0; i < roundsPerCycle; i += 1) {
      const sourceIdx = (i - roundInCycle + roundsPerCycle) % roundsPerCycle;
      rotatedTail.push(baseTail[sourceIdx] ?? null);
    }

    const slots: Array<string | null> = [anchor, ...rotatedTail];
    const matches: Array<GeneratedRoundRobinMatch> = [];
    let byeTeamId: string | null = null;

    for (let i = 0; i < slotCount / 2; i += 1) {
      const left = slots[i] ?? null;
      const right = slots[slotCount - 1 - i] ?? null;

      if (left === null && right !== null) {
        byeTeamId = right;
      } else if (right === null && left !== null) {
        byeTeamId = left;
      } else if (left !== null && right !== null) {
        if (cycleIndex % 2 === 1) {
          matches.push({ teamAId: right, teamBId: left });
        } else {
          matches.push({ teamAId: left, teamBId: right });
        }
      }
    }

    schedule.push({
      leagueDayId,
      matches,
      byeTeamId,
    });
  }

  return schedule;
}
