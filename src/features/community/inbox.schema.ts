import { z } from "zod";

export const inboxInvitationKeySchema = z.object({
  inviteId: z.string().trim().min(1, "Invitation is missing."),
});

export type InboxInvitationKeyInput = z.input<typeof inboxInvitationKeySchema>;

export const inboxSeasonKeySchema = z.object({
  seasonId: z.string().trim().min(1, "Season is missing."),
});

export type InboxSeasonKeyInput = z.input<typeof inboxSeasonKeySchema>;
