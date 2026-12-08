import { createServerFn } from "@tanstack/react-start";
import { getRequestHeaders } from "@tanstack/react-start/server";
import { leagueIdSchema } from "#/features/leagues/leagues.schema.ts";
import { systemClock } from "#/server/clock.ts";
import { getDatabase } from "#/server/db.ts";
import { baseUrl } from "#/server/env.ts";
import { zodValidator } from "#/server/errors.ts";
import { authed } from "#/server/middleware.ts";
import {
  bulkImportPlayersSchema,
  createPlayerSchema,
  playerActionSchema,
  playerMagicTokenSchema,
  setPlayerActiveSchema,
  setPlayerSubListSchema,
  updatePlayerSchema,
} from "./players.schema.ts";
import {
  commitBulkImportPlayers,
  createPlayer,
  getPlayerPortalByToken,
  listLeaguePlayers,
  previewBulkImportPlayers,
  regeneratePlayerMagicLink,
  revokePlayerMagicLink,
  setPlayerActive,
  setPlayerSubList,
  updatePlayer,
} from "./players.server.ts";

function resolveRequestOrigin(): string {
  try {
    return getRequestHeaders().get("origin") ?? baseUrl();
  } catch {
    return baseUrl();
  }
}

export const listLeaguePlayersFn = createServerFn({ method: "GET" })
  .middleware([authed])
  .validator(zodValidator(leagueIdSchema))
  .handler(async ({ context, data }) => {
    return listLeaguePlayers(
      getDatabase().db,
      context.organizer.id,
      data.leagueId,
      resolveRequestOrigin(),
    );
  });

export const createPlayerFn = createServerFn({ method: "POST" })
  .middleware([authed])
  .validator(zodValidator(createPlayerSchema))
  .handler(async ({ context, data }) => {
    const { leagueId, ...input } = data;
    return createPlayer(
      getDatabase().db,
      systemClock,
      context.organizer.id,
      leagueId,
      input,
      resolveRequestOrigin(),
    );
  });

export const updatePlayerFn = createServerFn({ method: "POST" })
  .middleware([authed])
  .validator(zodValidator(updatePlayerSchema))
  .handler(async ({ context, data }) => {
    const { leagueId, playerId, ...input } = data;
    return updatePlayer(
      getDatabase().db,
      systemClock,
      context.organizer.id,
      leagueId,
      playerId,
      input,
      resolveRequestOrigin(),
    );
  });

export const setPlayerActiveFn = createServerFn({ method: "POST" })
  .middleware([authed])
  .validator(zodValidator(setPlayerActiveSchema))
  .handler(async ({ context, data }) => {
    return setPlayerActive(
      getDatabase().db,
      systemClock,
      context.organizer.id,
      data.leagueId,
      data.playerId,
      data.active,
      resolveRequestOrigin(),
    );
  });

export const setPlayerSubListFn = createServerFn({ method: "POST" })
  .middleware([authed])
  .validator(zodValidator(setPlayerSubListSchema))
  .handler(async ({ context, data }) => {
    return setPlayerSubList(
      getDatabase().db,
      systemClock,
      context.organizer.id,
      data.leagueId,
      data.playerId,
      data.isSubList,
      resolveRequestOrigin(),
    );
  });

export const regeneratePlayerMagicLinkFn = createServerFn({ method: "POST" })
  .middleware([authed])
  .validator(zodValidator(playerActionSchema))
  .handler(async ({ context, data }) => {
    return regeneratePlayerMagicLink(
      getDatabase().db,
      systemClock,
      context.organizer.id,
      data.leagueId,
      data.playerId,
      resolveRequestOrigin(),
    );
  });

export const revokePlayerMagicLinkFn = createServerFn({ method: "POST" })
  .middleware([authed])
  .validator(zodValidator(playerActionSchema))
  .handler(async ({ context, data }) => {
    return revokePlayerMagicLink(
      getDatabase().db,
      systemClock,
      context.organizer.id,
      data.leagueId,
      data.playerId,
      resolveRequestOrigin(),
    );
  });

export const previewBulkImportPlayersFn = createServerFn({ method: "POST" })
  .middleware([authed])
  .validator(zodValidator(bulkImportPlayersSchema))
  .handler(async ({ context, data }) => {
    return previewBulkImportPlayers(getDatabase().db, context.organizer.id, data.leagueId, {
      rawText: data.rawText,
      isSubList: data.isSubList,
    });
  });

export const commitBulkImportPlayersFn = createServerFn({ method: "POST" })
  .middleware([authed])
  .validator(zodValidator(bulkImportPlayersSchema))
  .handler(async ({ context, data }) => {
    return commitBulkImportPlayers(
      getDatabase().db,
      systemClock,
      context.organizer.id,
      data.leagueId,
      {
        rawText: data.rawText,
        isSubList: data.isSubList,
      },
      resolveRequestOrigin(),
    );
  });

export const getPlayerPortalFn = createServerFn({ method: "GET" })
  .validator(zodValidator(playerMagicTokenSchema))
  .handler(async ({ data }) => {
    return getPlayerPortalByToken(getDatabase().db, data.token, systemClock);
  });
