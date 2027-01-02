import { createServerFn } from "@tanstack/react-start";
import { getRequestHeaders } from "@tanstack/react-start/server";
import { getAuth } from "#/server/auth.ts";
import { systemClock } from "#/server/clock.ts";
import { getDatabase } from "#/server/db.ts";
import { zodValidator } from "#/server/errors.ts";
import { accountAuthed } from "#/server/middleware.ts";
import { enforceAuthRateLimit, getAuthRateLimiter } from "#/server/rate-limit.ts";
import {
  organizerInviteTokenSchema,
  signUpWithOrganizerInviteSchema,
} from "./organizer-invites.schema.ts";
import {
  acceptOrganizerInvite,
  previewOrganizerInvite,
  signUpWithOrganizerInvite,
} from "./organizer-invites.server.ts";

export const previewOrganizerInviteFn = createServerFn({ method: "GET" })
  .validator(zodValidator(organizerInviteTokenSchema))
  .handler(async ({ data }) => {
    return previewOrganizerInvite(getDatabase().db, systemClock, data.token);
  });

export const acceptOrganizerInviteFn = createServerFn({ method: "POST" })
  .middleware([accountAuthed])
  .validator(zodValidator(organizerInviteTokenSchema))
  .handler(async ({ context, data }) => {
    return acceptOrganizerInvite(getDatabase().db, systemClock, context.account.id, data.token);
  });

export const signUpWithOrganizerInviteFn = createServerFn({ method: "POST" })
  .validator(zodValidator(signUpWithOrganizerInviteSchema))
  .handler(async ({ data }) => {
    const headers = getRequestHeaders();
    enforceAuthRateLimit(getAuthRateLimiter(), "sign_up", headers, data.email);
    const result = await signUpWithOrganizerInvite(
      getAuth(),
      getDatabase().db,
      systemClock,
      data,
      headers,
    );
    return { organizer: result.organizer, account: result.account };
  });
