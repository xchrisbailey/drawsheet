import { z } from "zod";
import { PLAYER_GENDERS } from "#/server/schema.ts";

export const PLAYER_NOTIFICATION_CHANNELS = ["sms", "email", "both"] as const;

const EMAIL_SCHEMA = z.email("Enter a valid email address.");

export function normalizeOptionalText(value: string | null | undefined): string | null {
  if (typeof value !== "string") {
    return null;
  }
  const trimmed = value.trim();
  return trimmed.length > 0 ? trimmed : null;
}

export function normalizeEmail(value: string | null | undefined): string | null {
  const trimmed = normalizeOptionalText(value);
  return trimmed ? trimmed.toLowerCase() : null;
}

export function isValidEmail(value: string): boolean {
  return EMAIL_SCHEMA.safeParse(value.trim()).success;
}

export function isValidPhone(value: string): boolean {
  const trimmed = value.trim();
  if (!/^[\d\s().+-]+$/.test(trimmed)) {
    return false;
  }
  const digits = trimmed.replaceAll(/\D/g, "");
  return digits.length >= 7 && digits.length <= 15;
}

export function normalizePhoneKey(value: string | null | undefined): string | null {
  const trimmed = normalizeOptionalText(value);
  if (!trimmed) {
    return null;
  }
  const digits = trimmed.replaceAll(/\D/g, "");
  if (!digits) {
    return null;
  }
  if (trimmed.startsWith("+") && !trimmed.startsWith("+1")) {
    return `+${digits}`;
  }
  if (digits.length === 11 && digits.startsWith("1")) {
    return digits.slice(1);
  }
  return digits;
}

export const optionalEmailSchema = z
  .string()
  .trim()
  .max(254, "Email address is too long.")
  .nullable()
  .optional()
  .transform((v) => normalizeOptionalText(v))
  .refine((v) => v === null || isValidEmail(v), "Enter a valid email address.");

export const optionalPhoneSchema = z
  .string()
  .trim()
  .max(30, "Phone number is too long.")
  .nullable()
  .optional()
  .transform((v) => normalizeOptionalText(v))
  .refine((v) => v === null || isValidPhone(v), "Enter a valid phone number.");

export const optionalSkillLabelSchema = z
  .string()
  .trim()
  .max(40, "Skill label must be 40 characters or fewer.")
  .nullable()
  .optional()
  .transform((v) => normalizeOptionalText(v));

function playerFields(allowNoContact: boolean) {
  return z
    .object({
      name: z
        .string()
        .trim()
        .min(1, "Enter the Player's name.")
        .max(100, "Player name must be 100 characters or fewer."),
      email: optionalEmailSchema,
      phone: optionalPhoneSchema,
      preferredChannel: z.enum(PLAYER_NOTIFICATION_CHANNELS),
      skillLabel: optionalSkillLabelSchema,
      // Create defaults to Not set; update keeps whatever the Organizer already recorded.
      gender: z.enum(PLAYER_GENDERS).optional(),
      isSubList: z.boolean().optional().default(false),
    })
    .superRefine((data, ctx) => {
      if (allowNoContact && !data.email && !data.phone) {
        return;
      }
      if ((data.preferredChannel === "email" || data.preferredChannel === "both") && !data.email) {
        ctx.addIssue({
          code: "custom",
          path: ["email"],
          message:
            data.preferredChannel === "both"
              ? "Enter an email address when preferred channel is Both."
              : "Enter an email address for email notifications.",
        });
      }
      if ((data.preferredChannel === "sms" || data.preferredChannel === "both") && !data.phone) {
        ctx.addIssue({
          code: "custom",
          path: ["phone"],
          message:
            data.preferredChannel === "both"
              ? "Enter a phone number when preferred channel is Both."
              : "Enter a phone number for SMS notifications.",
        });
      }
    });
}
export const playerInputSchema = playerFields(false);
export const editPlayerInputSchema = playerFields(true);
export type PlayerInput = z.input<typeof playerInputSchema>;
export type ParsedPlayerInput = z.output<typeof playerInputSchema>;

export const createPlayerSchema = playerInputSchema.and(
  z.object({
    leagueId: z.string().min(1),
  }),
);

export const updatePlayerSchema = editPlayerInputSchema.and(
  z.object({
    leagueId: z.string().min(1),
    playerId: z.string().min(1),
  }),
);

export const playerActionSchema = z.object({
  leagueId: z.string().min(1),
  playerId: z.string().min(1),
});

export const setPlayerActiveSchema = z.object({
  leagueId: z.string().min(1),
  playerId: z.string().min(1),
  active: z.boolean(),
});

export const setPlayerSubListSchema = z.object({
  leagueId: z.string().min(1),
  playerId: z.string().min(1),
  isSubList: z.boolean(),
});

export const bulkImportPlayersSchema = z.object({
  leagueId: z.string().min(1),
  rawText: z.string().max(100_000, "Import text is too large."),
  isSubList: z.boolean().optional().default(false),
});

export type BulkImportInput = z.input<typeof bulkImportPlayersSchema>;

export const playerMagicTokenSchema = z.object({
  token: z.string().trim().min(1, "Magic link token is missing."),
});
