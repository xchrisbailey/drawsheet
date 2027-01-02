import { z } from "zod";
import { SUB_INVITE_DECISIONS } from "#/features/subs/subs.schema.ts";

export const respondToMatchOfferSchema = z.object({
  inviteId: z.string().trim().min(1, "Match offer is missing."),
  decision: z.enum(SUB_INVITE_DECISIONS),
});

export type RespondToMatchOfferInput = z.input<typeof respondToMatchOfferSchema>;
export type ParsedRespondToMatchOfferInput = z.output<typeof respondToMatchOfferSchema>;
