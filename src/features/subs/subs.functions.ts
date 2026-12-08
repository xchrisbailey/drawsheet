import { createServerFn } from "@tanstack/react-start";
import { systemClock } from "#/server/clock.ts";
import { getDatabase } from "#/server/db.ts";
import { baseUrl } from "#/server/env.ts";
import { zodValidator } from "#/server/errors.ts";
import { authed } from "#/server/middleware.ts";
import { getNotificationTransport } from "#/server/notifications.ts";
import {
  assignSubToSlotSchema,
  cancelSubInviteSchema,
  quickAddGuestSubSchema,
  respondToSubInviteSchema,
  sendSubInviteSchema,
  subInviteTokenSchema,
} from "./subs.schema.ts";
import {
  assignSubToSlot,
  cancelSubInvite,
  getSubInviteByToken,
  quickAddGuestSub,
  respondToSubInvite,
  sendSubInvite,
} from "./subs.server.ts";

export const quickAddGuestSubFn = createServerFn({ method: "POST" })
  .middleware([authed])
  .validator(zodValidator(quickAddGuestSubSchema))
  .handler(async ({ context, data }) => {
    return quickAddGuestSub(
      getDatabase().db,
      systemClock,
      context.organizer.id,
      data.leagueId,
      data,
      baseUrl(),
    );
  });

export const assignSubToSlotFn = createServerFn({ method: "POST" })
  .middleware([authed])
  .validator(zodValidator(assignSubToSlotSchema))
  .handler(async ({ context, data }) => {
    return assignSubToSlot(
      getDatabase().db,
      systemClock,
      getNotificationTransport(),
      context.organizer.id,
      data.leagueId,
      data.seasonId,
      data.leagueDayId,
      data,
      baseUrl(),
    );
  });

export const sendSubInviteFn = createServerFn({ method: "POST" })
  .middleware([authed])
  .validator(zodValidator(sendSubInviteSchema))
  .handler(async ({ context, data }) => {
    return sendSubInvite(
      getDatabase().db,
      systemClock,
      getNotificationTransport(),
      context.organizer.id,
      data.leagueId,
      data.seasonId,
      data.leagueDayId,
      data,
      baseUrl(),
    );
  });

export const cancelSubInviteFn = createServerFn({ method: "POST" })
  .middleware([authed])
  .validator(zodValidator(cancelSubInviteSchema))
  .handler(async ({ context, data }) => {
    return cancelSubInvite(
      getDatabase().db,
      systemClock,
      context.organizer.id,
      data.leagueId,
      data.seasonId,
      data.leagueDayId,
      data.inviteId,
    );
  });

export const getSubInviteByTokenFn = createServerFn({ method: "GET" })
  .validator(zodValidator(subInviteTokenSchema))
  .handler(async ({ data }) => {
    return getSubInviteByToken(getDatabase().db, data.token, systemClock);
  });

export const respondToSubInviteFn = createServerFn({ method: "POST" })
  .validator(zodValidator(respondToSubInviteSchema))
  .handler(async ({ data }) => {
    return respondToSubInvite(
      getDatabase().db,
      systemClock,
      getNotificationTransport(),
      data,
      baseUrl(),
    );
  });
