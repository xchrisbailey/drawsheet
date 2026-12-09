import type { MatchOutcome, MatchSetScore, MatchSide, TeamStandingsMode } from "#/server/schema.ts";
import type { PoolStandingRow, SeasonStandings, TeamStandingRow } from "./results.schema.ts";

export type SetAndGameStats = {
  setsA: number;
  setsB: number;
  gamesA: number;
  gamesB: number;
};

export type StandingsMatchResultRecord = {
  matchId: string;
  outcome: MatchOutcome;
  winnerSide: MatchSide | null;
  sets: ReadonlyArray<MatchSetScore>;
};

export type TeamStandingsInput = {
  seasonId: string;
  mode: TeamStandingsMode;
  teams: ReadonlyArray<{
    id: string;
    name: string;
  }>;
  teamMatches: ReadonlyArray<{
    id: string;
    teamAId: string;
    teamBId: string;
  }>;
  lineMatches: ReadonlyArray<{
    id: string;
    teamMatchId: string | null;
  }>;
  resultsByMatchId: ReadonlyMap<string, StandingsMatchResultRecord>;
};

export type PoolStandingsInput = {
  seasonId: string;
  players: ReadonlyArray<{
    playerId: string;
    playerName: string;
    skillLabel: string | null;
    isSubList: boolean;
    isGuest: boolean;
  }>;
  matches: ReadonlyArray<{
    id: string;
    teamMatchId: string | null;
  }>;
  slots: ReadonlyArray<{
    matchId: string;
    playerId: string | null;
    side: MatchSide;
  }>;
  resultsByMatchId: ReadonlyMap<string, StandingsMatchResultRecord>;
};

export function accumulateSetAndGameStats(sets: ReadonlyArray<MatchSetScore>): SetAndGameStats {
  let setsA = 0;
  let setsB = 0;
  let gamesA = 0;
  let gamesB = 0;
  for (const s of sets) {
    gamesA += s.sideAGames;
    gamesB += s.sideBGames;
    if (s.sideAGames > s.sideBGames) {
      setsA += 1;
    } else if (s.sideBGames > s.sideAGames) {
      setsB += 1;
    }
  }
  return { setsA, setsB, gamesA, gamesB };
}

export function assignCompetitionRanks<T>(
  sorted: ReadonlyArray<T>,
  isTied: (a: T, b: T) => boolean,
): Array<T & { rank: number }> {
  const ranked: Array<T & { rank: number }> = [];
  for (let i = 0; i < sorted.length; i += 1) {
    const item = sorted[i];
    if (!item) {
      continue;
    }
    const prev = i > 0 ? sorted[i - 1] : undefined;
    const prevRanked = i > 0 ? ranked[i - 1] : undefined;
    const rank = prev && prevRanked && isTied(prev, item) ? prevRanked.rank : i + 1;
    ranked.push({ ...item, rank });
  }
  return ranked;
}

export function calculateTeamStandings(
  input: TeamStandingsInput,
): Extract<SeasonStandings, { format: "team" }> {
  const { seasonId, mode, teams, teamMatches, lineMatches, resultsByMatchId } = input;

  type TeamAccumulator = Omit<TeamStandingRow, "rank" | "setDiff" | "gameDiff" | "winPct">;
  const accByTeamId = new Map<string, TeamAccumulator>();
  for (const t of teams) {
    accByTeamId.set(t.id, {
      teamId: t.id,
      teamName: t.name,
      teamMatchWins: 0,
      teamMatchLosses: 0,
      teamMatchTies: 0,
      teamMatchPlayed: 0,
      lineWins: 0,
      lineLosses: 0,
      setsWon: 0,
      setsLost: 0,
      gamesWon: 0,
      gamesLost: 0,
    });
  }

  const linesByTeamMatchId = new Map<string, Array<{ id: string; teamMatchId: string | null }>>();
  for (const m of lineMatches) {
    if (!m.teamMatchId) {
      continue;
    }
    const list = linesByTeamMatchId.get(m.teamMatchId) ?? [];
    list.push(m);
    linesByTeamMatchId.set(m.teamMatchId, list);
  }

  let completedMatchesCount = 0;

  for (const tm of teamMatches) {
    const teamA = accByTeamId.get(tm.teamAId);
    const teamB = accByTeamId.get(tm.teamBId);
    if (!teamA || !teamB) {
      continue;
    }

    const lines = linesByTeamMatchId.get(tm.id) ?? [];
    let tmLineWinsA = 0;
    let tmLineWinsB = 0;

    for (const line of lines) {
      const res = resultsByMatchId.get(line.id);
      if (!res || res.outcome === "incomplete" || !res.winnerSide) {
        continue;
      }
      completedMatchesCount += 1;
      if (res.winnerSide === "a") {
        tmLineWinsA += 1;
        teamA.lineWins += 1;
        teamB.lineLosses += 1;
      } else {
        tmLineWinsB += 1;
        teamB.lineWins += 1;
        teamA.lineLosses += 1;
      }

      if (res.outcome === "completed") {
        const { setsA, setsB, gamesA, gamesB } = accumulateSetAndGameStats(res.sets);
        teamA.setsWon += setsA;
        teamA.setsLost += setsB;
        teamB.setsWon += setsB;
        teamB.setsLost += setsA;

        teamA.gamesWon += gamesA;
        teamA.gamesLost += gamesB;
        teamB.gamesWon += gamesB;
        teamB.gamesLost += gamesA;
      }
    }

    if (tmLineWinsA + tmLineWinsB > 0) {
      teamA.teamMatchPlayed += 1;
      teamB.teamMatchPlayed += 1;
      if (tmLineWinsA > tmLineWinsB) {
        teamA.teamMatchWins += 1;
        teamB.teamMatchLosses += 1;
      } else if (tmLineWinsB > tmLineWinsA) {
        teamB.teamMatchWins += 1;
        teamA.teamMatchLosses += 1;
      } else {
        teamA.teamMatchTies += 1;
        teamB.teamMatchTies += 1;
      }
    }
  }

  const computed: Array<Omit<TeamStandingRow, "rank">> = Array.from(accByTeamId.values()).map(
    (acc) => {
      const lineTotal = acc.lineWins + acc.lineLosses;
      const winPct =
        mode === "total_line_wins"
          ? lineTotal > 0
            ? acc.lineWins / lineTotal
            : 0
          : acc.teamMatchPlayed > 0
            ? (acc.teamMatchWins + 0.5 * acc.teamMatchTies) / acc.teamMatchPlayed
            : 0;
      return {
        ...acc,
        setDiff: acc.setsWon - acc.setsLost,
        gameDiff: acc.gamesWon - acc.gamesLost,
        winPct,
      };
    },
  );

  computed.sort((a, b) => {
    if (mode === "total_line_wins") {
      if (b.lineWins !== a.lineWins) {
        return b.lineWins - a.lineWins;
      }
      if (b.teamMatchWins !== a.teamMatchWins) {
        return b.teamMatchWins - a.teamMatchWins;
      }
    } else {
      if (b.teamMatchWins !== a.teamMatchWins) {
        return b.teamMatchWins - a.teamMatchWins;
      }
      if (b.lineWins !== a.lineWins) {
        return b.lineWins - a.lineWins;
      }
    }
    if (b.setDiff !== a.setDiff) {
      return b.setDiff - a.setDiff;
    }
    if (b.gameDiff !== a.gameDiff) {
      return b.gameDiff - a.gameDiff;
    }
    return a.teamName.localeCompare(b.teamName);
  });

  const rows = assignCompetitionRanks(
    computed,
    (a, b) =>
      a.teamMatchWins === b.teamMatchWins &&
      a.lineWins === b.lineWins &&
      a.setDiff === b.setDiff &&
      a.gameDiff === b.gameDiff,
  );

  return {
    format: "team",
    seasonId,
    teamStandingsMode: mode,
    completedMatchesCount,
    rows,
  };
}

export function calculatePoolStandings(
  input: PoolStandingsInput,
): Extract<SeasonStandings, { format: "pool" }> {
  const { seasonId, players, matches, slots, resultsByMatchId } = input;

  type PoolAccumulator = Omit<
    PoolStandingRow,
    "rank" | "matchesPlayed" | "winPct" | "gamesWonPct" | "gameDiff"
  >;
  const accByPlayerId = new Map<string, PoolAccumulator>();
  for (const p of players) {
    if (p.isSubList || p.isGuest) {
      continue;
    }
    accByPlayerId.set(p.playerId, {
      playerId: p.playerId,
      playerName: p.playerName,
      skillLabel: p.skillLabel,
      wins: 0,
      losses: 0,
      gamesWon: 0,
      gamesLost: 0,
    });
  }

  const slotsByMatchId = new Map<
    string,
    Array<{ matchId: string; playerId: string | null; side: MatchSide }>
  >();
  for (const s of slots) {
    const list = slotsByMatchId.get(s.matchId) ?? [];
    list.push(s);
    slotsByMatchId.set(s.matchId, list);
  }

  let completedMatchesCount = 0;

  for (const m of matches) {
    if (m.teamMatchId !== null) {
      continue;
    }
    const res = resultsByMatchId.get(m.id);
    if (!res || res.outcome === "incomplete" || !res.winnerSide) {
      continue;
    }
    completedMatchesCount += 1;

    const { gamesA, gamesB } =
      res.outcome === "completed" ? accumulateSetAndGameStats(res.sets) : { gamesA: 0, gamesB: 0 };

    const matchSlots = slotsByMatchId.get(m.id) ?? [];
    const seenPlayersInMatch = new Set<string>();
    for (const s of matchSlots) {
      if (!s.playerId || seenPlayersInMatch.has(s.playerId)) {
        continue;
      }
      seenPlayersInMatch.add(s.playerId);

      // Only regular Pool Players appear on the main leaderboard; Subs' results still count for their partners & opponents.
      const acc = accByPlayerId.get(s.playerId);
      if (!acc) {
        continue;
      }

      if (s.side === res.winnerSide) {
        acc.wins += 1;
      } else {
        acc.losses += 1;
      }

      if (res.outcome === "completed") {
        if (s.side === "a") {
          acc.gamesWon += gamesA;
          acc.gamesLost += gamesB;
        } else {
          acc.gamesWon += gamesB;
          acc.gamesLost += gamesA;
        }
      }
    }
  }

  const computedPool: Array<Omit<PoolStandingRow, "rank">> = Array.from(accByPlayerId.values()).map(
    (acc) => {
      const matchesPlayed = acc.wins + acc.losses;
      const totalGames = acc.gamesWon + acc.gamesLost;
      return {
        ...acc,
        matchesPlayed,
        winPct: matchesPlayed > 0 ? acc.wins / matchesPlayed : 0,
        gamesWonPct: totalGames > 0 ? acc.gamesWon / totalGames : 0,
        gameDiff: acc.gamesWon - acc.gamesLost,
      };
    },
  );

  computedPool.sort((a, b) => {
    if (b.wins !== a.wins) {
      return b.wins - a.wins;
    }
    if (Math.abs(b.gamesWonPct - a.gamesWonPct) > 1e-9) {
      return b.gamesWonPct - a.gamesWonPct;
    }
    if (Math.abs(b.winPct - a.winPct) > 1e-9) {
      return b.winPct - a.winPct;
    }
    if (b.gameDiff !== a.gameDiff) {
      return b.gameDiff - a.gameDiff;
    }
    return a.playerName.localeCompare(b.playerName);
  });

  const rows = assignCompetitionRanks(
    computedPool,
    (a, b) =>
      a.wins === b.wins &&
      Math.abs(a.gamesWonPct - b.gamesWonPct) <= 1e-9 &&
      Math.abs(a.winPct - b.winPct) <= 1e-9,
  );

  return {
    format: "pool",
    seasonId,
    completedMatchesCount,
    rows,
  };
}
