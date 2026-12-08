import { createServerFn } from "@tanstack/react-start";
import { getRequestHeaders } from "@tanstack/react-start/server";
import { systemClock } from "#/server/clock.ts";
import { getDatabase } from "#/server/db.ts";
import { baseUrl } from "#/server/env.ts";
import { zodValidator } from "#/server/errors.ts";
import { authed } from "#/server/middleware.ts";
import { getNotificationTransport } from "#/server/notifications.ts";
import { leagueDayAvailabilitySchema, submitAvailabilitySchema } from "./availability.schema.ts";
import {
  getLeagueDayAvailability,
  remindLeagueDayNonResponders,
  sendLeagueDayAvailabilityAsk,
  submitPlayerAvailability,
} from "./availability.server.ts";

function resolveRequestOrigin(): string {
  try {
    return getRequestHeaders().get("origin") ?? baseUrl();
  } catch {
    return baseUrl();
  }
}

export const submitPlayerAvailabilityFn = createServerFn({ method: "POST" })
  .validator(zodValidator(submitAvailabilitySchema))
  .handler(async ({ data }) => {
    return submitPlayerAvailability(getDatabase().db, systemClock, data, {
      notifications: getNotificationTransport(),
      baseURL: resolveRequestOrigin(),
    });
  });

export const getLeagueDayAvailabilityFn = createServerFn({ method: "GET" })
  .middleware([authed])
  .validator(zodValidator(leagueDayAvailabilitySchema))
  .handler(async ({ context, data }) => {
    return getLeagueDayAvailability(
      getDatabase().db,
      context.organizer.id,
      data.leagueId,
      data.seasonId,
      data.leagueDayId,
    );
  });

export const sendLeagueDayAvailabilityAskFn = createServerFn({ method: "POST" })
  .middleware([authed])
  .validator(zodValidator(leagueDayAvailabilitySchema))
  .handler(async ({ context, data }) => {
    return sendLeagueDayAvailabilityAsk(
      getDatabase().db,
      systemClock,
      getNotificationTransport(),
      context.organizer.id,
      data.leagueId,
      data.seasonId,
      data.leagueDayId,
      resolveRequestOrigin(),
    );
  });

export const remindLeagueDayNonRespondersFn = createServerFn({ method: "POST" })
  .middleware([authed])
  .validator(zodValidator(leagueDayAvailabilitySchema))
  .handler(async ({ context, data }) => {
    return remindLeagueDayNonResponders(
      getDatabase().db,
      systemClock,
      getNotificationTransport(),
      context.organizer.id,
      data.leagueId,
      data.seasonId,
      data.leagueDayId,
      resolveRequestOrigin(),
    );
  });
