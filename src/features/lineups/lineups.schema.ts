import { z } from "zod";

export const NOTIFICATION_SCOPES = ["affected_matches", "team", "league"] as const;
export type NotificationScope = (typeof NOTIFICATION_SCOPES)[number];

const TIME_24H_REGEX = /^([01]\d|2[0-3]):([0-5]\d)$/;

export const leagueDayLineupKeySchema = z.object({
  leagueId: z.string().min(1),
  seasonId: z.string().min(1),
  leagueDayId: z.string().min(1),
});

export type LeagueDayLineupKeyInput = z.infer<typeof leagueDayLineupKeySchema>;

export const teamLineInputSchema = z.object({
  teamMatchId: z.string().min(1),
  lineNumber: z.number().int().min(1).max(20),
  court: z.string().trim().min(1).nullable().optional(),
  startTime: z
    .string()
    .regex(TIME_24H_REGEX, "Start time must be in 24-hour HH:MM format.")
    .nullable()
    .optional(),
  sideAPlayerIds: z.array(z.string().min(1).nullable()).min(1).max(2),
  sideBPlayerIds: z.array(z.string().min(1).nullable()).min(1).max(2),
});

export type TeamLineInput = z.infer<typeof teamLineInputSchema>;

export const poolMatchInputSchema = z.object({
  matchId: z.string().min(1).nullable().optional(),
  court: z.string().trim().min(1, "Court is required."),
  startTime: z.string().regex(TIME_24H_REGEX, "Start time must be in 24-hour HH:MM format."),
  sideAPlayerIds: z.array(z.string().min(1).nullable()).min(1).max(2),
  sideBPlayerIds: z.array(z.string().min(1).nullable()).min(1).max(2),
});

export type PoolMatchInput = z.infer<typeof poolMatchInputSchema>;

export const saveDraftLineupSchema = z.object({
  leagueId: z.string().min(1),
  seasonId: z.string().min(1),
  leagueDayId: z.string().min(1),
  teamLines: z.array(teamLineInputSchema).max(200, "Too many Team Lines (maximum 200).").optional(),
  poolMatches: z
    .array(poolMatchInputSchema)
    .max(60, "Too many Pool Matches (maximum 60).")
    .optional(),
  poolByePlayerIds: z
    .array(z.string().min(1))
    .max(200, "Too many Bye Players (maximum 200).")
    .optional(),
});

export type SaveDraftLineupInput = z.infer<typeof saveDraftLineupSchema>;

export const publishLineupSchema = z.object({
  leagueId: z.string().min(1),
  seasonId: z.string().min(1),
  leagueDayId: z.string().min(1),
  notifyByePlayers: z.boolean().default(false),
});

export type PublishLineupInput = z.input<typeof publishLineupSchema>;

export const updatePublishedLineupSchema = saveDraftLineupSchema.extend({
  notificationScope: z.enum(NOTIFICATION_SCOPES).default("affected_matches"),
});

export type UpdatePublishedLineupInput = z.input<typeof updatePublishedLineupSchema>;

export const autoSuggestLineupSchema = leagueDayLineupKeySchema.extend({
  poolCourtSlots: z
    .array(
      z.object({
        court: z.string().trim().min(1, "Court is required."),
        startTime: z.string().regex(TIME_24H_REGEX, "Start time must be in 24-hour HH:MM format."),
      }),
    )
    .max(30, "Maximum 30 court slots.")
    .optional(),
});

export type AutoSuggestLineupInput = z.input<typeof autoSuggestLineupSchema>;
