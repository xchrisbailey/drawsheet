import { createServerFn } from "@tanstack/react-start";
import { getRequestHeaders } from "@tanstack/react-start/server";
import { leagueIdSchema } from "#/features/leagues/leagues.schema.ts";
import { systemClock } from "#/server/clock.ts";
import { getDatabase } from "#/server/db.ts";
import { baseUrl } from "#/server/env.ts";
import { zodValidator } from "#/server/errors.ts";
import { authed } from "#/server/middleware.ts";
import {
  addLeagueDaySchema,
  createSeasonSchema,
  createTeamSchema,
  enrollPoolPlayersSchema,
  enrollSeasonSubPlayersSchema,
  generateLeagueDaysSchema,
  leagueDayActionSchema,
  removePoolPlayerSchema,
  removeSeasonSubPlayerSchema,
  rolloverSeasonSchema,
  seasonActionSchema,
  seasonShareTokenSchema,
  teamActionSchema,
  teamMemberSchema,
  updateLeagueDaySchema,
  updateSeasonSchema,
  updateTeamSchema,
} from "./seasons.schema.ts";
import {
  addLeagueDay,
  assignPlayerToTeam,
  createSeason,
  createTeam,
  deleteLeagueDay,
  deleteSeason,
  deleteTeam,
  enrollPoolPlayers,
  enrollSeasonSubPlayers,
  generateLeagueDays,
  getPublicSeasonByToken,
  getSeasonDetail,
  listLeagueSeasons,
  regenerateSeasonShareLink,
  removePlayerFromTeam,
  removePoolPlayer,
  removeSeasonSubPlayer,
  rolloverFromSeason,
  updateLeagueDay,
  updateSeason,
  updateTeam,
} from "./seasons.server.ts";

function resolveRequestOrigin(): string {
  try {
    return getRequestHeaders().get("origin") ?? baseUrl();
  } catch {
    return baseUrl();
  }
}

export const listLeagueSeasonsFn = createServerFn({ method: "GET" })
  .middleware([authed])
  .validator(zodValidator(leagueIdSchema))
  .handler(async ({ context, data }) => {
    return listLeagueSeasons(
      getDatabase().db,
      context.organizer.id,
      data.leagueId,
      resolveRequestOrigin(),
    );
  });

export const getSeasonDetailFn = createServerFn({ method: "GET" })
  .middleware([authed])
  .validator(zodValidator(seasonActionSchema))
  .handler(async ({ context, data }) => {
    return getSeasonDetail(
      getDatabase().db,
      context.organizer.id,
      data.leagueId,
      data.seasonId,
      resolveRequestOrigin(),
    );
  });

export const createSeasonFn = createServerFn({ method: "POST" })
  .middleware([authed])
  .validator(zodValidator(createSeasonSchema))
  .handler(async ({ context, data }) => {
    const { leagueId, ...input } = data;
    return createSeason(
      getDatabase().db,
      systemClock,
      context.organizer.id,
      leagueId,
      input,
      resolveRequestOrigin(),
    );
  });

export const updateSeasonFn = createServerFn({ method: "POST" })
  .middleware([authed])
  .validator(zodValidator(updateSeasonSchema))
  .handler(async ({ context, data }) => {
    const { leagueId, seasonId, ...input } = data;
    return updateSeason(
      getDatabase().db,
      systemClock,
      context.organizer.id,
      leagueId,
      seasonId,
      input,
      resolveRequestOrigin(),
    );
  });

export const deleteSeasonFn = createServerFn({ method: "POST" })
  .middleware([authed])
  .validator(zodValidator(seasonActionSchema))
  .handler(async ({ context, data }) => {
    await deleteSeason(getDatabase().db, context.organizer.id, data.leagueId, data.seasonId);
    return { ok: true as const };
  });

export const regenerateSeasonShareLinkFn = createServerFn({ method: "POST" })
  .middleware([authed])
  .validator(zodValidator(seasonActionSchema))
  .handler(async ({ context, data }) => {
    return regenerateSeasonShareLink(
      getDatabase().db,
      systemClock,
      context.organizer.id,
      data.leagueId,
      data.seasonId,
      resolveRequestOrigin(),
    );
  });

export const addLeagueDayFn = createServerFn({ method: "POST" })
  .middleware([authed])
  .validator(zodValidator(addLeagueDaySchema))
  .handler(async ({ context, data }) => {
    const { leagueId, seasonId, ...input } = data;
    return addLeagueDay(
      getDatabase().db,
      systemClock,
      context.organizer.id,
      leagueId,
      seasonId,
      input,
    );
  });

export const generateLeagueDaysFn = createServerFn({ method: "POST" })
  .middleware([authed])
  .validator(zodValidator(generateLeagueDaysSchema))
  .handler(async ({ context, data }) => {
    const { leagueId, seasonId, ...input } = data;
    return generateLeagueDays(
      getDatabase().db,
      systemClock,
      context.organizer.id,
      leagueId,
      seasonId,
      input,
    );
  });

export const updateLeagueDayFn = createServerFn({ method: "POST" })
  .middleware([authed])
  .validator(zodValidator(updateLeagueDaySchema))
  .handler(async ({ context, data }) => {
    const { leagueId, seasonId, leagueDayId, ...input } = data;
    return updateLeagueDay(
      getDatabase().db,
      systemClock,
      context.organizer.id,
      leagueId,
      seasonId,
      leagueDayId,
      input,
    );
  });

export const deleteLeagueDayFn = createServerFn({ method: "POST" })
  .middleware([authed])
  .validator(zodValidator(leagueDayActionSchema))
  .handler(async ({ context, data }) => {
    await deleteLeagueDay(
      getDatabase().db,
      context.organizer.id,
      data.leagueId,
      data.seasonId,
      data.leagueDayId,
    );
    return { ok: true as const };
  });

export const createTeamFn = createServerFn({ method: "POST" })
  .middleware([authed])
  .validator(zodValidator(createTeamSchema))
  .handler(async ({ context, data }) => {
    return createTeam(
      getDatabase().db,
      systemClock,
      context.organizer.id,
      data.leagueId,
      data.seasonId,
      data.name,
    );
  });

export const updateTeamFn = createServerFn({ method: "POST" })
  .middleware([authed])
  .validator(zodValidator(updateTeamSchema))
  .handler(async ({ context, data }) => {
    return updateTeam(
      getDatabase().db,
      systemClock,
      context.organizer.id,
      data.leagueId,
      data.seasonId,
      data.teamId,
      data.name,
    );
  });

export const deleteTeamFn = createServerFn({ method: "POST" })
  .middleware([authed])
  .validator(zodValidator(teamActionSchema))
  .handler(async ({ context, data }) => {
    await deleteTeam(
      getDatabase().db,
      context.organizer.id,
      data.leagueId,
      data.seasonId,
      data.teamId,
    );
    return { ok: true as const };
  });

export const assignPlayerToTeamFn = createServerFn({ method: "POST" })
  .middleware([authed])
  .validator(zodValidator(teamMemberSchema))
  .handler(async ({ context, data }) => {
    return assignPlayerToTeam(
      getDatabase().db,
      systemClock,
      context.organizer.id,
      data.leagueId,
      data.seasonId,
      data.teamId,
      data.playerId,
    );
  });

export const removePlayerFromTeamFn = createServerFn({ method: "POST" })
  .middleware([authed])
  .validator(zodValidator(teamMemberSchema))
  .handler(async ({ context, data }) => {
    await removePlayerFromTeam(
      getDatabase().db,
      context.organizer.id,
      data.leagueId,
      data.seasonId,
      data.teamId,
      data.playerId,
    );
    return { ok: true as const };
  });

export const enrollPoolPlayersFn = createServerFn({ method: "POST" })
  .middleware([authed])
  .validator(zodValidator(enrollPoolPlayersSchema))
  .handler(async ({ context, data }) => {
    return enrollPoolPlayers(
      getDatabase().db,
      systemClock,
      context.organizer.id,
      data.leagueId,
      data.seasonId,
      data.playerIds,
    );
  });

export const removePoolPlayerFn = createServerFn({ method: "POST" })
  .middleware([authed])
  .validator(zodValidator(removePoolPlayerSchema))
  .handler(async ({ context, data }) => {
    await removePoolPlayer(
      getDatabase().db,
      context.organizer.id,
      data.leagueId,
      data.seasonId,
      data.playerId,
    );
    return { ok: true as const };
  });

export const enrollSeasonSubPlayersFn = createServerFn({ method: "POST" })
  .middleware([authed])
  .validator(zodValidator(enrollSeasonSubPlayersSchema))
  .handler(async ({ context, data }) => {
    return enrollSeasonSubPlayers(
      getDatabase().db,
      systemClock,
      context.organizer.id,
      data.leagueId,
      data.seasonId,
      data.playerIds,
    );
  });

export const removeSeasonSubPlayerFn = createServerFn({ method: "POST" })
  .middleware([authed])
  .validator(zodValidator(removeSeasonSubPlayerSchema))
  .handler(async ({ context, data }) => {
    await removeSeasonSubPlayer(
      getDatabase().db,
      context.organizer.id,
      data.leagueId,
      data.seasonId,
      data.playerId,
    );
    return { ok: true as const };
  });

export const rolloverFromSeasonFn = createServerFn({ method: "POST" })
  .middleware([authed])
  .validator(zodValidator(rolloverSeasonSchema))
  .handler(async ({ context, data }) => {
    return rolloverFromSeason(
      getDatabase().db,
      systemClock,
      context.organizer.id,
      data.leagueId,
      data.seasonId,
      data.sourceSeasonId,
      resolveRequestOrigin(),
    );
  });

export const getPublicSeasonFn = createServerFn({ method: "GET" })
  .validator(zodValidator(seasonShareTokenSchema))
  .handler(async ({ data }) => {
    return getPublicSeasonByToken(getDatabase().db, data.token);
  });
