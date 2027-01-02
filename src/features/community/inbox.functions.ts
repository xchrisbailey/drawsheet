import { createServerFn } from "@tanstack/react-start";
import { systemClock } from "#/server/clock.ts";
import { getDatabase } from "#/server/db.ts";
import { zodValidator } from "#/server/errors.ts";
import { playerAuthed } from "#/server/middleware.ts";
import { inboxInvitationKeySchema, inboxSeasonKeySchema } from "./inbox.schema.ts";
import {
  acceptInboxInvitation,
  declineInboxInvitation,
  listPlayerInbox,
  withdrawInboxApplication,
  withdrawInboxSubEnrollment,
} from "./inbox.server.ts";

export const getPlayerInboxFn = createServerFn({ method: "GET" })
  .middleware([playerAuthed])
  .handler(({ context }) => listPlayerInbox(getDatabase().db, context.account.id, systemClock));

export const acceptInboxInvitationFn = createServerFn({ method: "POST" })
  .middleware([playerAuthed])
  .validator(zodValidator(inboxInvitationKeySchema))
  .handler(({ context, data }) => {
    acceptInboxInvitation(getDatabase().db, systemClock, context.account.id, data.inviteId);
  });

export const declineInboxInvitationFn = createServerFn({ method: "POST" })
  .middleware([playerAuthed])
  .validator(zodValidator(inboxInvitationKeySchema))
  .handler(({ context, data }) => {
    declineInboxInvitation(getDatabase().db, systemClock, context.account.id, data.inviteId);
  });

export const withdrawInboxApplicationFn = createServerFn({ method: "POST" })
  .middleware([playerAuthed])
  .validator(zodValidator(inboxSeasonKeySchema))
  .handler(({ context, data }) => {
    withdrawInboxApplication(getDatabase().db, context.account.id, data.seasonId);
  });

export const withdrawInboxSubEnrollmentFn = createServerFn({ method: "POST" })
  .middleware([playerAuthed])
  .validator(zodValidator(inboxSeasonKeySchema))
  .handler(({ context, data }) => {
    withdrawInboxSubEnrollment(getDatabase().db, context.account.id, data.seasonId);
  });
