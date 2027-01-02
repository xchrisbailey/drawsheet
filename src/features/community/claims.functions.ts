import { createServerFn } from "@tanstack/react-start";
import { systemClock } from "#/server/clock.ts";
import { getDatabase } from "#/server/db.ts";
import { baseUrl } from "#/server/env.ts";
import { zodValidator } from "#/server/errors.ts";
import { authed, playerAuthed } from "#/server/middleware.ts";
import {
  claimLeagueSchema,
  claimPlayerKeySchema,
  claimTokenSchema,
  unlinkPlayerSchema,
} from "./claims.schema.ts";
import {
  consumeClaim,
  generateClaim,
  listClaimPlayers,
  listLinkedPlayers,
  revokeClaim,
  unlinkPlayer,
} from "./claims.server.ts";

export const listClaimPlayersFn = createServerFn({ method: "GET" })
  .middleware([authed])
  .validator(zodValidator(claimLeagueSchema))
  .handler(async ({ context, data }) => {
    return listClaimPlayers(
      getDatabase().db,
      context.organizer.id,
      data.leagueId,
      systemClock.now(),
    );
  });

export const generateClaimFn = createServerFn({ method: "POST" })
  .middleware([authed])
  .validator(zodValidator(claimPlayerKeySchema))
  .handler(async ({ context, data }) => {
    return generateClaim(
      getDatabase().db,
      systemClock,
      context.organizer.id,
      data.leagueId,
      data.playerId,
      baseUrl(),
    );
  });

export const revokeClaimFn = createServerFn({ method: "POST" })
  .middleware([authed])
  .validator(zodValidator(claimPlayerKeySchema))
  .handler(async ({ context, data }) => {
    return revokeClaim(getDatabase().db, context.organizer.id, data.leagueId, data.playerId);
  });

export const listLinkedPlayersFn = createServerFn({ method: "GET" })
  .middleware([playerAuthed])
  .handler(async ({ context }) => {
    return listLinkedPlayers(getDatabase().db, context.account.id);
  });

export const consumeClaimFn = createServerFn({ method: "POST" })
  .middleware([playerAuthed])
  .validator(zodValidator(claimTokenSchema))
  .handler(async ({ context, data }) => {
    return consumeClaim(getDatabase().db, systemClock, context.account.id, data.token);
  });

export const unlinkPlayerFn = createServerFn({ method: "POST" })
  .middleware([playerAuthed])
  .validator(zodValidator(unlinkPlayerSchema))
  .handler(async ({ context, data }) => {
    return unlinkPlayer(getDatabase().db, systemClock, context.account.id, data.playerId);
  });
