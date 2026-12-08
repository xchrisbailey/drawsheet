import { createServerFn } from "@tanstack/react-start";
import { getRequestHeaders } from "@tanstack/react-start/server";
import { leagueIdSchema } from "#/features/leagues/leagues.schema.ts";
import { systemClock } from "#/server/clock.ts";
import { getDatabase } from "#/server/db.ts";
import { baseUrl } from "#/server/env.ts";
import { zodValidator } from "#/server/errors.ts";
import { authed } from "#/server/middleware.ts";
import { getNotificationTransport } from "#/server/notifications.ts";
import {
  addLeagueDaySchema,
  cancelLeagueDaySchema,
  createSeasonSchema,
  createTeamMatchSchema,
  createTeamSchema,
  deleteTeamMatchSchema,
  enrollPoolPlayersSchema,
  enrollSeasonSubPlayersSchema,
  generateLeagueDaysSchema,
  generateTeamScheduleSchema,
  leagueDayActionSchema,
  removePoolPlayerSchema,
  removeSeasonSubPlayerSchema,
  rescheduleLeagueDaySchema,
  rolloverSeasonSchema,
  seasonActionSchema,
  seasonShareTokenSchema,
  setLeagueDayByeSchema,
  swapTeamMatchesBetweenDaysSchema,
  swapTeamMatchTeamsSchema,
  teamActionSchema,
  teamMemberSchema,
  updateLeagueDaySchema,
  updateSeasonSchema,
  updateTeamMatchSchema,
  updateTeamSchema,
} from "./seasons.schema.ts";
import {
  addLeagueDay,
  assignPlayerToTeam,
  cancelLeagueDay,
  createSeason,
  createTeam,
  createTeamMatch,
  deleteLeagueDay,
  deleteSeason,
  deleteTeam,
  deleteTeamMatch,
  enrollPoolPlayers,
  enrollSeasonSubPlayers,
  generateLeagueDays,
  generateTeamSchedule,
  getPublicSeasonByToken,
  getSeasonDetail,
  listLeagueSeasons,
  regenerateSeasonShareLink,
  removePlayerFromTeam,
  removePoolPlayer,
  removeSeasonSubPlayer,
  rescheduleLeagueDay,
  rolloverFromSeason,
  setLeagueDayBye,
  swapTeamMatchesBetweenDays,
  swapTeamMatchTeams,
  updateLeagueDay,
  updateSeason,
  updateTeam,
  updateTeamMatch,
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

export const cancelLeagueDayFn = createServerFn({ method: "POST" })
  .middleware([authed])
  .validator(zodValidator(cancelLeagueDaySchema))
  .handler(async ({ context, data }) => {
    const { leagueId, seasonId, leagueDayId, ...input } = data;
    return cancelLeagueDay(
      getDatabase().db,
      systemClock,
      getNotificationTransport(),
      context.organizer.id,
      leagueId,
      seasonId,
      leagueDayId,
      input,
      resolveRequestOrigin(),
    );
  });

export const rescheduleLeagueDayFn = createServerFn({ method: "POST" })
  .middleware([authed])
  .validator(zodValidator(rescheduleLeagueDaySchema))
  .handler(async ({ context, data }) => {
    const { leagueId, seasonId, leagueDayId, ...input } = data;
    return rescheduleLeagueDay(
      getDatabase().db,
      systemClock,
      getNotificationTransport(),
      context.organizer.id,
      leagueId,
      seasonId,
      leagueDayId,
      input,
      resolveRequestOrigin(),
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

export const generateTeamScheduleFn = createServerFn({ method: "POST" })
  .middleware([authed])
  .validator(zodValidator(generateTeamScheduleSchema))
  .handler(async ({ context, data }) => {
    return generateTeamSchedule(
      getDatabase().db,
      systemClock,
      context.organizer.id,
      data.leagueId,
      data.seasonId,
      { replaceExisting: data.replaceExisting },
      resolveRequestOrigin(),
    );
  });

export const createTeamMatchFn = createServerFn({ method: "POST" })
  .middleware([authed])
  .validator(zodValidator(createTeamMatchSchema))
  .handler(async ({ context, data }) => {
    return createTeamMatch(
      getDatabase().db,
      systemClock,
      context.organizer.id,
      data.leagueId,
      data.seasonId,
      {
        leagueDayId: data.leagueDayId,
        teamAId: data.teamAId,
        teamBId: data.teamBId,
      },
      resolveRequestOrigin(),
    );
  });

export const updateTeamMatchFn = createServerFn({ method: "POST" })
  .middleware([authed])
  .validator(zodValidator(updateTeamMatchSchema))
  .handler(async ({ context, data }) => {
    return updateTeamMatch(
      getDatabase().db,
      systemClock,
      context.organizer.id,
      data.leagueId,
      data.seasonId,
      data.teamMatchId,
      {
        leagueDayId: data.leagueDayId,
        teamAId: data.teamAId,
        teamBId: data.teamBId,
      },
      resolveRequestOrigin(),
    );
  });

export const deleteTeamMatchFn = createServerFn({ method: "POST" })
  .middleware([authed])
  .validator(zodValidator(deleteTeamMatchSchema))
  .handler(async ({ context, data }) => {
    return deleteTeamMatch(
      getDatabase().db,
      context.organizer.id,
      data.leagueId,
      data.seasonId,
      data.teamMatchId,
      resolveRequestOrigin(),
    );
  });

export const swapTeamMatchTeamsFn = createServerFn({ method: "POST" })
  .middleware([authed])
  .validator(zodValidator(swapTeamMatchTeamsSchema))
  .handler(async ({ context, data }) => {
    return swapTeamMatchTeams(
      getDatabase().db,
      systemClock,
      context.organizer.id,
      data.leagueId,
      data.seasonId,
      {
        leagueDayId: data.leagueDayId,
        firstTeamId: data.firstTeamId,
        secondTeamId: data.secondTeamId,
      },
      resolveRequestOrigin(),
    );
  });

export const swapTeamMatchesBetweenDaysFn = createServerFn({ method: "POST" })
  .middleware([authed])
  .validator(zodValidator(swapTeamMatchesBetweenDaysSchema))
  .handler(async ({ context, data }) => {
    return swapTeamMatchesBetweenDays(
      getDatabase().db,
      systemClock,
      context.organizer.id,
      data.leagueId,
      data.seasonId,
      {
        firstMatchId: data.firstMatchId,
        secondMatchId: data.secondMatchId,
      },
      resolveRequestOrigin(),
    );
  });

export const setLeagueDayByeFn = createServerFn({ method: "POST" })
  .middleware([authed])
  .validator(zodValidator(setLeagueDayByeSchema))
  .handler(async ({ context, data }) => {
    return setLeagueDayBye(
      getDatabase().db,
      systemClock,
      context.organizer.id,
      data.leagueId,
      data.seasonId,
      {
        leagueDayId: data.leagueDayId,
        teamId: data.teamId,
      },
      resolveRequestOrigin(),
    );
  });
