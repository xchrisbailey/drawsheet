import { z } from "zod";
import { signUpSchema } from "#/features/auth/auth.schema.ts";
import { GENDER_CATEGORIES } from "#/server/schema.ts";
import { feeInputSchema } from "./fees.ts";

const TIMEZONES: ReadonlyArray<string> = (() => {
  try {
    return Intl.supportedValuesOf("timeZone");
  } catch {
    return ["UTC", "America/New_York", "America/Chicago", "America/Denver", "America/Los_Angeles"];
  }
})();

const TIMEZONE_SET = new Set<string>([...TIMEZONES, "UTC"]);

export const SUPPORTED_TIMEZONES: ReadonlyArray<string> = TIMEZONES;

export function isValidIanaTimeZone(value: string): boolean {
  if (!TIMEZONE_SET.has(value)) {
    return false;
  }
  try {
    new Intl.DateTimeFormat("en-US", { timeZone: value });
    return true;
  } catch {
    return false;
  }
}

export const courtSlotSchema = z.object({
  court: z.string().trim().min(1, "Enter a court name.").max(60, "Court name is too long."),
  startTime: z
    .string()
    .trim()
    .regex(/^([01]\d|2[0-3]):[0-5]\d$/, "Use 24-hour HH:MM time (for example 18:30)."),
});

export const leagueInputSchema = z
  .object({
    name: z.string().trim().min(1, "Enter a League name.").max(100, "League name is too long."),
    discipline: z.enum(["singles", "doubles"]),
    format: z.enum(["team", "pool"]),
    // Optional so existing callers keep defaulting to Open; the server resolves it.
    genderCategory: z.enum(GENDER_CATEGORIES).optional(),
    timezone: z
      .string()
      .trim()
      .min(1, "Select an IANA Timezone.")
      .refine(isValidIanaTimeZone, "Select a valid IANA Timezone."),
    defaultVenue: z
      .string()
      .trim()
      .min(1, "Enter a default venue name.")
      .max(120, "Venue name is too long."),
    defaultCourtSlots: z
      .array(courtSlotSchema)
      .min(1, "Add at least one court-and-time slot.")
      .max(30, "Maximum 30 default court slots."),
    teamLinesPerMatch: z.number().int().min(1).max(12).nullable().optional(),
    teamStandingsMode: z.enum(["team_match_wins", "total_line_wins"]).nullable().optional(),
    defaultAskDaysBefore: z
      .number()
      .int("Ask offset must be a whole number of days.")
      .min(0, "Ask offset cannot be negative.")
      .max(30, "Ask offset cannot exceed 30 days."),
    defaultReminderDaysBefore: z
      .number()
      .int("Reminder offset must be a whole number of days.")
      .min(0, "Reminder offset cannot be negative.")
      .max(30, "Reminder offset cannot exceed 30 days."),
    // Optional so existing callers that omit a Fee keep defaulting to No Fee.
    fee: feeInputSchema.optional(),
  })
  .superRefine((data, ctx) => {
    if (data.format === "team") {
      if (data.teamLinesPerMatch === null || data.teamLinesPerMatch === undefined) {
        ctx.addIssue({
          code: "custom",
          path: ["teamLinesPerMatch"],
          message: "Specify the number of Lines per Team Match.",
        });
      }
      if (data.teamStandingsMode === null || data.teamStandingsMode === undefined) {
        ctx.addIssue({
          code: "custom",
          path: ["teamStandingsMode"],
          message: "Select how Team standings are ranked.",
        });
      }
    }

    if (data.defaultReminderDaysBefore > data.defaultAskDaysBefore) {
      ctx.addIssue({
        code: "custom",
        path: ["defaultReminderDaysBefore"],
        message: "Reminder days before cannot exceed ask days before.",
      });
    }

    if (data.discipline === "singles" && data.genderCategory === "mixed") {
      ctx.addIssue({
        code: "custom",
        path: ["genderCategory"],
        message: "Mixed is only available for doubles Leagues.",
      });
    }

    const seenSlots = new Set<string>();
    for (let i = 0; i < data.defaultCourtSlots.length; i++) {
      const slot = data.defaultCourtSlots[i];
      if (!slot) {
        continue;
      }
      const key = `${slot.court.toLowerCase()}@@${slot.startTime}`;
      if (seenSlots.has(key)) {
        ctx.addIssue({
          code: "custom",
          path: ["defaultCourtSlots", i],
          message: `Duplicate court and time slot: ${slot.court} at ${slot.startTime}.`,
        });
      }
      seenSlots.add(key);
    }
  });

export type LeagueInput = z.infer<typeof leagueInputSchema>;

export const leagueIdSchema = z.object({
  leagueId: z.string().min(1),
});

export const updateLeagueSchema = leagueInputSchema.and(leagueIdSchema);

export const inviteTokenSchema = z.object({
  token: z.string().trim().min(1, "Invite token is missing."),
});

export const signUpWithCoOrganizerInviteSchema = signUpSchema.extend({
  token: z.string().trim().min(1, "Invite token is missing."),
});

export type SignUpWithCoOrganizerInviteInput = z.infer<typeof signUpWithCoOrganizerInviteSchema>;

export const revokeInviteSchema = z.object({
  leagueId: z.string().min(1),
  inviteId: z.string().min(1),
});

export const removeOrganizerSchema = z.object({
  leagueId: z.string().min(1),
  targetUserId: z.string().min(1),
});
