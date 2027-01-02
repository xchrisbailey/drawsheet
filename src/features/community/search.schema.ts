import { z } from "zod";
import { PLAYING_PREFERENCES } from "./profile.schema.ts";

export const INVITATION_KINDS = ["regular", "sub"] as const;
export const invitationKindSchema = z.enum(INVITATION_KINDS);
export type InvitationKind = z.infer<typeof invitationKindSchema>;

export const seasonSearchKeySchema = z.object({
  leagueId: z.string().min(1),
  seasonId: z.string().min(1),
});

export type SeasonSearchKeyInput = z.input<typeof seasonSearchKeySchema>;

const searchFilterFields = {
  location: z.string().trim().max(120).optional(),
  availability: z.string().trim().max(200).optional(),
  preference: z.enum(PLAYING_PREFERENCES).optional(),
  minNtrp: z.number().min(1).max(7).optional(),
  maxNtrp: z.number().min(1).max(7).optional(),
  minUtr: z.number().min(1).max(16.5).optional(),
  maxUtr: z.number().min(1).max(16.5).optional(),
  kind: invitationKindSchema.optional(),
};

function validateRatingRanges(
  value: {
    minNtrp?: number;
    maxNtrp?: number;
    minUtr?: number;
    maxUtr?: number;
  },
  ctx: z.RefinementCtx,
) {
  if (value.minNtrp !== undefined && value.maxNtrp !== undefined && value.minNtrp > value.maxNtrp) {
    ctx.addIssue({
      code: "custom",
      message: "Minimum NTRP cannot be greater than maximum NTRP.",
      path: ["minNtrp"],
    });
  }
  if (value.minUtr !== undefined && value.maxUtr !== undefined && value.minUtr > value.maxUtr) {
    ctx.addIssue({
      code: "custom",
      message: "Minimum UTR cannot be greater than maximum UTR.",
      path: ["minUtr"],
    });
  }
}

export const playerSearchFiltersSchema = z
  .object(searchFilterFields)
  .superRefine(validateRatingRanges);

export type PlayerSearchFilters = z.infer<typeof playerSearchFiltersSchema>;

export const playerSearchSchema = z
  .object({
    leagueId: z.string().min(1),
    seasonId: z.string().min(1),
    ...searchFilterFields,
  })
  .superRefine(validateRatingRanges);

export type PlayerSearchRequest = z.input<typeof playerSearchSchema>;

export const sendRecruitmentInviteSchema = seasonSearchKeySchema.extend({
  searchId: z.string().trim().min(1).max(256),
  kind: invitationKindSchema,
});

export type SendRecruitmentInviteInput = z.input<typeof sendRecruitmentInviteSchema>;

export const invitationKeySchema = seasonSearchKeySchema.extend({
  inviteId: z.string().min(1),
});

export type InvitationKeyInput = z.input<typeof invitationKeySchema>;
