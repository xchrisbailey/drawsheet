import { z } from "zod";

/**
 * How a Player enters a Season from a public recruitment listing: instant entry
 * adds them to the roster right away, while approval leaves them as an
 * application for an Organizer to review.
 */
export const RECRUITMENT_ENTRY_MODES = ["approval", "instant"] as const;
export type RecruitmentEntryMode = (typeof RECRUITMENT_ENTRY_MODES)[number];

export const recruitmentEntrySchema = z.enum(RECRUITMENT_ENTRY_MODES);

export const recruitmentSeasonKeySchema = z.object({
  leagueId: z.string().min(1),
  seasonId: z.string().min(1),
});

export type RecruitmentSeasonKeyInput = z.input<typeof recruitmentSeasonKeySchema>;

export const updateRecruitmentSettingsSchema = recruitmentSeasonKeySchema.extend({
  listed: z.boolean(),
  location: z
    .string()
    .trim()
    .min(1, "Enter where this Season plays.")
    .max(200, "Location must be 200 characters or fewer."),
  schedule: z
    .string()
    .trim()
    .min(1, "Describe when this Season plays.")
    .max(300, "Schedule must be 300 characters or fewer."),
  level: z
    .string()
    .trim()
    .min(1, "Describe the expected rating level.")
    .max(120, "Rating expectations must be 120 characters or fewer."),
  capacity: z
    .number("Enter the total regular roster capacity.")
    .int("Capacity must be a whole number of Players.")
    .min(1, "Capacity must be at least 1.")
    .max(1000, "Capacity cannot exceed 1000 Players."),
  subOpen: z.boolean(),
  entry: recruitmentEntrySchema,
});

export type UpdateRecruitmentSettingsInput = z.input<typeof updateRecruitmentSettingsSchema>;
export type ParsedUpdateRecruitmentSettingsInput = z.output<typeof updateRecruitmentSettingsSchema>;

export const closeRecruitmentSchema = recruitmentSeasonKeySchema;
