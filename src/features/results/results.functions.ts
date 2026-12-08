import { createServerFn } from "@tanstack/react-start";
import { systemClock } from "#/server/clock.ts";
import { getDatabase } from "#/server/db.ts";
import { zodValidator } from "#/server/errors.ts";
import { authed } from "#/server/middleware.ts";
import {
  organizerMatchResultKeySchema,
  organizerMatchResultLockSchema,
  organizerSubmitMatchResultSchema,
  playerSubmitMatchResultSchema,
  seasonStandingsKeySchema,
} from "./results.schema.ts";
import {
  clearMatchResultAsOrganizer,
  getMatchResultAudit,
  getSeasonStandingsForOrganizer,
  setMatchResultLockAsOrganizer,
  submitMatchResultAsOrganizer,
  submitMatchResultAsPlayer,
} from "./results.server.ts";

export const getSeasonStandingsFn = createServerFn({ method: "GET" })
  .middleware([authed])
  .validator(zodValidator(seasonStandingsKeySchema))
  .handler(async ({ context, data }) => {
    return getSeasonStandingsForOrganizer(
      getDatabase().db,
      context.organizer.id,
      data.leagueId,
      data.seasonId,
    );
  });

export const getMatchResultAuditFn = createServerFn({ method: "GET" })
  .middleware([authed])
  .validator(zodValidator(organizerMatchResultKeySchema))
  .handler(async ({ context, data }) => {
    return getMatchResultAudit(
      getDatabase().db,
      context.organizer.id,
      data.leagueId,
      data.seasonId,
      data.matchId,
    );
  });

export const submitOrganizerMatchResultFn = createServerFn({ method: "POST" })
  .middleware([authed])
  .validator(zodValidator(organizerSubmitMatchResultSchema))
  .handler(async ({ context, data }) => {
    return submitMatchResultAsOrganizer(getDatabase().db, systemClock, context.organizer.id, data);
  });

export const setMatchResultLockFn = createServerFn({ method: "POST" })
  .middleware([authed])
  .validator(zodValidator(organizerMatchResultLockSchema))
  .handler(async ({ context, data }) => {
    return setMatchResultLockAsOrganizer(getDatabase().db, systemClock, context.organizer.id, data);
  });

export const clearMatchResultFn = createServerFn({ method: "POST" })
  .middleware([authed])
  .validator(zodValidator(organizerMatchResultKeySchema))
  .handler(async ({ context, data }) => {
    return clearMatchResultAsOrganizer(getDatabase().db, systemClock, context.organizer.id, data);
  });

export const submitPlayerMatchResultFn = createServerFn({ method: "POST" })
  .validator(zodValidator(playerSubmitMatchResultSchema))
  .handler(async ({ data }) => {
    return submitMatchResultAsPlayer(getDatabase().db, systemClock, data);
  });
