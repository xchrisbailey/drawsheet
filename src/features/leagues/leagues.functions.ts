import { createServerFn } from "@tanstack/react-start";
import { getRequestHeaders } from "@tanstack/react-start/server";
import { systemClock } from "#/server/clock.ts";
import { getDatabase } from "#/server/db.ts";
import { baseUrl } from "#/server/env.ts";
import { zodValidator } from "#/server/errors.ts";
import { authed } from "#/server/middleware.ts";
import {
  inviteTokenSchema,
  leagueIdSchema,
  leagueInputSchema,
  removeOrganizerSchema,
  revokeInviteSchema,
  updateLeagueSchema,
} from "./leagues.schema.ts";
import {
  acceptCoOrganizerInvite,
  createCoOrganizerInvite,
  createLeague,
  deleteLeague,
  getLeagueDetail,
  listOrganizerLeagues,
  previewCoOrganizerInvite,
  removeLeagueOrganizer,
  revokeCoOrganizerInvite,
  updateLeague,
} from "./leagues.server.ts";

export const listLeaguesFn = createServerFn({ method: "GET" })
  .middleware([authed])
  .handler(async ({ context }) => {
    return listOrganizerLeagues(getDatabase().db, context.organizer.id);
  });

export const getLeagueDetailFn = createServerFn({ method: "GET" })
  .middleware([authed])
  .validator(zodValidator(leagueIdSchema))
  .handler(async ({ context, data }) => {
    return getLeagueDetail(getDatabase().db, systemClock, context.organizer.id, data.leagueId);
  });

export const createLeagueFn = createServerFn({ method: "POST" })
  .middleware([authed])
  .validator(zodValidator(leagueInputSchema))
  .handler(async ({ context, data }) => {
    return createLeague(getDatabase().db, systemClock, context.organizer.id, data);
  });

export const updateLeagueFn = createServerFn({ method: "POST" })
  .middleware([authed])
  .validator(zodValidator(updateLeagueSchema))
  .handler(async ({ context, data }) => {
    const { leagueId, ...input } = data;
    return updateLeague(getDatabase().db, systemClock, context.organizer.id, leagueId, input);
  });

export const deleteLeagueFn = createServerFn({ method: "POST" })
  .middleware([authed])
  .validator(zodValidator(leagueIdSchema))
  .handler(async ({ context, data }) => {
    await deleteLeague(getDatabase().db, context.organizer.id, data.leagueId);
    return { ok: true as const };
  });

export const createCoOrganizerInviteFn = createServerFn({ method: "POST" })
  .middleware([authed])
  .validator(zodValidator(leagueIdSchema))
  .handler(async ({ context, data }) => {
    const origin = getRequestHeaders().get("origin") ?? baseUrl();
    return createCoOrganizerInvite(
      getDatabase().db,
      systemClock,
      context.organizer.id,
      data.leagueId,
      origin,
    );
  });

export const revokeCoOrganizerInviteFn = createServerFn({ method: "POST" })
  .middleware([authed])
  .validator(zodValidator(revokeInviteSchema))
  .handler(async ({ context, data }) => {
    await revokeCoOrganizerInvite(
      getDatabase().db,
      systemClock,
      context.organizer.id,
      data.leagueId,
      data.inviteId,
    );
    return { ok: true as const };
  });

export const previewCoOrganizerInviteFn = createServerFn({ method: "GET" })
  .validator(zodValidator(inviteTokenSchema))
  .handler(async ({ data }) => {
    return previewCoOrganizerInvite(getDatabase().db, systemClock, data.token);
  });

export const acceptCoOrganizerInviteFn = createServerFn({ method: "POST" })
  .middleware([authed])
  .validator(zodValidator(inviteTokenSchema))
  .handler(async ({ context, data }) => {
    return acceptCoOrganizerInvite(getDatabase().db, systemClock, context.organizer.id, data.token);
  });

export const removeLeagueOrganizerFn = createServerFn({ method: "POST" })
  .middleware([authed])
  .validator(zodValidator(removeOrganizerSchema))
  .handler(async ({ context, data }) => {
    await removeLeagueOrganizer(
      getDatabase().db,
      context.organizer.id,
      data.leagueId,
      data.targetUserId,
    );
    return { ok: true as const };
  });
