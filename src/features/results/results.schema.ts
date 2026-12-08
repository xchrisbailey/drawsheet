import { z } from "zod";
import type {
  MatchOutcome,
  MatchResultActorType,
  MatchResultAuditAction,
  MatchSetScore,
  MatchSide,
  TeamStandingsMode,
} from "#/server/schema.ts";

export const MATCH_OUTCOMES = ["completed", "walkover", "incomplete"] as const;

export const matchSetScoreSchema = z.object({
  sideAGames: z
    .number()
    .int("Set games must be a whole number.")
    .min(0, "Games must be 0 or greater.")
    .max(99, "Games must be 99 or fewer."),
  sideBGames: z
    .number()
    .int("Set games must be a whole number.")
    .min(0, "Games must be 0 or greater.")
    .max(99, "Games must be 99 or fewer."),
});

export const matchResultPayloadSchema = z.object({
  outcome: z.enum(MATCH_OUTCOMES),
  winnerSide: z.enum(["a", "b"]).nullable().optional(),
  sets: z.array(matchSetScoreSchema).max(3, "Enter at most 3 sets.").default([]),
  notes: z.string().trim().max(240, "Notes must be 240 characters or fewer.").nullable().optional(),
});

export type MatchResultPayloadInput = z.input<typeof matchResultPayloadSchema>;
export type MatchResultPayload = z.infer<typeof matchResultPayloadSchema>;

export const organizerSubmitMatchResultSchema = matchResultPayloadSchema.extend({
  leagueId: z.string().min(1),
  seasonId: z.string().min(1),
  matchId: z.string().min(1),
  lock: z.boolean().optional(),
});

export type OrganizerSubmitMatchResultInput = z.input<typeof organizerSubmitMatchResultSchema>;

export const organizerMatchResultLockSchema = z.object({
  leagueId: z.string().min(1),
  seasonId: z.string().min(1),
  matchId: z.string().min(1),
  isLocked: z.boolean(),
});

export type OrganizerMatchResultLockInput = z.infer<typeof organizerMatchResultLockSchema>;

export const organizerMatchResultKeySchema = z.object({
  leagueId: z.string().min(1),
  seasonId: z.string().min(1),
  matchId: z.string().min(1),
});

export type OrganizerMatchResultKeyInput = z.infer<typeof organizerMatchResultKeySchema>;

export const seasonStandingsKeySchema = z.object({
  leagueId: z.string().min(1),
  seasonId: z.string().min(1),
});

export type SeasonStandingsKeyInput = z.infer<typeof seasonStandingsKeySchema>;

export const playerSubmitMatchResultSchema = matchResultPayloadSchema.extend({
  token: z.string().trim().min(1, "Magic link token is required."),
  matchId: z.string().min(1),
});

export type PlayerSubmitMatchResultInput = z.input<typeof playerSubmitMatchResultSchema>;

export type MatchResultSummary = {
  matchId: string;
  outcome: MatchOutcome;
  winnerSide: MatchSide | null;
  sets: Array<MatchSetScore>;
  formattedScore: string;
  notes: string | null;
  isLocked: boolean;
  lockedAt: Date | null;
  submittedByType: MatchResultActorType;
  submittedByName: string;
  submittedAt: Date;
  updatedByType: MatchResultActorType;
  updatedByName: string;
  updatedAt: Date;
};

export type PublicMatchResultSummary = {
  matchId: string;
  outcome: MatchOutcome;
  winnerSide: MatchSide | null;
  sets: Array<MatchSetScore>;
  formattedScore: string;
  notes: string | null;
  isLocked: boolean;
  updatedAt: Date;
};

export type MatchResultAuditEntry = {
  id: string;
  action: MatchResultAuditAction;
  outcome: MatchOutcome | null;
  winnerSide: MatchSide | null;
  sets: Array<MatchSetScore>;
  formattedScore: string | null;
  notes: string | null;
  actorType: MatchResultActorType;
  actorName: string;
  createdAt: Date;
};

export type TeamStandingRow = {
  rank: number;
  teamId: string;
  teamName: string;
  teamMatchWins: number;
  teamMatchLosses: number;
  teamMatchTies: number;
  teamMatchPlayed: number;
  lineWins: number;
  lineLosses: number;
  setsWon: number;
  setsLost: number;
  setDiff: number;
  gamesWon: number;
  gamesLost: number;
  gameDiff: number;
  winPct: number;
};

export type PoolStandingRow = {
  rank: number;
  playerId: string;
  playerName: string;
  skillLabel: string | null;
  matchesPlayed: number;
  wins: number;
  losses: number;
  winPct: number;
  gamesWon: number;
  gamesLost: number;
  gamesWonPct: number;
  gameDiff: number;
};

export type SeasonStandings =
  | {
      format: "team";
      seasonId: string;
      teamStandingsMode: TeamStandingsMode;
      completedMatchesCount: number;
      rows: Array<TeamStandingRow>;
    }
  | {
      format: "pool";
      seasonId: string;
      completedMatchesCount: number;
      rows: Array<PoolStandingRow>;
    };

export function formatSetsDisplay(sets: ReadonlyArray<MatchSetScore>): string {
  return sets.map((s) => `${s.sideAGames}-${s.sideBGames}`).join(", ");
}

export function formatMatchScoreDisplay(
  outcome: MatchOutcome,
  sets: ReadonlyArray<MatchSetScore>,
  winnerSide: MatchSide | null,
  sideLabels?: { sideA: string; sideB: string },
): string {
  if (outcome === "walkover") {
    if (winnerSide && sideLabels) {
      const winnerLabel = winnerSide === "a" ? sideLabels.sideA : sideLabels.sideB;
      return `Walkover · ${winnerLabel}`;
    }
    return winnerSide === "a"
      ? "Walkover (Side A)"
      : winnerSide === "b"
        ? "Walkover (Side B)"
        : "Walkover / Default";
  }

  const setsText = formatSetsDisplay(sets);
  if (outcome === "incomplete") {
    return setsText ? `${setsText} (Incomplete)` : "Incomplete";
  }

  return setsText || "Completed";
}

export function deriveWinnerSideFromSets(sets: ReadonlyArray<MatchSetScore>): MatchSide | null {
  let setsWonA = 0;
  let setsWonB = 0;
  let gamesA = 0;
  let gamesB = 0;

  for (const s of sets) {
    gamesA += s.sideAGames;
    gamesB += s.sideBGames;
    if (s.sideAGames > s.sideBGames) {
      setsWonA += 1;
    } else if (s.sideBGames > s.sideAGames) {
      setsWonB += 1;
    }
  }

  if (setsWonA !== setsWonB) {
    return setsWonA > setsWonB ? "a" : "b";
  }
  if (gamesA !== gamesB) {
    return gamesA > gamesB ? "a" : "b";
  }
  return null;
}

export function formatStandingPercentage(value: number, hasMatches: boolean): string {
  if (!hasMatches) {
    return "—";
  }
  return `${(value * 100).toFixed(1)}%`;
}

export function formatSignedDiff(diff: number): string {
  if (diff > 0) {
    return `+${diff}`;
  }
  return String(diff);
}
