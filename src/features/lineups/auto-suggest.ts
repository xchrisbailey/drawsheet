import type { CourtSlot, LeagueDiscipline } from "#/server/schema.ts";
import type { PoolMatchInput, TeamLineInput } from "./lineups.schema.ts";

export type AutoSuggestCandidatePlayer = {
  playerId: string;
  name: string;
  skillLabel: string | null;
  teamId: string | null;
  matchesPlayed: number;
  hadByeOnPreviousDay: boolean;
  totalByes: number;
  lastByeDate: string | null;
};

export type AutoSuggestPoolParams = {
  discipline: LeagueDiscipline;
  courtSlots: ReadonlyArray<CourtSlot>;
  yesPlayers: ReadonlyArray<AutoSuggestCandidatePlayer>;
  partnerCounts?: ReadonlyMap<string, number>;
  opponentCounts?: ReadonlyMap<string, number>;
};

export type AutoSuggestPoolResult = {
  poolMatches: Array<PoolMatchInput>;
  poolByePlayerIds: Array<string>;
};

export type AutoSuggestTeamMatchSpec = {
  teamMatchId: string;
  teamAId: string;
  teamBId: string;
  existingLines: ReadonlyArray<{
    lineNumber: number;
    court: string | null;
    startTime: string | null;
  }>;
};

export type AutoSuggestTeamParams = {
  discipline: LeagueDiscipline;
  linesPerMatch: number;
  teamMatches: ReadonlyArray<AutoSuggestTeamMatchSpec>;
  yesPlayers: ReadonlyArray<AutoSuggestCandidatePlayer>;
};

function compareNamesDeterministic(
  a: AutoSuggestCandidatePlayer,
  b: AutoSuggestCandidatePlayer,
): number {
  const nameCmp = a.name.localeCompare(b.name, "en-US", {
    numeric: true,
    sensitivity: "base",
  });
  if (nameCmp !== 0) {
    return nameCmp;
  }
  return a.playerId.localeCompare(b.playerId, "en-US");
}

function comparePoolPriority(a: AutoSuggestCandidatePlayer, b: AutoSuggestCandidatePlayer): number {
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
  return compareNamesDeterministic(a, b);
}

const PARTNER_WEIGHT = 10;
const OPPONENT_WEIGHT = 4;

export function makePlayerPairKey(a: string, b: string): string {
  return a < b ? `${a}:${b}` : `${b}:${a}`;
}

function triangularPenalty(count: number): number {
  return (count * (count + 1)) / 2;
}

type MatchAssignmentIndices = {
  sideA: Array<number>;
  sideB: Array<number>;
};

function computeSingleMatchCost(
  matchIndices: MatchAssignmentIndices,
  players: ReadonlyArray<AutoSuggestCandidatePlayer>,
  partnerCounts: ReadonlyMap<string, number>,
  opponentCounts: ReadonlyMap<string, number>,
): number {
  let cost = 0;

  if (matchIndices.sideA.length === 2) {
    const p1 = players[matchIndices.sideA[0]].playerId;
    const p2 = players[matchIndices.sideA[1]].playerId;
    cost += PARTNER_WEIGHT * triangularPenalty(partnerCounts.get(makePlayerPairKey(p1, p2)) ?? 0);
  }
  if (matchIndices.sideB.length === 2) {
    const p1 = players[matchIndices.sideB[0]].playerId;
    const p2 = players[matchIndices.sideB[1]].playerId;
    cost += PARTNER_WEIGHT * triangularPenalty(partnerCounts.get(makePlayerPairKey(p1, p2)) ?? 0);
  }

  for (const idxA of matchIndices.sideA) {
    const idA = players[idxA].playerId;
    for (const idxB of matchIndices.sideB) {
      const idB = players[idxB].playerId;
      cost +=
        OPPONENT_WEIGHT * triangularPenalty(opponentCounts.get(makePlayerPairKey(idA, idB)) ?? 0);
    }
  }

  return cost;
}

function findOptimalExactMatches(
  players: ReadonlyArray<AutoSuggestCandidatePlayer>,
  discipline: LeagueDiscipline,
  partnerCounts: ReadonlyMap<string, number>,
  opponentCounts: ReadonlyMap<string, number>,
): Array<MatchAssignmentIndices> {
  const n = players.length;
  const used = new Array<boolean>(n).fill(false);
  let bestCost = Number.POSITIVE_INFINITY;
  let bestMatches: Array<MatchAssignmentIndices> = [];
  const current: Array<MatchAssignmentIndices> = [];

  function search(runningCost: number) {
    if (runningCost >= bestCost) {
      return;
    }

    const first = used.indexOf(false);
    if (first === -1) {
      bestCost = runningCost;
      bestMatches = current.map((m) => ({ sideA: [...m.sideA], sideB: [...m.sideB] }));
      return;
    }

    used[first] = true;

    if (discipline === "singles") {
      for (let second = first + 1; second < n; second += 1) {
        if (used[second]) {
          continue;
        }
        used[second] = true;
        const m: MatchAssignmentIndices = { sideA: [first], sideB: [second] };
        const mCost = computeSingleMatchCost(m, players, partnerCounts, opponentCounts);
        current.push(m);
        search(runningCost + mCost);
        current.pop();
        used[second] = false;
      }
    } else {
      for (let i = first + 1; i < n; i += 1) {
        if (used[i]) {
          continue;
        }
        used[i] = true;
        for (let j = i + 1; j < n; j += 1) {
          if (used[j]) {
            continue;
          }
          used[j] = true;
          for (let k = j + 1; k < n; k += 1) {
            if (used[k]) {
              continue;
            }
            used[k] = true;
            const splits: Array<MatchAssignmentIndices> = [
              { sideA: [first, i], sideB: [j, k] },
              { sideA: [first, j], sideB: [i, k] },
              { sideA: [first, k], sideB: [i, j] },
            ];
            for (const m of splits) {
              const mCost = computeSingleMatchCost(m, players, partnerCounts, opponentCounts);
              current.push(m);
              search(runningCost + mCost);
              current.pop();
            }
            used[k] = false;
          }
          used[j] = false;
        }
        used[i] = false;
      }
    }

    used[first] = false;
  }

  search(0);
  return bestMatches;
}

function findGreedyPlusLocalSearchMatches(
  players: ReadonlyArray<AutoSuggestCandidatePlayer>,
  discipline: LeagueDiscipline,
  partnerCounts: ReadonlyMap<string, number>,
  opponentCounts: ReadonlyMap<string, number>,
): Array<MatchAssignmentIndices> {
  const n = players.length;
  const slotsPerSide = discipline === "singles" ? 1 : 2;
  const playersPerMatch = slotsPerSide * 2;
  const matchCount = Math.floor(n / playersPerMatch);
  const used = new Array<boolean>(n).fill(false);
  const matches: Array<MatchAssignmentIndices> = [];

  for (let mIdx = 0; mIdx < matchCount; mIdx += 1) {
    const first = used.indexOf(false);
    used[first] = true;
    const remaining: Array<number> = [];
    for (let idx = first + 1; idx < n; idx += 1) {
      if (!used[idx]) {
        remaining.push(idx);
      }
    }

    if (discipline === "singles") {
      let bestOpp = remaining[0];
      let bestCost = Number.POSITIVE_INFINITY;
      for (const opp of remaining) {
        const c = computeSingleMatchCost(
          { sideA: [first], sideB: [opp] },
          players,
          partnerCounts,
          opponentCounts,
        );
        if (c < bestCost) {
          bestCost = c;
          bestOpp = opp;
        }
      }
      used[bestOpp] = true;
      matches.push({ sideA: [first], sideB: [bestOpp] });
    } else {
      // Greedily pick lowest-cost partner for `first`, then lowest-cost pair for side B.
      let bestPartner = remaining[0];
      let bestPartnerCost = Number.POSITIVE_INFINITY;
      for (const cand of remaining) {
        const idA = players[first].playerId;
        const idB = players[cand].playerId;
        const c =
          PARTNER_WEIGHT * triangularPenalty(partnerCounts.get(makePlayerPairKey(idA, idB)) ?? 0);
        if (c < bestPartnerCost) {
          bestPartnerCost = c;
          bestPartner = cand;
        }
      }
      used[bestPartner] = true;

      const sideBCandidates = remaining.filter((idx) => idx !== bestPartner);
      let bestB1 = sideBCandidates[0];
      let bestB2 = sideBCandidates[1];
      let bestMatchCost = Number.POSITIVE_INFINITY;
      for (let i = 0; i < sideBCandidates.length; i += 1) {
        for (let j = i + 1; j < sideBCandidates.length; j += 1) {
          const b1 = sideBCandidates[i];
          const b2 = sideBCandidates[j];
          const c = computeSingleMatchCost(
            { sideA: [first, bestPartner], sideB: [b1, b2] },
            players,
            partnerCounts,
            opponentCounts,
          );
          if (c < bestMatchCost) {
            bestMatchCost = c;
            bestB1 = b1;
            bestB2 = b2;
          }
        }
      }
      used[bestB1] = true;
      used[bestB2] = true;
      matches.push({ sideA: [first, bestPartner], sideB: [bestB1, bestB2] });
    }
  }

  // Deterministic 2-swap local search across all slots until no strict improvement.
  const totalSlots = matches.length * playersPerMatch;
  const getSlot = (flatIdx: number): number => {
    const m = Math.floor(flatIdx / playersPerMatch);
    const offset = flatIdx % playersPerMatch;
    if (offset < slotsPerSide) {
      return matches[m].sideA[offset];
    }
    return matches[m].sideB[offset - slotsPerSide];
  };
  const setSlot = (flatIdx: number, val: number) => {
    const m = Math.floor(flatIdx / playersPerMatch);
    const offset = flatIdx % playersPerMatch;
    if (offset < slotsPerSide) {
      matches[m].sideA[offset] = val;
    } else {
      matches[m].sideB[offset - slotsPerSide] = val;
    }
  };

  let improved = true;
  while (improved) {
    improved = false;
    for (let i = 0; i < totalSlots; i += 1) {
      for (let j = i + 1; j < totalSlots; j += 1) {
        const m1 = Math.floor(i / playersPerMatch);
        const m2 = Math.floor(j / playersPerMatch);
        const beforeCost =
          m1 === m2
            ? computeSingleMatchCost(matches[m1], players, partnerCounts, opponentCounts)
            : computeSingleMatchCost(matches[m1], players, partnerCounts, opponentCounts) +
              computeSingleMatchCost(matches[m2], players, partnerCounts, opponentCounts);

        const vi = getSlot(i);
        const vj = getSlot(j);
        setSlot(i, vj);
        setSlot(j, vi);

        const afterCost =
          m1 === m2
            ? computeSingleMatchCost(matches[m1], players, partnerCounts, opponentCounts)
            : computeSingleMatchCost(matches[m1], players, partnerCounts, opponentCounts) +
              computeSingleMatchCost(matches[m2], players, partnerCounts, opponentCounts);

        if (afterCost < beforeCost) {
          improved = true;
        } else {
          setSlot(i, vi);
          setSlot(j, vj);
        }
      }
    }
  }

  return matches;
}

/**
 * Generates a deterministic draft Pool Lineup from confirmed Yes Players.
 */
export function generateAutoSuggestPoolLineup(
  params: AutoSuggestPoolParams,
): AutoSuggestPoolResult {
  const {
    discipline,
    courtSlots,
    yesPlayers,
    partnerCounts = new Map<string, number>(),
    opponentCounts = new Map<string, number>(),
  } = params;
  const slotsPerSide = discipline === "singles" ? 1 : 2;
  const playersPerMatch = slotsPerSide * 2;

  const sorted = [...yesPlayers].sort(comparePoolPriority);
  const fullMatchesCount = Math.min(courtSlots.length, Math.floor(sorted.length / playersPerMatch));
  const scheduledCount = fullMatchesCount * playersPerMatch;

  const selected = sorted.slice(0, scheduledCount);
  const overflow = sorted.slice(scheduledCount);

  let assignedMatches: Array<MatchAssignmentIndices> = [];
  if (fullMatchesCount > 0) {
    const useExact =
      (discipline === "doubles" && fullMatchesCount <= 2) ||
      (discipline === "singles" && fullMatchesCount <= 4);
    assignedMatches = useExact
      ? findOptimalExactMatches(selected, discipline, partnerCounts, opponentCounts)
      : findGreedyPlusLocalSearchMatches(selected, discipline, partnerCounts, opponentCounts);
  }

  const poolMatches: Array<PoolMatchInput> = courtSlots.map((slot, index) => {
    const matchAssign = assignedMatches[index];
    if (!matchAssign) {
      return {
        court: slot.court,
        startTime: slot.startTime,
        sideAPlayerIds: Array.from({ length: slotsPerSide }, () => null),
        sideBPlayerIds: Array.from({ length: slotsPerSide }, () => null),
      };
    }

    return {
      court: slot.court,
      startTime: slot.startTime,
      sideAPlayerIds: matchAssign.sideA.map((idx) => selected[idx].playerId),
      sideBPlayerIds: matchAssign.sideB.map((idx) => selected[idx].playerId),
    };
  });

  return {
    poolMatches,
    poolByePlayerIds: overflow.map((p) => p.playerId),
  };
}

type ParsedNumericSkill = {
  score: number;
};

function parseNumericSkill(label: string): ParsedNumericSkill | null {
  const trimmed = label.trim();
  const rangeMatch = /^(\d+(?:\.\d+)?)\s*[-–]\s*(\d+(?:\.\d+)?)$/.exec(trimmed);
  if (rangeMatch) {
    const low = Number.parseFloat(rangeMatch[1] ?? "0");
    const high = Number.parseFloat(rangeMatch[2] ?? "0");
    if (Number.isFinite(low) && Number.isFinite(high)) {
      return { score: (low + high) / 2 };
    }
  }

  const singleMatch = /^(\d+(?:\.\d+)?)\s*([+-])?$/.exec(trimmed);
  if (singleMatch) {
    const base = Number.parseFloat(singleMatch[1] ?? "0");
    if (Number.isFinite(base)) {
      const mod = singleMatch[2] === "+" ? 0.001 : singleMatch[2] === "-" ? -0.001 : 0;
      return { score: base + mod };
    }
  }

  return null;
}

function compareSkillThenName(
  a: AutoSuggestCandidatePlayer,
  b: AutoSuggestCandidatePlayer,
): number {
  const aLabel = a.skillLabel?.trim() || null;
  const bLabel = b.skillLabel?.trim() || null;

  if (aLabel && !bLabel) {
    return -1;
  }
  if (!aLabel && bLabel) {
    return 1;
  }
  if (aLabel && bLabel && aLabel !== bLabel) {
    const aNum = parseNumericSkill(aLabel);
    const bNum = parseNumericSkill(bLabel);
    if (aNum && bNum) {
      if (aNum.score !== bNum.score) {
        return bNum.score - aNum.score;
      }
    } else {
      const labelCmp = aLabel.localeCompare(bLabel, "en-US", {
        numeric: true,
        sensitivity: "base",
      });
      if (labelCmp !== 0) {
        return labelCmp;
      }
    }
  }

  return compareNamesDeterministic(a, b);
}

function selectAndOrderTeamPlayers(
  candidates: ReadonlyArray<AutoSuggestCandidatePlayer>,
  slotCount: number,
): Array<AutoSuggestCandidatePlayer> {
  const selected = [...candidates]
    .sort((a, b) => {
      if (a.matchesPlayed !== b.matchesPlayed) {
        return a.matchesPlayed - b.matchesPlayed;
      }
      return compareSkillThenName(a, b);
    })
    .slice(0, slotCount);

  return selected.sort(compareSkillThenName);
}

/**
 * Generates a deterministic draft Team Lineup from confirmed Yes Players,
 * balancing play counts across the Season and ordering Lines by static skill labels.
 */
export function generateAutoSuggestTeamLineup(params: AutoSuggestTeamParams): Array<TeamLineInput> {
  const { discipline, linesPerMatch, teamMatches, yesPlayers } = params;
  const slotsPerSide = discipline === "singles" ? 1 : 2;
  const slotCountPerTeam = linesPerMatch * slotsPerSide;
  const result: Array<TeamLineInput> = [];
  const usedPlayerIds = new Set<string>();

  for (const tm of teamMatches) {
    const teamAPlayers = selectAndOrderTeamPlayers(
      yesPlayers.filter((p) => p.teamId === tm.teamAId && !usedPlayerIds.has(p.playerId)),
      slotCountPerTeam,
    );
    for (const p of teamAPlayers) {
      usedPlayerIds.add(p.playerId);
    }

    const teamBPlayers = selectAndOrderTeamPlayers(
      yesPlayers.filter((p) => p.teamId === tm.teamBId && !usedPlayerIds.has(p.playerId)),
      slotCountPerTeam,
    );
    for (const p of teamBPlayers) {
      usedPlayerIds.add(p.playerId);
    }

    const existingByLine = new Map(tm.existingLines.map((l) => [l.lineNumber, l]));
    for (let lineNum = 1; lineNum <= linesPerMatch; lineNum += 1) {
      const existing = existingByLine.get(lineNum);
      const startOffset = (lineNum - 1) * slotsPerSide;
      const sideAPlayerIds: Array<string | null> = [];
      const sideBPlayerIds: Array<string | null> = [];
      for (let pos = 0; pos < slotsPerSide; pos += 1) {
        sideAPlayerIds.push(teamAPlayers[startOffset + pos]?.playerId ?? null);
        sideBPlayerIds.push(teamBPlayers[startOffset + pos]?.playerId ?? null);
      }
      result.push({
        teamMatchId: tm.teamMatchId,
        lineNumber: lineNum,
        court: existing?.court ?? null,
        startTime: existing?.startTime ?? null,
        sideAPlayerIds,
        sideBPlayerIds,
      });
    }
  }

  return result;
}
