import { createServerFn } from "@tanstack/react-start";
import { getRequestHeaders } from "@tanstack/react-start/server";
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

function resolveRequestOrigin(): string {
  try {
    return getRequestHeaders().get("origin") ?? baseUrl();
  } catch {
    return baseUrl();
  }
}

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
      resolveRequestOrigin(),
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
      resolveRequestOrigin(),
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
      resolveRequestOrigin(),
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
    return getSubInviteByToken(getDatabase().db, data.token);
  });

export const respondToSubInviteFn = createServerFn({ method: "POST" })
  .validator(zodValidator(respondToSubInviteSchema))
  .handler(async ({ data }) => {
    return respondToSubInvite(
      getDatabase().db,
      systemClock,
      getNotificationTransport(),
      data,
      resolveRequestOrigin(),
    );
  });
