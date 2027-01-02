import { and, asc, eq, inArray } from "drizzle-orm";
import { formatMatchScoreDisplay } from "#/features/results/results.schema.ts";
import type { Db } from "#/server/db.ts";
import type { LeagueDiscipline, LeagueFormat, MatchSetScore, MatchSide } from "#/server/schema.ts";
import {
  league,
  leagueDay,
  match,
  matchResult,
  matchSlot,
  player,
  playerLink,
  season,
} from "#/server/schema.ts";

const QUERY_CHUNK_SIZE = 400;

function chunk<T>(items: ReadonlyArray<T>, size = QUERY_CHUNK_SIZE): Array<Array<T>> {
  const chunks: Array<Array<T>> = [];
  for (let i = 0; i < items.length; i += size) {
    chunks.push(items.slice(i, i + size));
  }
  return chunks;
}

export type Streak = {
  result: "win" | "loss";
  count: number;
};

export type PerformanceSummary = {
  matchesPlayed: number;
  wins: number;
  losses: number;
  winPct: number;
  currentStreak: Streak | null;
  longestWinStreak: number;
  longestLossStreak: number;
  subAppearances: number;
};

export type PartnerRecord = {
  playerId: string;
  playerName: string;
  matchesPlayed: number;
  wins: number;
  losses: number;
  winPct: number;
};

export type OpponentRecord = {
  playerId: string;
  playerName: string;
  matchesPlayed: number;
  wins: number;
  losses: number;
  winPct: number;
};

export type SeasonPerformance = PerformanceSummary & {
  seasonId: string;
  seasonName: string;
  startDate: string;
  endDate: string;
};

export type LeaguePerformance = PerformanceSummary & {
  leagueId: string;
  leagueName: string;
  discipline: LeagueDiscipline;
  format: LeagueFormat;
  seasons: Array<SeasonPerformance>;
};

export type PlayerPerformance = {
  totals: PerformanceSummary;
  partners: Array<PartnerRecord>;
  opponents: Array<OpponentRecord>;
  leagues: Array<LeaguePerformance>;
};

export type RecentResult = {
  matchId: string;
  leagueId: string;
  leagueName: string;
  seasonId: string;
  seasonName: string;
  date: string;
  result: "win" | "loss";
  formattedScore: string;
  partnerName: string | null;
  opponentNames: Array<string>;
  isSub: boolean;
};

type LinkedPlayer = {
  playerId: string;
  leagueId: string;
  leagueName: string;
  playerName: string;
};

type MatchPlayerRef = {
  playerId: string;
  playerName: string;
};

type PlayedMatch = {
  matchId: string;
  playerId: string;
  side: MatchSide;
  isSub: boolean;
  win: boolean;
  date: string;
  createdAtMs: number;
  leagueId: string;
  leagueName: string;
  discipline: LeagueDiscipline;
  format: LeagueFormat;
  seasonId: string;
  seasonName: string;
  seasonStartDate: string;
  seasonEndDate: string;
  formattedScore: string;
  partners: Array<MatchPlayerRef>;
  opponents: Array<MatchPlayerRef>;
};

type ResultAccumulator = {
  wins: number;
  losses: number;
  subAppearances: number;
  results: Array<"win" | "loss">;
};

function createAccumulator(): ResultAccumulator {
  return { wins: 0, losses: 0, subAppearances: 0, results: [] };
}

function summarize(accumulator: ResultAccumulator): PerformanceSummary {
  const matchesPlayed = accumulator.wins + accumulator.losses;
  let longestWinStreak = 0;
  let longestLossStreak = 0;
  let currentRun = 0;
  let previous: "win" | "loss" | null = null;

  for (const result of accumulator.results) {
    if (result === previous) {
      currentRun += 1;
    } else {
      previous = result;
      currentRun = 1;
    }
    if (result === "win" && currentRun > longestWinStreak) {
      longestWinStreak = currentRun;
    }
    if (result === "loss" && currentRun > longestLossStreak) {
      longestLossStreak = currentRun;
    }
  }

  let currentStreak: Streak | null = null;
  for (let i = accumulator.results.length - 1; i >= 0; i -= 1) {
    const result = accumulator.results[i];
    if (!result) {
      continue;
    }
    if (currentStreak && currentStreak.result !== result) {
      break;
    }
    currentStreak = currentStreak
      ? { result, count: currentStreak.count + 1 }
      : { result, count: 1 };
  }

  return {
    matchesPlayed,
    wins: accumulator.wins,
    losses: accumulator.losses,
    winPct: matchesPlayed > 0 ? accumulator.wins / matchesPlayed : 0,
    currentStreak,
    longestWinStreak,
    longestLossStreak,
    subAppearances: accumulator.subAppearances,
  };
}

/** Formats a completed match score from the given side's perspective (player's games first). */
export function formatScoreForSide(
  sets: ReadonlyArray<MatchSetScore>,
  side: MatchSide,
  winnerSide: MatchSide | null,
): string {
  const perspectiveSets =
    side === "b" ? sets.map((s) => ({ sideAGames: s.sideBGames, sideBGames: s.sideAGames })) : sets;
  const perspectiveWinner: MatchSide | null =
    winnerSide === null ? null : winnerSide === side ? "a" : "b";
  return formatMatchScoreDisplay("completed", perspectiveSets, perspectiveWinner);
}

function emptyPerformance(): PlayerPerformance {
  return {
    totals: summarize(createAccumulator()),
    partners: [],
    opponents: [],
    leagues: [],
  };
}

function loadLinkedPlayers(db: Db, userId: string): Array<LinkedPlayer> {
  return db
    .select({
      playerId: playerLink.playerId,
      leagueId: playerLink.leagueId,
      leagueName: league.name,
      playerName: player.name,
    })
    .from(playerLink)
    .innerJoin(
      player,
      and(eq(playerLink.playerId, player.id), eq(playerLink.leagueId, player.leagueId)),
    )
    .innerJoin(league, eq(playerLink.leagueId, league.id))
    .where(eq(playerLink.userId, userId))
    .orderBy(asc(league.name), asc(player.name), asc(playerLink.playerId))
    .all();
}

function loadPlayedMatches(db: Db, linkedPlayers: ReadonlyArray<LinkedPlayer>): Array<PlayedMatch> {
  const playerIds = Array.from(new Set(linkedPlayers.map((row) => row.playerId)));
  if (playerIds.length === 0) {
    return [];
  }

  const appearanceRows: Array<{
    matchId: string;
    slotPlayerId: string | null;
    slotSide: MatchSide;
    slotIsSub: boolean;
    winnerSide: MatchSide | null;
    sets: Array<{ sideAGames: number; sideBGames: number }>;
    date: string;
    createdAt: Date;
    leagueId: string;
    leagueName: string;
    discipline: LeagueDiscipline;
    format: LeagueFormat;
    seasonId: string;
    seasonName: string;
    seasonStartDate: string;
    seasonEndDate: string;
  }> = [];

  for (const playerIdChunk of chunk(playerIds)) {
    const rows = db
      .select({
        matchId: match.id,
        slotPlayerId: matchSlot.playerId,
        slotSide: matchSlot.side,
        slotIsSub: matchSlot.isSub,
        winnerSide: matchResult.winnerSide,
        sets: matchResult.sets,
        date: leagueDay.date,
        createdAt: match.createdAt,
        leagueId: league.id,
        leagueName: league.name,
        discipline: league.discipline,
        format: league.format,
        seasonId: season.id,
        seasonName: season.name,
        seasonStartDate: season.startDate,
        seasonEndDate: season.endDate,
      })
      .from(matchSlot)
      .innerJoin(match, eq(matchSlot.matchId, match.id))
      .innerJoin(matchResult, eq(matchResult.matchId, match.id))
      .innerJoin(league, eq(match.leagueId, league.id))
      .innerJoin(season, and(eq(match.seasonId, season.id), eq(season.leagueId, league.id)))
      .innerJoin(leagueDay, eq(match.leagueDayId, leagueDay.id))
      .where(
        and(
          inArray(matchSlot.playerId, playerIdChunk),
          eq(matchResult.outcome, "completed"),
          eq(matchSlot.leagueId, match.leagueId),
          eq(matchSlot.seasonId, match.seasonId),
        ),
      )
      .orderBy(
        asc(leagueDay.date),
        asc(match.createdAt),
        asc(match.id),
        asc(matchSlot.side),
        asc(matchSlot.position),
        asc(matchSlot.id),
      )
      .all();
    appearanceRows.push(...rows);
  }

  appearanceRows.sort((a, b) => {
    if (a.date !== b.date) {
      return a.date < b.date ? -1 : 1;
    }
    const createdDiff = a.createdAt.getTime() - b.createdAt.getTime();
    if (createdDiff !== 0) {
      return createdDiff;
    }
    if (a.matchId !== b.matchId) {
      return a.matchId < b.matchId ? -1 : 1;
    }
    if (a.slotSide !== b.slotSide) {
      return a.slotSide < b.slotSide ? -1 : 1;
    }
    return 0;
  });

  // A Player record can only be placed once per Match in normal lineups, but
  // duplicate slot rows must never inflate an appearance or a partner record.
  const seenAppearances = new Set<string>();
  const uniqueAppearances: Array<(typeof appearanceRows)[number] & { slotPlayerId: string }> = [];
  for (const row of appearanceRows) {
    if (!row.slotPlayerId || !row.winnerSide) {
      continue;
    }
    const key = `${row.slotPlayerId}:${row.matchId}`;
    if (seenAppearances.has(key)) {
      continue;
    }
    seenAppearances.add(key);
    uniqueAppearances.push({ ...row, slotPlayerId: row.slotPlayerId });
  }

  if (uniqueAppearances.length === 0) {
    return [];
  }

  type SlotRow = {
    matchId: string;
    side: MatchSide;
    playerId: string | null;
    playerName: string | null;
  };
  const slotsByMatch = new Map<string, Array<SlotRow>>();
  const matchIds = Array.from(new Set(uniqueAppearances.map((row) => row.matchId)));

  for (const matchIdChunk of chunk(matchIds)) {
    const slotRows = db
      .select({
        matchId: matchSlot.matchId,
        side: matchSlot.side,
        playerId: matchSlot.playerId,
        playerName: player.name,
      })
      .from(matchSlot)
      .leftJoin(player, eq(matchSlot.playerId, player.id))
      .where(inArray(matchSlot.matchId, matchIdChunk))
      .orderBy(
        asc(matchSlot.matchId),
        asc(matchSlot.side),
        asc(matchSlot.position),
        asc(matchSlot.id),
      )
      .all();
    for (const slotRow of slotRows) {
      const list = slotsByMatch.get(slotRow.matchId) ?? [];
      list.push(slotRow);
      slotsByMatch.set(slotRow.matchId, list);
    }
  }

  const playedMatches: Array<PlayedMatch> = [];
  for (const row of uniqueAppearances) {
    if (!row.winnerSide) {
      continue;
    }
    const matchSlots = slotsByMatch.get(row.matchId) ?? [];
    const partnerById = new Map<string, string>();
    const opponentById = new Map<string, string>();

    for (const slotRow of matchSlots) {
      if (!slotRow.playerId || slotRow.playerId === row.slotPlayerId) {
        continue;
      }
      const playerName = slotRow.playerName ?? "Player";
      if (slotRow.side === row.slotSide) {
        partnerById.set(slotRow.playerId, playerName);
      } else {
        opponentById.set(slotRow.playerId, playerName);
      }
    }

    playedMatches.push({
      matchId: row.matchId,
      playerId: row.slotPlayerId,
      side: row.slotSide,
      isSub: row.slotIsSub,
      win: row.winnerSide === row.slotSide,
      date: row.date,
      createdAtMs: row.createdAt.getTime(),
      leagueId: row.leagueId,
      leagueName: row.leagueName,
      discipline: row.discipline,
      format: row.format,
      seasonId: row.seasonId,
      seasonName: row.seasonName,
      seasonStartDate: row.seasonStartDate,
      seasonEndDate: row.seasonEndDate,
      formattedScore: formatScoreForSide(row.sets, row.slotSide, row.winnerSide),
      partners: Array.from(partnerById, ([playerId, playerName]) => ({ playerId, playerName })),
      opponents: Array.from(opponentById, ([playerId, playerName]) => ({
        playerId,
        playerName,
      })),
    });
  }

  return playedMatches;
}

type PlayerRecordAccumulator = {
  playerId: string;
  playerName: string;
  wins: number;
  losses: number;
};

type SeasonAccumulator = {
  seasonId: string;
  seasonName: string;
  startDate: string;
  endDate: string;
  accumulator: ResultAccumulator;
};

type LeagueAccumulator = {
  leagueId: string;
  leagueName: string;
  discipline: LeagueDiscipline;
  format: LeagueFormat;
  accumulator: ResultAccumulator;
  seasons: Map<string, SeasonAccumulator>;
};

function compareRecordRows(
  a: { matchesPlayed: number; playerName: string; playerId: string },
  b: { matchesPlayed: number; playerName: string; playerId: string },
): number {
  if (b.matchesPlayed !== a.matchesPlayed) {
    return b.matchesPlayed - a.matchesPlayed;
  }
  const byName = a.playerName.localeCompare(b.playerName);
  if (byName !== 0) {
    return byName;
  }
  return a.playerId.localeCompare(b.playerId);
}

function toRecordRow(record: PlayerRecordAccumulator): PartnerRecord {
  const matchesPlayed = record.wins + record.losses;
  return {
    playerId: record.playerId,
    playerName: record.playerName,
    matchesPlayed,
    wins: record.wins,
    losses: record.losses,
    winPct: matchesPlayed > 0 ? record.wins / matchesPlayed : 0,
  };
}

function buildPerformance(playedMatches: ReadonlyArray<PlayedMatch>): PlayerPerformance {
  const totals = createAccumulator();
  const partners = new Map<string, PlayerRecordAccumulator>();
  const opponents = new Map<string, PlayerRecordAccumulator>();
  const leagues = new Map<string, LeagueAccumulator>();

  for (const played of playedMatches) {
    const result: "win" | "loss" = played.win ? "win" : "loss";
    totals.results.push(result);
    if (played.win) {
      totals.wins += 1;
    } else {
      totals.losses += 1;
    }
    if (played.isSub) {
      totals.subAppearances += 1;
    }

    let leagueAcc = leagues.get(played.leagueId);
    if (!leagueAcc) {
      leagueAcc = {
        leagueId: played.leagueId,
        leagueName: played.leagueName,
        discipline: played.discipline,
        format: played.format,
        accumulator: createAccumulator(),
        seasons: new Map(),
      };
      leagues.set(played.leagueId, leagueAcc);
    }
    leagueAcc.accumulator.results.push(result);
    if (played.win) {
      leagueAcc.accumulator.wins += 1;
    } else {
      leagueAcc.accumulator.losses += 1;
    }
    if (played.isSub) {
      leagueAcc.accumulator.subAppearances += 1;
    }

    let seasonAcc = leagueAcc.seasons.get(played.seasonId);
    if (!seasonAcc) {
      seasonAcc = {
        seasonId: played.seasonId,
        seasonName: played.seasonName,
        startDate: played.seasonStartDate,
        endDate: played.seasonEndDate,
        accumulator: createAccumulator(),
      };
      leagueAcc.seasons.set(played.seasonId, seasonAcc);
    }
    seasonAcc.accumulator.results.push(result);
    if (played.win) {
      seasonAcc.accumulator.wins += 1;
    } else {
      seasonAcc.accumulator.losses += 1;
    }
    if (played.isSub) {
      seasonAcc.accumulator.subAppearances += 1;
    }

    for (const partner of played.partners) {
      const record = partners.get(partner.playerId) ?? {
        playerId: partner.playerId,
        playerName: partner.playerName,
        wins: 0,
        losses: 0,
      };
      record.playerName = partner.playerName;
      if (played.win) {
        record.wins += 1;
      } else {
        record.losses += 1;
      }
      partners.set(partner.playerId, record);
    }

    for (const opponent of played.opponents) {
      const record = opponents.get(opponent.playerId) ?? {
        playerId: opponent.playerId,
        playerName: opponent.playerName,
        wins: 0,
        losses: 0,
      };
      record.playerName = opponent.playerName;
      if (played.win) {
        record.wins += 1;
      } else {
        record.losses += 1;
      }
      opponents.set(opponent.playerId, record);
    }
  }

  const partnerRows = Array.from(partners.values(), toRecordRow).sort(compareRecordRows);
  const opponentRows = Array.from(opponents.values(), toRecordRow).sort(compareRecordRows);

  const leagueRows: Array<LeaguePerformance> = Array.from(leagues.values())
    .map((leagueAcc) => {
      const seasonRows: Array<SeasonPerformance> = Array.from(leagueAcc.seasons.values())
        .map((seasonAcc) => ({
          seasonId: seasonAcc.seasonId,
          seasonName: seasonAcc.seasonName,
          startDate: seasonAcc.startDate,
          endDate: seasonAcc.endDate,
          ...summarize(seasonAcc.accumulator),
        }))
        .sort((a, b) => {
          const byStart = a.startDate.localeCompare(b.startDate);
          if (byStart !== 0) {
            return byStart;
          }
          const byName = a.seasonName.localeCompare(b.seasonName);
          if (byName !== 0) {
            return byName;
          }
          return a.seasonId.localeCompare(b.seasonId);
        });
      return {
        leagueId: leagueAcc.leagueId,
        leagueName: leagueAcc.leagueName,
        discipline: leagueAcc.discipline,
        format: leagueAcc.format,
        ...summarize(leagueAcc.accumulator),
        seasons: seasonRows,
      };
    })
    .sort((a, b) => {
      const byName = a.leagueName.localeCompare(b.leagueName);
      if (byName !== 0) {
        return byName;
      }
      return a.leagueId.localeCompare(b.leagueId);
    });

  return {
    totals: summarize(totals),
    partners: partnerRows,
    opponents: opponentRows.map((row) => ({ ...row })),
    leagues: leagueRows,
  };
}

export async function getPlayerPerformance(
  db: Db,
  userId: string,
  scope = "all",
): Promise<PlayerPerformance> {
  const linkedPlayers = loadLinkedPlayers(db, userId);
  if (linkedPlayers.length === 0) {
    return emptyPerformance();
  }
  const playedMatches = loadPlayedMatches(db, linkedPlayers);
  if (playedMatches.length === 0) {
    return emptyPerformance();
  }
  return buildPerformance(
    scope === "all"
      ? playedMatches
      : playedMatches.filter(
          (m) => scope === `league:${m.leagueId}` || scope === `season:${m.seasonId}`,
        ),
  );
}

export async function getPlayerRecentResults(
  db: Db,
  userId: string,
  limit = 5,
): Promise<Array<RecentResult>> {
  if (limit <= 0) {
    return [];
  }
  const linkedPlayers = loadLinkedPlayers(db, userId);
  if (linkedPlayers.length === 0) {
    return [];
  }
  const playedMatches = loadPlayedMatches(db, linkedPlayers);
  const sorted = [...playedMatches].sort((a, b) => {
    if (a.date !== b.date) {
      return a.date < b.date ? 1 : -1;
    }
    if (a.createdAtMs !== b.createdAtMs) {
      return b.createdAtMs - a.createdAtMs;
    }
    if (a.matchId !== b.matchId) {
      return a.matchId < b.matchId ? 1 : -1;
    }
    return b.playerId.localeCompare(a.playerId);
  });

  const seenMatches = new Set<string>();
  const recent: Array<RecentResult> = [];
  for (const played of sorted) {
    if (seenMatches.has(played.matchId)) {
      continue;
    }
    seenMatches.add(played.matchId);
    recent.push({
      matchId: played.matchId,
      leagueId: played.leagueId,
      leagueName: played.leagueName,
      seasonId: played.seasonId,
      seasonName: played.seasonName,
      date: played.date,
      result: played.win ? "win" : "loss",
      formattedScore: played.formattedScore,
      partnerName: played.partners[0]?.playerName ?? null,
      opponentNames: played.opponents.map((opponent) => opponent.playerName),
      isSub: played.isSub,
    });
    if (recent.length >= limit) {
      break;
    }
  }
  return recent;
}
