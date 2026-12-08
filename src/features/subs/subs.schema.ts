import { z } from "zod";
import {
  optionalEmailSchema,
  optionalPhoneSchema,
  optionalSkillLabelSchema,
  PLAYER_NOTIFICATION_CHANNELS,
} from "#/features/players/players.schema.ts";

const TIME_24H_REGEX = /^([01]\d|2[0-3]):([0-5]\d)$/;

export const SUB_INVITE_DECISIONS = ["accept", "decline"] as const;
export type SubInviteDecision = (typeof SUB_INVITE_DECISIONS)[number];

export const slotTargetSchema = z.discriminatedUnion("kind", [
  z.object({
    kind: z.literal("slot_id"),
    slotId: z.string().min(1),
  }),
  z.object({
    kind: z.literal("team_line_slot"),
    teamMatchId: z.string().min(1),
    lineNumber: z.number().int().min(1).max(20),
    side: z.enum(["a", "b"]),
    position: z.number().int().min(1).max(2),
  }),
  z.object({
    kind: z.literal("pool_match_slot"),
    matchId: z.string().min(1).nullable().optional(),
    court: z.string().trim().min(1, "Court is required."),
    startTime: z.string().regex(TIME_24H_REGEX, "Start time must be in 24-hour HH:MM format."),
    sortOrder: z.number().int().min(0).default(0),
    side: z.enum(["a", "b"]),
    position: z.number().int().min(1).max(2),
  }),
]);

export type SlotTargetInput = z.input<typeof slotTargetSchema>;
export type SlotTarget = z.output<typeof slotTargetSchema>;

export const quickAddGuestSubSchema = z
  .object({
    leagueId: z.string().min(1),
    name: z
      .string()
      .trim()
      .min(1, "Enter the guest Sub's name.")
      .max(100, "Guest Sub name must be 100 characters or fewer."),
    email: optionalEmailSchema,
    phone: optionalPhoneSchema,
    skillLabel: optionalSkillLabelSchema,
    preferredChannel: z.enum(PLAYER_NOTIFICATION_CHANNELS).optional(),
  })
  .superRefine((data, ctx) => {
    if (!data.email && !data.phone) {
      ctx.addIssue({
        code: "custom",
        path: ["phone"],
        message: "Enter a phone number or email address for the guest Sub.",
      });
    }
    if (data.preferredChannel === "email" && !data.email) {
      ctx.addIssue({
        code: "custom",
        path: ["email"],
        message: "Enter an email address for email notifications.",
      });
    }
    if (data.preferredChannel === "sms" && !data.phone) {
      ctx.addIssue({
        code: "custom",
        path: ["phone"],
        message: "Enter a phone number for SMS notifications.",
      });
    }
    if (data.preferredChannel === "both") {
      if (!data.email) {
        ctx.addIssue({
          code: "custom",
          path: ["email"],
          message: "Enter an email address when preferred channel is Both.",
        });
      }
      if (!data.phone) {
        ctx.addIssue({
          code: "custom",
          path: ["phone"],
          message: "Enter a phone number when preferred channel is Both.",
        });
      }
    }
  });

export type QuickAddGuestSubInput = z.input<typeof quickAddGuestSubSchema>;
export type ParsedQuickAddGuestSubInput = z.output<typeof quickAddGuestSubSchema>;

export const assignSubToSlotSchema = z.object({
  leagueId: z.string().min(1),
  seasonId: z.string().min(1),
  leagueDayId: z.string().min(1),
  slotTarget: slotTargetSchema,
  subPlayerId: z.string().min(1, "Select a Sub candidate."),
  notifyMatchPlayers: z.boolean().default(false),
  notifySub: z.boolean().default(false),
});

export type AssignSubToSlotInput = z.input<typeof assignSubToSlotSchema>;
export type ParsedAssignSubToSlotInput = z.output<typeof assignSubToSlotSchema>;

export const sendSubInviteSchema = z.object({
  leagueId: z.string().min(1),
  seasonId: z.string().min(1),
  leagueDayId: z.string().min(1),
  slotTarget: slotTargetSchema,
  subPlayerId: z.string().min(1, "Select a Sub candidate."),
  notifyMatchPlayersOnAccept: z.boolean().default(false),
});

export type SendSubInviteInput = z.input<typeof sendSubInviteSchema>;
export type ParsedSendSubInviteInput = z.output<typeof sendSubInviteSchema>;

export const cancelSubInviteSchema = z.object({
  leagueId: z.string().min(1),
  seasonId: z.string().min(1),
  leagueDayId: z.string().min(1),
  inviteId: z.string().min(1),
});

export type CancelSubInviteInput = z.input<typeof cancelSubInviteSchema>;

export const subInviteTokenSchema = z.object({
  token: z.string().trim().min(1, "Sub invite token is missing."),
});

export const respondToSubInviteSchema = z.object({
  token: z.string().trim().min(1, "Sub invite token is missing."),
  decision: z.enum(SUB_INVITE_DECISIONS),
});

export type RespondToSubInviteInput = z.input<typeof respondToSubInviteSchema>;
