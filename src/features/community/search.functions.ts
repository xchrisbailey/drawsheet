import { createServerFn } from "@tanstack/react-start";
import { systemClock } from "#/server/clock.ts";
import { getDatabase } from "#/server/db.ts";
import { zodValidator } from "#/server/errors.ts";
import { authed } from "#/server/middleware.ts";
import {
  invitationKeySchema,
  playerSearchSchema,
  seasonSearchKeySchema,
  sendRecruitmentInviteSchema,
} from "./search.schema.ts";
import {
  listSeasonInvitations,
  revokeRecruitmentInvite,
  searchPlayers,
  sendRecruitmentInvite,
} from "./search.server.ts";

export const searchPlayersFn = createServerFn({ method: "GET" })
  .middleware([authed])
  .validator(zodValidator(playerSearchSchema))
  .handler(async ({ context, data }) => {
    const { leagueId, seasonId, ...filters } = data;
    return searchPlayers(
      getDatabase().db,
      context.organizer.id,
      leagueId,
      seasonId,
      filters,
      systemClock,
    );
  });

export const listSeasonInvitationsFn = createServerFn({ method: "GET" })
  .middleware([authed])
  .validator(zodValidator(seasonSearchKeySchema))
  .handler(async ({ context, data }) => {
    return listSeasonInvitations(
      getDatabase().db,
      context.organizer.id,
      data.leagueId,
      data.seasonId,
      systemClock,
    );
  });

export const sendRecruitmentInviteFn = createServerFn({ method: "POST" })
  .middleware([authed])
  .validator(zodValidator(sendRecruitmentInviteSchema))
  .handler(async ({ context, data }) => {
    return sendRecruitmentInvite(
      getDatabase().db,
      context.organizer.id,
      data.leagueId,
      data.seasonId,
      { searchId: data.searchId, kind: data.kind },
      systemClock,
    );
  });

export const revokeRecruitmentInviteFn = createServerFn({ method: "POST" })
  .middleware([authed])
  .validator(zodValidator(invitationKeySchema))
  .handler(async ({ context, data }) => {
    return revokeRecruitmentInvite(
      getDatabase().db,
      context.organizer.id,
      data.leagueId,
      data.seasonId,
      data.inviteId,
      systemClock,
    );
  });
