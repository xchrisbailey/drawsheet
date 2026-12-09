import { randomUUID } from "node:crypto";
import { and, asc, desc, eq, inArray, sql } from "drizzle-orm";
import { requireLeagueAccess } from "#/features/leagues/leagues.server.ts";
import { normalizeOptionalText } from "#/features/players/players.schema.ts";
import type { Clock } from "#/server/clock.ts";
import type { Db } from "#/server/db.ts";
import { AppError } from "#/server/errors.ts";
import { hashToken } from "#/server/tokens.ts";
import type { MatchOutcome, MatchSetScore, MatchSide, TeamStandingsMode } from "#/server/schema.ts";
import {
  league,
  leagueDay,
  match,
  matchResult,
  matchResultAudit,
  matchSlot,
  player,
  season,
  seasonPoolMember,
  team,
  teamMatch,
  user,
} from "#/server/schema.ts";
import type {
  MatchResultAuditEntry,
  MatchResultPayload,
  MatchResultSummary,
  PublicMatchResultSummary,
  SeasonStandings,
} from "./results.schema.ts";
import {
  deriveWinnerSideFromSets,
  formatMatchScoreDisplay,
  formatSetsDisplay,
} from "./results.schema.ts";
import { calculatePoolStandings, calculateTeamStandings } from "./standings.ts";

function toMatchResultSummary(row: typeof matchResult.$inferSelect): MatchResultSummary {
  return {
    matchId: row.matchId,
    outcome: row.outcome,
    winnerSide: row.winnerSide,
    sets: row.sets,
    formattedScore: formatMatchScoreDisplay(row.outcome, row.sets, row.winnerSide),
    notes: row.notes,
    isLocked: row.isLocked,
    lockedAt: row.lockedAt,
    submittedByType: row.submittedByType,
    submittedByName: row.submittedByName,
    submittedAt: row.submittedAt,
    updatedByType: row.updatedByType,
    updatedByName: row.updatedByName,
    updatedAt: row.updatedAt,
  };
}

export function toPublicMatchResultSummary(result: MatchResultSummary): PublicMatchResultSummary {
  return {
    matchId: result.matchId,
    outcome: result.outcome,
    winnerSide: result.winnerSide,
    sets: result.sets,
    formattedScore: result.formattedScore,
    notes: result.notes,
    isLocked: result.isLocked,
    updatedAt: result.updatedAt,
  };
}

type ResolvedResultInput = {
  outcome: MatchOutcome;
  winnerSide: MatchSide | null;
  sets: Array<MatchSetScore>;
  notes: string | null;
};

function resolveResultInput(input: MatchResultPayload): ResolvedResultInput {
  const notes = normalizeOptionalText(input.notes);
  const rawSets = input.sets.slice(0, 3);

  if (input.outcome === "walkover") {
    if (input.winnerSide !== "a" && input.winnerSide !== "b") {
      throw new AppError(
        "VALIDATION",
        "Select the winning (non-defaulting) side for a Walkover / Default.",
        "winnerSide",
      );
    }
    return {
      outcome: "walkover",
      winnerSide: input.winnerSide,
      sets: [],
      notes,
    };
  }

  if (input.outcome === "incomplete") {
    return {
      outcome: "incomplete",
      winnerSide: null,
      sets: rawSets,
      notes,
    };
  }

  if (rawSets.length === 0) {
    throw new AppError("VALIDATION", "Enter at least 1 set score for a completed Match.", "sets");
  }

  const hasAnyGames = rawSets.some((s) => s.sideAGames > 0 || s.sideBGames > 0);
  if (!hasAnyGames) {
    throw new AppError("VALIDATION", "Enter game scores for at least one set.", "sets");
  }

  const resolvedWinner = input.winnerSide ?? deriveWinnerSideFromSets(rawSets);
  if (!resolvedWinner) {
    throw new AppError("VALIDATION", "Select the winning side for a tied score.", "winnerSide");
  }

  return {
    outcome: "completed",
    winnerSide: resolvedWinner,
    sets: rawSets,
    notes,
  };
}

function requireMatchInSeason(
  db: Db,
  leagueId: string,
  seasonId: string,
  matchId: string,
): typeof match.$inferSelect {
  const [matchRow] = db
    .select()
    .from(match)
    .where(and(eq(match.id, matchId), eq(match.seasonId, seasonId), eq(match.leagueId, leagueId)))
    .limit(1)
    .all();

  if (!matchRow) {
    throw new AppError("NOT_FOUND", "Match not found in this Season.");
  }
  return matchRow;
}

export function loadMatchResultsForMatches(
  db: Db,
  matchIds: ReadonlyArray<string>,
): Map<string, MatchResultSummary> {
  if (matchIds.length === 0) {
    return new Map();
  }
  const rows = db
    .select()
    .from(matchResult)
    .where(inArray(matchResult.matchId, Array.from(matchIds)))
    .all();

  return new Map(rows.map((row) => [row.matchId, toMatchResultSummary(row)]));
}

export async function submitMatchResultAsOrganizer(
  db: Db,
  clock: Clock,
  organizerId: string,
  input: MatchResultPayload & {
    leagueId: string;
    seasonId: string;
    matchId: string;
    lock?: boolean;
  },
): Promise<MatchResultSummary> {
  await requireLeagueAccess(db, organizerId, input.leagueId);
  const matchRow = requireMatchInSeason(db, input.leagueId, input.seasonId, input.matchId);
  const resolved = resolveResultInput(input);

  const [orgUser] = db
    .select({ id: user.id, name: user.name })
    .from(user)
    .where(eq(user.id, organizerId))
    .limit(1)
    .all();
  const actorName = orgUser?.name?.trim() || "Organizer";
  const now = clock.now();

  const saved = db.transaction((tx) => {
    const [existing] = tx
      .select()
      .from(matchResult)
      .where(eq(matchResult.matchId, matchRow.id))
      .limit(1)
      .all();

    const nextLocked = input.lock !== undefined ? input.lock : (existing?.isLocked ?? false);
    const lockChanged = existing ? existing.isLocked !== nextLocked : nextLocked;
    const nextLockedByUserId = nextLocked
      ? existing?.isLocked
        ? (existing.lockedByUserId ?? organizerId)
        : organizerId
      : null;
    const nextLockedAt = nextLocked
      ? existing?.isLocked
        ? (existing.lockedAt ?? now)
        : now
      : null;

    let row: typeof matchResult.$inferSelect | undefined;
    if (existing) {
      [row] = tx
        .update(matchResult)
        .set({
          outcome: resolved.outcome,
          winnerSide: resolved.winnerSide,
          sets: resolved.sets,
          notes: resolved.notes,
          isLocked: nextLocked,
          lockedByUserId: nextLockedByUserId,
          lockedAt: nextLockedAt,
          updatedByType: "organizer",
          updatedByUserId: organizerId,
          updatedByPlayerId: null,
          updatedByName: actorName,
          updatedAt: now,
        })
        .where(eq(matchResult.id, existing.id))
        .returning()
        .all();

      tx.insert(matchResultAudit)
        .values({
          id: randomUUID(),
          matchId: matchRow.id,
          seasonId: matchRow.seasonId,
          action: "edited",
          outcome: resolved.outcome,
          winnerSide: resolved.winnerSide,
          sets: resolved.sets,
          notes: resolved.notes,
          actorType: "organizer",
          actorUserId: organizerId,
          actorPlayerId: null,
          actorName,
          createdAt: now,
        })
        .run();
    } else {
      [row] = tx
        .insert(matchResult)
        .values({
          id: randomUUID(),
          matchId: matchRow.id,
          leagueId: matchRow.leagueId,
          seasonId: matchRow.seasonId,
          leagueDayId: matchRow.leagueDayId,
          outcome: resolved.outcome,
          winnerSide: resolved.winnerSide,
          sets: resolved.sets,
          notes: resolved.notes,
          isLocked: nextLocked,
          lockedByUserId: nextLockedByUserId,
          lockedAt: nextLockedAt,
          submittedByType: "organizer",
          submittedByUserId: organizerId,
          submittedByPlayerId: null,
          submittedByName: actorName,
          submittedAt: now,
          updatedByType: "organizer",
          updatedByUserId: organizerId,
          updatedByPlayerId: null,
          updatedByName: actorName,
          updatedAt: now,
          createdAt: now,
        })
        .returning()
        .all();

      tx.insert(matchResultAudit)
        .values({
          id: randomUUID(),
          matchId: matchRow.id,
          seasonId: matchRow.seasonId,
          action: "submitted",
          outcome: resolved.outcome,
          winnerSide: resolved.winnerSide,
          sets: resolved.sets,
          notes: resolved.notes,
          actorType: "organizer",
          actorUserId: organizerId,
          actorPlayerId: null,
          actorName,
          createdAt: now,
        })
        .run();
    }

    if (lockChanged) {
      tx.insert(matchResultAudit)
        .values({
          id: randomUUID(),
          matchId: matchRow.id,
          seasonId: matchRow.seasonId,
          action: nextLocked ? "locked" : "unlocked",
          outcome: resolved.outcome,
          winnerSide: resolved.winnerSide,
          sets: resolved.sets,
          notes: resolved.notes,
          actorType: "organizer",
          actorUserId: organizerId,
          actorPlayerId: null,
          actorName,
          createdAt: now,
        })
        .run();
    }

    if (!row) {
      throw new AppError("INTERNAL", "Failed to save Match result.");
    }
    return row;
  });

  return toMatchResultSummary(saved);
}

export async function setMatchResultLockAsOrganizer(
  db: Db,
  clock: Clock,
  organizerId: string,
  input: {
    leagueId: string;
    seasonId: string;
    matchId: string;
    isLocked: boolean;
  },
): Promise<MatchResultSummary> {
  await requireLeagueAccess(db, organizerId, input.leagueId);
  const matchRow = requireMatchInSeason(db, input.leagueId, input.seasonId, input.matchId);

  const [orgUser] = db
    .select({ id: user.id, name: user.name })
    .from(user)
    .where(eq(user.id, organizerId))
    .limit(1)
    .all();
  const actorName = orgUser?.name?.trim() || "Organizer";
  const now = clock.now();

  const updated = db.transaction((tx) => {
    const [existing] = tx
      .select()
      .from(matchResult)
      .where(eq(matchResult.matchId, matchRow.id))
      .limit(1)
      .all();

    if (!existing) {
      throw new AppError("NOT_FOUND", "Record a Match result before locking it.");
    }

    if (existing.isLocked === input.isLocked) {
      return existing;
    }

    const [row] = tx
      .update(matchResult)
      .set({
        isLocked: input.isLocked,
        lockedByUserId: input.isLocked ? organizerId : null,
        lockedAt: input.isLocked ? now : null,
        updatedByType: "organizer",
        updatedByUserId: organizerId,
        updatedByPlayerId: null,
        updatedByName: actorName,
        updatedAt: now,
      })
      .where(eq(matchResult.id, existing.id))
      .returning()
      .all();

    tx.insert(matchResultAudit)
      .values({
        id: randomUUID(),
        matchId: matchRow.id,
        seasonId: matchRow.seasonId,
        action: input.isLocked ? "locked" : "unlocked",
        outcome: existing.outcome,
        winnerSide: existing.winnerSide,
        sets: existing.sets,
        notes: existing.notes,
        actorType: "organizer",
        actorUserId: organizerId,
        actorPlayerId: null,
        actorName,
        createdAt: now,
      })
      .run();

    if (!row) {
      throw new AppError("INTERNAL", "Failed to update lock status.");
    }
    return row;
  });

  return toMatchResultSummary(updated);
}

export async function clearMatchResultAsOrganizer(
  db: Db,
  clock: Clock,
  organizerId: string,
  input: {
    leagueId: string;
    seasonId: string;
    matchId: string;
  },
): Promise<void> {
  await requireLeagueAccess(db, organizerId, input.leagueId);
  const matchRow = requireMatchInSeason(db, input.leagueId, input.seasonId, input.matchId);

  const [orgUser] = db
    .select({ id: user.id, name: user.name })
    .from(user)
    .where(eq(user.id, organizerId))
    .limit(1)
    .all();
  const actorName = orgUser?.name?.trim() || "Organizer";
  const now = clock.now();

  db.transaction((tx) => {
    const [existing] = tx
      .select()
      .from(matchResult)
      .where(eq(matchResult.matchId, matchRow.id))
      .limit(1)
      .all();

    if (!existing) {
      return;
    }

    tx.delete(matchResult).where(eq(matchResult.id, existing.id)).run();

    tx.insert(matchResultAudit)
      .values({
        id: randomUUID(),
        matchId: matchRow.id,
        seasonId: matchRow.seasonId,
        action: "cleared",
        outcome: existing.outcome,
        winnerSide: existing.winnerSide,
        sets: existing.sets,
        notes: existing.notes,
        actorType: "organizer",
        actorUserId: organizerId,
        actorPlayerId: null,
        actorName,
        createdAt: now,
      })
      .run();
  });
}

export async function getMatchResultAudit(
  db: Db,
  organizerId: string,
  leagueId: string,
  seasonId: string,
  matchId: string,
): Promise<{ result: MatchResultSummary | null; audit: Array<MatchResultAuditEntry> }> {
  await requireLeagueAccess(db, organizerId, leagueId);
  requireMatchInSeason(db, leagueId, seasonId, matchId);

  const [current] = db
    .select()
    .from(matchResult)
    .where(eq(matchResult.matchId, matchId))
    .limit(1)
    .all();

  const auditRows = db
    .select()
    .from(matchResultAudit)
    .where(eq(matchResultAudit.matchId, matchId))
    .orderBy(desc(matchResultAudit.createdAt), desc(sql`rowid`))
    .all();

  return {
    result: current ? toMatchResultSummary(current) : null,
    audit: auditRows.map((row) => ({
      id: row.id,
      action: row.action,
      outcome: row.outcome,
      winnerSide: row.winnerSide,
      sets: row.sets,
      formattedScore: row.outcome
        ? formatMatchScoreDisplay(row.outcome, row.sets, row.winnerSide)
        : row.sets.length > 0
          ? formatSetsDisplay(row.sets)
          : null,
      notes: row.notes,
      actorType: row.actorType,
      actorName: row.actorName,
      createdAt: row.createdAt,
    })),
  };
}

export async function submitMatchResultAsPlayer(
  db: Db,
  clock: Clock,
  input: MatchResultPayload & { token: string; matchId: string },
): Promise<MatchResultSummary> {
  const tokenHash = hashToken(input.token);
  const [foundPlayer] = db
    .select()
    .from(player)
    .where(eq(player.magicTokenHash, tokenHash))
    .limit(1)
    .all();

  if (!foundPlayer) {
    throw new AppError("NOT_FOUND", "This personal magic link is invalid or has been revoked.");
  }
  if (!foundPlayer.active) {
    throw new AppError("FORBIDDEN", "Your Player profile is inactive in this League.");
  }

  const [matchRow] = db.select().from(match).where(eq(match.id, input.matchId)).limit(1).all();

  if (!matchRow || matchRow.leagueId !== foundPlayer.leagueId) {
    throw new AppError("NOT_FOUND", "Match not found in this League.");
  }

  const [dayRow] = db
    .select()
    .from(leagueDay)
    .where(eq(leagueDay.id, matchRow.leagueDayId))
    .limit(1)
    .all();

  if (!dayRow) {
    throw new AppError("NOT_FOUND", "League Day not found.");
  }
  if (dayRow.status === "cancelled") {
    throw new AppError("CONFLICT", "Cannot submit scores for a cancelled League Day.");
  }
  if (dayRow.lineupStatus !== "published") {
    throw new AppError("FORBIDDEN", "Scores can only be submitted after the Lineup is published.");
  }

  const [assignedSlot] = db
    .select({ id: matchSlot.id })
    .from(matchSlot)
    .where(and(eq(matchSlot.matchId, matchRow.id), eq(matchSlot.playerId, foundPlayer.id)))
    .limit(1)
    .all();

  if (!assignedSlot) {
    throw new AppError(
      "FORBIDDEN",
      "You can only submit or edit scores for Matches you are assigned to.",
    );
  }

  const resolved = resolveResultInput(input);
  const now = clock.now();

  const saved = db.transaction((tx) => {
    const [existing] = tx
      .select()
      .from(matchResult)
      .where(eq(matchResult.matchId, matchRow.id))
      .limit(1)
      .all();

    if (existing?.isLocked) {
      throw new AppError("FORBIDDEN", "This Match result has been locked by an Organizer.");
    }

    let row: typeof matchResult.$inferSelect | undefined;
    if (existing) {
      [row] = tx
        .update(matchResult)
        .set({
          outcome: resolved.outcome,
          winnerSide: resolved.winnerSide,
          sets: resolved.sets,
          notes: resolved.notes,
          updatedByType: "player",
          updatedByUserId: null,
          updatedByPlayerId: foundPlayer.id,
          updatedByName: foundPlayer.name,
          updatedAt: now,
        })
        .where(eq(matchResult.id, existing.id))
        .returning()
        .all();

      tx.insert(matchResultAudit)
        .values({
          id: randomUUID(),
          matchId: matchRow.id,
          seasonId: matchRow.seasonId,
          action: "edited",
          outcome: resolved.outcome,
          winnerSide: resolved.winnerSide,
          sets: resolved.sets,
          notes: resolved.notes,
          actorType: "player",
          actorUserId: null,
          actorPlayerId: foundPlayer.id,
          actorName: foundPlayer.name,
          createdAt: now,
        })
        .run();
    } else {
      [row] = tx
        .insert(matchResult)
        .values({
          id: randomUUID(),
          matchId: matchRow.id,
          leagueId: matchRow.leagueId,
          seasonId: matchRow.seasonId,
          leagueDayId: matchRow.leagueDayId,
          outcome: resolved.outcome,
          winnerSide: resolved.winnerSide,
          sets: resolved.sets,
          notes: resolved.notes,
          isLocked: false,
          lockedByUserId: null,
          lockedAt: null,
          submittedByType: "player",
          submittedByUserId: null,
          submittedByPlayerId: foundPlayer.id,
          submittedByName: foundPlayer.name,
          submittedAt: now,
          updatedByType: "player",
          updatedByUserId: null,
          updatedByPlayerId: foundPlayer.id,
          updatedByName: foundPlayer.name,
          updatedAt: now,
          createdAt: now,
        })
        .returning()
        .all();

      tx.insert(matchResultAudit)
        .values({
          id: randomUUID(),
          matchId: matchRow.id,
          seasonId: matchRow.seasonId,
          action: "submitted",
          outcome: resolved.outcome,
          winnerSide: resolved.winnerSide,
          sets: resolved.sets,
          notes: resolved.notes,
          actorType: "player",
          actorUserId: null,
          actorPlayerId: foundPlayer.id,
          actorName: foundPlayer.name,
          createdAt: now,
        })
        .run();
    }

    if (!row) {
      throw new AppError("INTERNAL", "Failed to save Match result.");
    }
    return row;
  });

  return toMatchResultSummary(saved);
}

export function computeSeasonStandings(db: Db, seasonId: string): SeasonStandings {
  const [seasonLeague] = db
    .select({
      seasonId: season.id,
      format: league.format,
      teamStandingsMode: league.teamStandingsMode,
    })
    .from(season)
    .innerJoin(league, eq(season.leagueId, league.id))
    .where(eq(season.id, seasonId))
    .limit(1)
    .all();

  if (!seasonLeague) {
    throw new AppError("NOT_FOUND", "Season not found.");
  }

  const resultRows = db.select().from(matchResult).where(eq(matchResult.seasonId, seasonId)).all();
  const resultsByMatchId = new Map(resultRows.map((r) => [r.matchId, r]));

  if (seasonLeague.format === "team") {
    const mode: TeamStandingsMode = seasonLeague.teamStandingsMode ?? "team_match_wins";

    const teamRows = db
      .select({ id: team.id, name: team.name })
      .from(team)
      .where(eq(team.seasonId, seasonId))
      .orderBy(asc(team.name), asc(team.createdAt))
      .all();
    const tmRows = db
      .select({ id: teamMatch.id, teamAId: teamMatch.teamAId, teamBId: teamMatch.teamBId })
      .from(teamMatch)
      .where(eq(teamMatch.seasonId, seasonId))
      .all();
    const lineMatchRows = db
      .select({ id: match.id, teamMatchId: match.teamMatchId })
      .from(match)
      .where(eq(match.seasonId, seasonId))
      .all();

    return calculateTeamStandings({
      seasonId,
      mode,
      teams: teamRows,
      teamMatches: tmRows,
      lineMatches: lineMatchRows,
      resultsByMatchId,
    });
  }

  // Pool standings: regular Pool Players only (Subs excluded from main leaderboard).
  const poolRows = db
    .select({
      playerId: player.id,
      playerName: player.name,
      skillLabel: player.skillLabel,
      isSubList: player.isSubList,
      isGuest: player.isGuest,
    })
    .from(seasonPoolMember)
    .innerJoin(player, eq(seasonPoolMember.playerId, player.id))
    .where(eq(seasonPoolMember.seasonId, seasonId))
    .orderBy(asc(player.name), asc(player.createdAt))
    .all();

  const poolMatches = db
    .select({ id: match.id, teamMatchId: match.teamMatchId })
    .from(match)
    .where(eq(match.seasonId, seasonId))
    .all();
  const poolSlots = db
    .select({ matchId: matchSlot.matchId, playerId: matchSlot.playerId, side: matchSlot.side })
    .from(matchSlot)
    .where(eq(matchSlot.seasonId, seasonId))
    .all();

  return calculatePoolStandings({
    seasonId,
    players: poolRows,
    matches: poolMatches,
    slots: poolSlots,
    resultsByMatchId,
  });
}

export async function getSeasonStandingsForOrganizer(
  db: Db,
  organizerId: string,
  leagueId: string,
  seasonId: string,
): Promise<SeasonStandings> {
  await requireLeagueAccess(db, organizerId, leagueId);
  const [seasonRow] = db
    .select({ id: season.id })
    .from(season)
    .where(and(eq(season.id, seasonId), eq(season.leagueId, leagueId)))
    .limit(1)
    .all();

  if (!seasonRow) {
    throw new AppError("NOT_FOUND", "Season not found.");
  }

  return computeSeasonStandings(db, seasonRow.id);
}
