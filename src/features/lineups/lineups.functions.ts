import { createServerFn } from "@tanstack/react-start";
import { getRequestHeaders } from "@tanstack/react-start/server";
import { systemClock } from "#/server/clock.ts";
import { getDatabase } from "#/server/db.ts";
import { baseUrl } from "#/server/env.ts";
import { zodValidator } from "#/server/errors.ts";
import { authed } from "#/server/middleware.ts";
import { getNotificationTransport } from "#/server/notifications.ts";
import {
  autoSuggestLineupSchema,
  leagueDayLineupKeySchema,
  publishLineupSchema,
  saveDraftLineupSchema,
  updatePublishedLineupSchema,
} from "./lineups.schema.ts";
import {
  autoSuggestDraftLineup,
  getLeagueDayLineup,
  publishLeagueDayLineup,
  saveDraftLineup,
  updatePublishedLineup,
} from "./lineups.server.ts";

function resolveRequestOrigin(): string {
  try {
    return getRequestHeaders().get("origin") ?? baseUrl();
  } catch {
    return baseUrl();
  }
}

export const getLeagueDayLineupFn = createServerFn({ method: "GET" })
  .middleware([authed])
  .validator(zodValidator(leagueDayLineupKeySchema))
  .handler(async ({ context, data }) => {
    return getLeagueDayLineup(
      getDatabase().db,
      context.organizer.id,
      data.leagueId,
      data.seasonId,
      data.leagueDayId,
    );
  });

export const saveDraftLineupFn = createServerFn({ method: "POST" })
  .middleware([authed])
  .validator(zodValidator(saveDraftLineupSchema))
  .handler(async ({ context, data }) => {
    return saveDraftLineup(
      getDatabase().db,
      systemClock,
      context.organizer.id,
      data.leagueId,
      data.seasonId,
      data.leagueDayId,
      data,
    );
  });

export const autoSuggestLineupFn = createServerFn({ method: "POST" })
  .middleware([authed])
  .validator(zodValidator(autoSuggestLineupSchema))
  .handler(async ({ context, data }) => {
    return autoSuggestDraftLineup(
      getDatabase().db,
      systemClock,
      context.organizer.id,
      data.leagueId,
      data.seasonId,
      data.leagueDayId,
      data.poolCourtSlots ? { poolCourtSlots: data.poolCourtSlots } : undefined,
    );
  });

export const publishLeagueDayLineupFn = createServerFn({ method: "POST" })
  .middleware([authed])
  .validator(zodValidator(publishLineupSchema))
  .handler(async ({ context, data }) => {
    return publishLeagueDayLineup(
      getDatabase().db,
      systemClock,
      getNotificationTransport(),
      context.organizer.id,
      data.leagueId,
      data.seasonId,
      data.leagueDayId,
      {
        notifyByePlayers: data.notifyByePlayers,
        baseURL: resolveRequestOrigin(),
      },
    );
  });

export const updatePublishedLineupFn = createServerFn({ method: "POST" })
  .middleware([authed])
  .validator(zodValidator(updatePublishedLineupSchema))
  .handler(async ({ context, data }) => {
    return updatePublishedLineup(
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
