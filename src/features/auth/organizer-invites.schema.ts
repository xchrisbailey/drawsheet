import { z } from "zod";
import { signUpSchema } from "./auth.schema.ts";

export const organizerInviteTokenSchema = z.object({
  token: z.string().trim().min(1, "Invite token is missing."),
});

export const createOrganizerInviteSchema = z.object({
  email: z
    .email("Enter a valid email address.")
    .transform((value) => value.trim().toLowerCase())
    .nullable()
    .optional(),
  expiresInDays: z
    .number()
    .int("Expiry days must be a whole number.")
    .min(1, "Expiry must be at least 1 day.")
    .max(90, "Expiry cannot exceed 90 days.")
    .optional(),
  note: z
    .string()
    .trim()
    .max(240, "Note cannot exceed 240 characters.")
    .transform((value) => (value.length > 0 ? value : null))
    .nullable()
    .optional(),
});

export const signUpWithOrganizerInviteSchema = signUpSchema.extend({
  token: z.string().trim().min(1, "Invite token is missing."),
});

export type CreateOrganizerInviteInput = z.infer<typeof createOrganizerInviteSchema>;
export type SignUpWithOrganizerInviteInput = z.infer<typeof signUpWithOrganizerInviteSchema>;
