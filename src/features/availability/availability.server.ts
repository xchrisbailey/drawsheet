import { createHash, randomUUID } from "node:crypto";
import { and, asc, desc, eq, gte, inArray, isNull, ne } from "drizzle-orm";
import { requireLeagueAccess } from "#/features/leagues/leagues.server.ts";
import {
  dispatchDropoutAlerts,
  processPublishedDropoutTx,
} from "#/features/lineups/lineups.server.ts";
import { buildPlayerMagicPath } from "#/features/players/players.server.ts";
import type { MatchResultSummary } from "#/features/results/results.schema.ts";
import { loadMatchResultsForMatches } from "#/features/results/results.server.ts";
import {
  formatCourtTimeShort,
  formatLeagueDayDate,
  getTimezoneShortName,
} from "#/features/seasons/seasons.schema.ts";
import type { Clock } from "#/server/clock.ts";
import type { Db } from "#/server/db.ts";
import { AppError } from "#/server/errors.ts";
import type { NotificationChannel, NotificationTransport } from "#/server/notifications.ts";
import type {
  AvailabilityResponse,
  LeagueDayStatus,
  LeagueDiscipline,
  LeagueFormat,
  LineupStatus,
  MatchSide,
  MatchSlotStatus,
  NotificationTriggerSource,
  PlayerNotificationChannel,
} from "#/server/schema.ts";
import {
  availability,
  league,
  leagueDay,
  match,
  matchSlot,
  notificationDelivery,
  player,
  poolBye,
  season,
  seasonPoolMember,
  team,
  teamBye,
  teamMatch,
  teamMember,
} from "#/server/schema.ts";
import { diffCalendarDays, getLocalDateInTimezone } from "./availability.schema.ts";

export type PlayerDayPartnerOrOpponent = {
  status: MatchSlotStatus;
  isSub: boolean;
  id: string | null;
  name: string | null;
  skillLabel: string | null;
};

export type PlayerDayAssignment =
  | {
      kind: "match";
      matchId: string;
      playerSide?: MatchSide;
      lineLabel: string | null;
      teamMatchLabel: string | null;
      court: string | null;
      startTime: string | null;
      formattedTime: string | null;
      partners: Array<PlayerDayPartnerOrOpponent>;
      opponents: Array<PlayerDayPartnerOrOpponent>;
      result?: MatchResultSummary | null;
    }
  | {
      kind: "bye";
      teamName: string | null;
    };

export type PlayerPortalLeagueDay = {
  id: string;
  seasonId: string;
  seasonName: string;
  teamName: string | null;
  date: string;
  formattedDate: string;
  timezoneAbbr: string;
  venue: string;
  courtSlots: Array<{
    court: string;
    startTime: string;
    formattedTime: string;
  }>;
  status: LeagueDayStatus;
  rescheduledFromDate: string | null;
  formattedRescheduledFromDate: string | null;
  lineupStatus: LineupStatus;
  notes: string | null;
  availability: AvailabilityResponse | null;
  respondedAt: Date | null;
  playerAssignment: PlayerDayAssignment | null;
};

export type PlayerAvailabilityUpdateResult = {
  leagueDayId: string;
  playerId: string;
  response: AvailabilityResponse;
  respondedAt: Date;
  needsSubTriggered: boolean;
  droppedOutSlotCount: number;
};

export type LeagueDayChannelDelivery = {
  channel: "sms" | "email";
  status: "sent" | "failed" | "opted_out" | "not_sent";
  recipient: string | null;
  error: string | null;
  notificationType: string | null;
  sentAt: Date | null;
};

export type LeagueDayDeliverySummaryStatus = "sent" | "failed" | "opted_out" | "not_sent";

export type LeagueDayPlayerAvailability = {
  playerId: string;
  name: string;
  skillLabel: string | null;
  teamId: string | null;
  teamName: string | null;
  preferredChannel: PlayerNotificationChannel;
  email: string | null;
  phone: string | null;
  smsOptedOut: boolean;
  emailOptedOut: boolean;
  response: AvailabilityResponse | null;
  respondedAt: Date | null;
  deliveryStatus: LeagueDayDeliverySummaryStatus;
  channelDeliveries: Array<LeagueDayChannelDelivery>;
};

export type LeagueDayAvailabilityDetail = {
  league: {
    id: string;
    name: string;
    discipline: LeagueDiscipline;
    format: LeagueFormat;
    timezone: string;
    defaultAskDaysBefore: number;
    defaultReminderDaysBefore: number;
  };
  season: {
    id: string;
    name: string;
    startDate: string;
    endDate: string;
  };
  leagueDay: {
    id: string;
    date: string;
    formattedDate: string;
    timezoneAbbr: string;
    venue: string;
    courtSlots: Array<{
      court: string;
      startTime: string;
      formattedTime: string;
    }>;
    status: LeagueDayStatus;
    rescheduledFromDate: string | null;
    formattedRescheduledFromDate: string | null;
    notes: string | null;
    askSentAt: Date | null;
    reminderSentAt: Date | null;
    autoAskDispatchedAt: Date | null;
    autoReminderDispatchedAt: Date | null;
  };
  counts: {
    totalRoster: number;
    yes: number;
    maybe: number;
    no: number;
    nonResponder: number;
    sent: number;
    failed: number;
    optedOut: number;
  };
  groups: {
    yes: Array<LeagueDayPlayerAvailability>;
    maybe: Array<LeagueDayPlayerAvailability>;
    no: Array<LeagueDayPlayerAvailability>;
    nonResponder: Array<LeagueDayPlayerAvailability>;
  };
  players: Array<LeagueDayPlayerAvailability>;
};

export type AvailabilityDispatchSummary = {
  leagueDayId: string;
  kind: "ask" | "reminder";
  targetedPlayers: number;
  sentCount: number;
  failedCount: number;
  optedOutCount: number;
  skippedOptedOutChannelCount: number;
  skippedConfirmedCount: number;
};

export type SchedulerTickResult = {
  evaluatedAt: Date;
  evaluatedLeagueDays: number;
  asksSent: number;
  remindersSent: number;
  deliveries: {
    sent: number;
    failed: number;
    optedOut: number;
    skippedOptedOutChannel: number;
  };
  dispatchedDays: Array<{
    leagueId: string;
    leagueDayId: string;
    date: string;
    kind: "ask" | "reminder";
    recipientCount: number;
  }>;
};

function hashMagicToken(token: string): string {
  return createHash("sha256").update(token).digest("hex");
}

function isPlayerEnrolledInSeason(
  db: Db,
  format: LeagueFormat,
  seasonId: string,
  playerId: string,
): boolean {
  if (format === "team") {
    const [row] = db
      .select({ playerId: teamMember.playerId })
      .from(teamMember)
      .where(and(eq(teamMember.seasonId, seasonId), eq(teamMember.playerId, playerId)))
      .limit(1)
      .all();
    return Boolean(row);
  }

  const [row] = db
    .select({ playerId: seasonPoolMember.playerId })
    .from(seasonPoolMember)
    .where(and(eq(seasonPoolMember.seasonId, seasonId), eq(seasonPoolMember.playerId, playerId)))
    .limit(1)
    .all();
  return Boolean(row);
}

export async function getPlayerPortalUpcomingLeagueDays(
  db: Db,
  clock: Clock,
  params: {
    playerId: string;
    leagueId: string;
    format: LeagueFormat;
    discipline?: LeagueDiscipline;
    timezone: string;
    isSubList: boolean;
  },
): Promise<{
  nextLeagueDay: PlayerPortalLeagueDay | null;
  futureLeagueDays: Array<PlayerPortalLeagueDay>;
}> {
  if (params.isSubList) {
    return { nextLeagueDay: null, futureLeagueDays: [] };
  }

  const seasonContextMap = new Map<
    string,
    { seasonName: string; teamId: string | null; teamName: string | null }
  >();

  if (params.format === "team") {
    const rows = db
      .select({
        seasonId: season.id,
        seasonName: season.name,
        teamId: team.id,
        teamName: team.name,
      })
      .from(teamMember)
      .innerJoin(team, eq(team.id, teamMember.teamId))
      .innerJoin(season, eq(season.id, teamMember.seasonId))
      .where(and(eq(teamMember.playerId, params.playerId), eq(season.leagueId, params.leagueId)))
      .all();

    for (const row of rows) {
      seasonContextMap.set(row.seasonId, {
        seasonName: row.seasonName,
        teamId: row.teamId,
        teamName: row.teamName,
      });
    }
  } else {
    const rows = db
      .select({
        seasonId: season.id,
        seasonName: season.name,
      })
      .from(seasonPoolMember)
      .innerJoin(season, eq(season.id, seasonPoolMember.seasonId))
      .where(
        and(eq(seasonPoolMember.playerId, params.playerId), eq(season.leagueId, params.leagueId)),
      )
      .all();

    for (const row of rows) {
      seasonContextMap.set(row.seasonId, {
        seasonName: row.seasonName,
        teamId: null,
        teamName: null,
      });
    }
  }

  const enrolledSeasonIds = Array.from(seasonContextMap.keys());
  if (enrolledSeasonIds.length === 0) {
    return { nextLeagueDay: null, futureLeagueDays: [] };
  }

  const todayLocal = getLocalDateInTimezone(clock.now(), params.timezone);
  const upcomingDays = db
    .select()
    .from(leagueDay)
    .where(and(inArray(leagueDay.seasonId, enrolledSeasonIds), gte(leagueDay.date, todayLocal)))
    .orderBy(asc(leagueDay.date), asc(leagueDay.createdAt))
    .all();

  if (upcomingDays.length === 0) {
    return { nextLeagueDay: null, futureLeagueDays: [] };
  }

  const dayIds = upcomingDays.map((d) => d.id);
  const existingAvailabilities = db
    .select()
    .from(availability)
    .where(
      and(eq(availability.playerId, params.playerId), inArray(availability.leagueDayId, dayIds)),
    )
    .all();

  const availabilityByDay = new Map(existingAvailabilities.map((a) => [a.leagueDayId, a]));

  const publishedDayIds = upcomingDays
    .filter((d) => d.lineupStatus === "published")
    .map((d) => d.id);

  const playerSlotByDay = new Map<string, typeof matchSlot.$inferSelect>();
  const matchById = new Map<string, typeof match.$inferSelect>();
  const resultByMatchId = new Map<string, MatchResultSummary>();
  const slotsByMatchId = new Map<string, Array<typeof matchSlot.$inferSelect>>();
  const publicPlayerMap = new Map<
    string,
    { id: string; name: string; skillLabel: string | null }
  >();
  const poolByeDays = new Set<string>();
  const teamByeTeamIdsByDay = new Map<string, Set<string>>();
  const teamMatchLabelMap = new Map<string, string>();

  if (publishedDayIds.length > 0) {
    const pubMatches = db
      .select()
      .from(match)
      .where(inArray(match.leagueDayId, publishedDayIds))
      .all();
    for (const m of pubMatches) {
      matchById.set(m.id, m);
    }
    for (const [mId, res] of loadMatchResultsForMatches(
      db,
      pubMatches.map((m) => m.id),
    )) {
      resultByMatchId.set(mId, res);
    }

    const pubSlots = db
      .select()
      .from(matchSlot)
      .where(inArray(matchSlot.leagueDayId, publishedDayIds))
      .orderBy(asc(matchSlot.side), asc(matchSlot.position))
      .all();

    const refIds = new Set<string>();
    for (const s of pubSlots) {
      const list = slotsByMatchId.get(s.matchId) ?? [];
      list.push(s);
      slotsByMatchId.set(s.matchId, list);
      if (s.playerId) {
        refIds.add(s.playerId);
        if (s.playerId === params.playerId) {
          playerSlotByDay.set(s.leagueDayId, s);
        }
      }
    }

    if (refIds.size > 0) {
      const pRows = db
        .select({ id: player.id, name: player.name, skillLabel: player.skillLabel })
        .from(player)
        .where(inArray(player.id, Array.from(refIds)))
        .all();
      for (const p of pRows) {
        publicPlayerMap.set(p.id, p);
      }
    }

    if (params.format === "pool") {
      const pbRows = db
        .select({ leagueDayId: poolBye.leagueDayId })
        .from(poolBye)
        .where(
          and(eq(poolBye.playerId, params.playerId), inArray(poolBye.leagueDayId, publishedDayIds)),
        )
        .all();
      for (const b of pbRows) {
        poolByeDays.add(b.leagueDayId);
      }
    } else {
      const tbRows = db
        .select({ leagueDayId: teamBye.leagueDayId, teamId: teamBye.teamId })
        .from(teamBye)
        .where(inArray(teamBye.leagueDayId, publishedDayIds))
        .all();
      for (const tb of tbRows) {
        const set = teamByeTeamIdsByDay.get(tb.leagueDayId) ?? new Set<string>();
        set.add(tb.teamId);
        teamByeTeamIdsByDay.set(tb.leagueDayId, set);
      }

      const tmIds = pubMatches.map((m) => m.teamMatchId).filter((id): id is string => Boolean(id));
      if (tmIds.length > 0) {
        const tmRows = db.select().from(teamMatch).where(inArray(teamMatch.id, tmIds)).all();
        const tRows = db
          .select({ id: team.id, name: team.name })
          .from(team)
          .where(eq(team.leagueId, params.leagueId))
          .all();
        const tMap = new Map(tRows.map((t) => [t.id, t.name]));
        for (const tm of tmRows) {
          teamMatchLabelMap.set(
            tm.id,
            `${tMap.get(tm.teamAId) ?? "Team A"} vs ${tMap.get(tm.teamBId) ?? "Team B"}`,
          );
        }
      }
    }
  }

  const linePrefix = params.discipline === "singles" ? "Singles" : "Doubles";

  const mapped: Array<PlayerPortalLeagueDay> = upcomingDays.map((day) => {
    const ctx = seasonContextMap.get(day.seasonId);
    const av = availabilityByDay.get(day.id);
    const tzAbbr = getTimezoneShortName(day.date, params.timezone);

    let playerAssignment: PlayerDayAssignment | null = null;
    if (day.lineupStatus === "published") {
      const mySlot = playerSlotByDay.get(day.id);
      const myMatch = mySlot ? matchById.get(mySlot.matchId) : undefined;
      if (mySlot && myMatch) {
        const allSlots = slotsByMatchId.get(myMatch.id) ?? [];
        const oppSide = mySlot.side === "a" ? "b" : "a";
        const toPartnerOrOpp = (s: typeof matchSlot.$inferSelect): PlayerDayPartnerOrOpponent => {
          const p = s.playerId ? (publicPlayerMap.get(s.playerId) ?? null) : null;
          return {
            status: s.status,
            isSub: s.isSub,
            id: p?.id ?? null,
            name: p?.name ?? null,
            skillLabel: p?.skillLabel ?? null,
          };
        };

        const partners = allSlots
          .filter((s) => s.side === mySlot.side && s.id !== mySlot.id)
          .map(toPartnerOrOpp);
        const opponents = allSlots.filter((s) => s.side === oppSide).map(toPartnerOrOpp);

        const formattedTime = myMatch.startTime
          ? `${formatCourtTimeShort(day.date, myMatch.startTime, params.timezone)} ${tzAbbr}`
          : null;

        playerAssignment = {
          kind: "match",
          matchId: myMatch.id,
          playerSide: mySlot.side,
          lineLabel: myMatch.lineNumber !== null ? `${linePrefix} ${myMatch.lineNumber}` : null,
          teamMatchLabel: myMatch.teamMatchId
            ? (teamMatchLabelMap.get(myMatch.teamMatchId) ?? null)
            : null,
          court: myMatch.court,
          startTime: myMatch.startTime,
          formattedTime,
          partners,
          opponents,
          result: resultByMatchId.get(myMatch.id) ?? null,
        };
      } else if (params.format === "pool" && poolByeDays.has(day.id)) {
        playerAssignment = { kind: "bye", teamName: null };
      } else if (
        params.format === "team" &&
        ctx?.teamId &&
        teamByeTeamIdsByDay.get(day.id)?.has(ctx.teamId)
      ) {
        playerAssignment = { kind: "bye", teamName: ctx.teamName };
      }
    }

    return {
      id: day.id,
      seasonId: day.seasonId,
      seasonName: ctx?.seasonName ?? "",
      teamName: ctx?.teamName ?? null,
      date: day.date,
      formattedDate: formatLeagueDayDate(day.date, params.timezone),
      timezoneAbbr: tzAbbr,
      venue: day.venue,
      courtSlots: day.courtSlots.map((slot) => ({
        court: slot.court,
        startTime: slot.startTime,
        formattedTime: `${formatCourtTimeShort(day.date, slot.startTime, params.timezone)} ${tzAbbr}`,
      })),
      status: day.status,
      rescheduledFromDate: day.rescheduledFromDate,
      formattedRescheduledFromDate: day.rescheduledFromDate
        ? formatLeagueDayDate(day.rescheduledFromDate, params.timezone)
        : null,
      lineupStatus: day.lineupStatus,
      notes: day.notes,
      availability: av?.response ?? null,
      respondedAt: av?.respondedAt ?? null,
      playerAssignment,
    };
  });

  const nextLeagueDay = mapped.find((d) => d.status !== "cancelled") ?? null;
  const futureLeagueDays = nextLeagueDay ? mapped.filter((d) => d.id !== nextLeagueDay.id) : mapped;

  return { nextLeagueDay, futureLeagueDays };
}

export async function submitPlayerAvailability(
  db: Db,
  clock: Clock,
  input: { token: string; leagueDayId: string; response: AvailabilityResponse },
  options?: { notifications?: NotificationTransport; baseURL?: string },
): Promise<PlayerAvailabilityUpdateResult> {
  const tokenHash = hashMagicToken(input.token);
  const [foundPlayer] = db
    .select()
    .from(player)
    .where(eq(player.magicTokenHash, tokenHash))
    .limit(1)
    .all();

  if (!foundPlayer) {
    throw new AppError("NOT_FOUND", "This personal magic link is invalid or has been revoked.");
  }
  if (!foundPlayer.active) {
    throw new AppError("FORBIDDEN", "Your Player profile is inactive in this League.");
  }
  if (foundPlayer.isSubList) {
    throw new AppError("FORBIDDEN", "Sub List Players do not submit routine weekly Availability.");
  }

  const [dayRow] = db
    .select()
    .from(leagueDay)
    .where(and(eq(leagueDay.id, input.leagueDayId), eq(leagueDay.leagueId, foundPlayer.leagueId)))
    .limit(1)
    .all();

  if (!dayRow) {
    throw new AppError("NOT_FOUND", "League Day not found.");
  }

  const [leagueRow] = db
    .select()
    .from(league)
    .where(eq(league.id, foundPlayer.leagueId))
    .limit(1)
    .all();

  if (!leagueRow) {
    throw new AppError("NOT_FOUND", "League not found.");
  }

  if (dayRow.status === "cancelled") {
    throw new AppError("CONFLICT", "This League Day has been cancelled.");
  }

  const now = clock.now();
  const todayLocal = getLocalDateInTimezone(now, leagueRow.timezone);
  if (dayRow.date < todayLocal) {
    throw new AppError("CONFLICT", "This League Day has already passed.");
  }

  if (!isPlayerEnrolledInSeason(db, leagueRow.format, dayRow.seasonId, foundPlayer.id)) {
    throw new AppError("FORBIDDEN", "You are not enrolled in this Season's roster.");
  }

  const { saved, droppedSlots } = db.transaction((tx) => {
    const [upserted] = tx
      .insert(availability)
      .values({
        id: randomUUID(),
        leagueDayId: dayRow.id,
        seasonId: dayRow.seasonId,
        leagueId: leagueRow.id,
        playerId: foundPlayer.id,
        response: input.response,
        respondedAt: now,
        updatedAt: now,
      })
      .onConflictDoUpdate({
        target: [availability.leagueDayId, availability.playerId],
        set: {
          response: input.response,
          respondedAt: now,
          updatedAt: now,
        },
      })
      .returning()
      .all();

    if (!upserted) {
      throw new AppError("INTERNAL", "Failed to save Availability response.");
    }

    const flippedSlots =
      input.response === "no"
        ? processPublishedDropoutTx(tx, {
            leagueRow,
            dayRow,
            playerId: foundPlayer.id,
            now,
          })
        : [];

    return { saved: upserted, droppedSlots: flippedSlots };
  });

  if (droppedSlots.length > 0 && options?.notifications) {
    await dispatchDropoutAlerts(db, clock, options.notifications, {
      leagueRow,
      dayRow,
      droppedPlayer: foundPlayer,
      droppedSlots,
      baseURL: options.baseURL ?? "http://localhost:3000",
    });
  }

  return {
    leagueDayId: saved.leagueDayId,
    playerId: saved.playerId,
    response: saved.response,
    respondedAt: saved.respondedAt,
    needsSubTriggered: droppedSlots.length > 0,
    droppedOutSlotCount: droppedSlots.length,
  };
}

type RosterEntry = {
  player: typeof player.$inferSelect;
  teamId: string | null;
  teamName: string | null;
};

function loadSeasonRegularRoster(
  db: Db,
  format: LeagueFormat,
  seasonId: string,
): Array<RosterEntry> {
  if (format === "team") {
    const rows = db
      .select({
        player,
        teamId: team.id,
        teamName: team.name,
      })
      .from(teamMember)
      .innerJoin(team, eq(team.id, teamMember.teamId))
      .innerJoin(player, eq(player.id, teamMember.playerId))
      .where(
        and(
          eq(teamMember.seasonId, seasonId),
          eq(player.active, true),
          eq(player.isSubList, false),
        ),
      )
      .orderBy(asc(player.name), asc(player.createdAt))
      .all();
    return rows;
  }

  const rows = db
    .select({
      player,
    })
    .from(seasonPoolMember)
    .innerJoin(player, eq(player.id, seasonPoolMember.playerId))
    .where(
      and(
        eq(seasonPoolMember.seasonId, seasonId),
        eq(player.active, true),
        eq(player.isSubList, false),
      ),
    )
    .orderBy(asc(player.name), asc(player.createdAt))
    .all();

  return rows.map((row) => ({
    player: row.player,
    teamId: null,
    teamName: null,
  }));
}

function getPreferredChannels(
  preferredChannel: PlayerNotificationChannel,
): Array<NotificationChannel> {
  if (preferredChannel === "both") {
    return ["sms", "email"];
  }
  return [preferredChannel];
}

function requireSeasonAndLeagueDay(
  db: Db,
  leagueId: string,
  seasonId: string,
  leagueDayId: string,
) {
  const [seasonRow] = db
    .select()
    .from(season)
    .where(and(eq(season.id, seasonId), eq(season.leagueId, leagueId)))
    .limit(1)
    .all();

  if (!seasonRow) {
    throw new AppError("NOT_FOUND", "Season not found.");
  }

  const [dayRow] = db
    .select()
    .from(leagueDay)
    .where(
      and(
        eq(leagueDay.id, leagueDayId),
        eq(leagueDay.seasonId, seasonId),
        eq(leagueDay.leagueId, leagueId),
      ),
    )
    .limit(1)
    .all();

  if (!dayRow) {
    throw new AppError("NOT_FOUND", "League Day not found.");
  }

  return { seasonRow, dayRow };
}

function buildPlayerMagicUrl(magicToken: string | null, baseURL: string): string | null {
  if (!magicToken) {
    return null;
  }
  const normalizedBase = baseURL.replace(/\/+$/, "");
  return `${normalizedBase}${buildPlayerMagicPath(magicToken)}`;
}

async function dispatchLeagueDayNotifications(
  db: Db,
  clock: Clock,
  notifications: NotificationTransport,
  params: {
    leagueRow: typeof league.$inferSelect;
    seasonRow: typeof season.$inferSelect;
    dayRow: typeof leagueDay.$inferSelect;
    kind: "ask" | "reminder";
    triggerSource: NotificationTriggerSource;
    baseURL: string;
  },
): Promise<AvailabilityDispatchSummary> {
  const { leagueRow, seasonRow, dayRow, kind, triggerSource, baseURL } = params;
  const now = clock.now();
  const roster = loadSeasonRegularRoster(db, leagueRow.format, seasonRow.id);

  const existingResponses = db
    .select()
    .from(availability)
    .where(eq(availability.leagueDayId, dayRow.id))
    .all();
  const responseByPlayerId = new Map(existingResponses.map((a) => [a.playerId, a.response]));

  const notificationType = kind === "ask" ? "availability_ask" : "availability_reminder";
  const formattedDate = formatLeagueDayDate(dayRow.date, leagueRow.timezone);
  const tzAbbr = getTimezoneShortName(dayRow.date, leagueRow.timezone);
  const firstSlot = dayRow.courtSlots[0];
  const timeSummary = firstSlot
    ? `${formatCourtTimeShort(dayRow.date, firstSlot.startTime, leagueRow.timezone)} ${tzAbbr}`
    : "";

  let targetedPlayers = 0;
  let sentCount = 0;
  let failedCount = 0;
  let optedOutCount = 0;
  let skippedOptedOutChannelCount = 0;
  let skippedConfirmedCount = 0;

  for (const entry of roster) {
    const targetPlayer = entry.player;
    const currentResponse = responseByPlayerId.get(targetPlayer.id) ?? null;

    if (currentResponse === "yes" || currentResponse === "no") {
      skippedConfirmedCount += 1;
      continue;
    }

    targetedPlayers += 1;
    const magicUrl = buildPlayerMagicUrl(targetPlayer.magicToken, baseURL);
    const channels = getPreferredChannels(targetPlayer.preferredChannel);

    const subject =
      kind === "ask"
        ? `[${leagueRow.name}] Availability for ${formattedDate}`
        : `[${leagueRow.name}] Reminder: Availability for ${formattedDate}`;

    const intro =
      kind === "ask"
        ? `Are you available to play on ${formattedDate}${timeSummary ? ` (${timeSummary})` : ""} at ${dayRow.venue}?`
        : currentResponse === "maybe"
          ? `Reminder: your Availability for ${formattedDate}${timeSummary ? ` (${timeSummary})` : ""} at ${dayRow.venue} is still Maybe (unconfirmed). Please confirm Yes or No.`
          : `Reminder: please confirm your Availability for ${formattedDate}${timeSummary ? ` (${timeSummary})` : ""} at ${dayRow.venue}.`;

    const body = magicUrl ? `${intro}\n\nRespond here: ${magicUrl}` : intro;

    for (const channel of channels) {
      const recipient = channel === "sms" ? targetPlayer.phone : targetPlayer.email;
      if (!recipient) {
        continue;
      }

      const alreadyOptedOut =
        channel === "sms" ? targetPlayer.smsOptedOut : targetPlayer.emailOptedOut;

      if (alreadyOptedOut) {
        skippedOptedOutChannelCount += 1;
        optedOutCount += 1;
        db.insert(notificationDelivery)
          .values({
            id: randomUUID(),
            leagueId: leagueRow.id,
            seasonId: seasonRow.id,
            leagueDayId: dayRow.id,
            playerId: targetPlayer.id,
            notificationType,
            channel,
            recipient,
            status: "opted_out",
            providerMessageId: null,
            error: "Channel opted out (STOP)",
            triggerSource,
            createdAt: now,
          })
          .run();
        continue;
      }

      const result = await notifications.send({
        to: recipient,
        channel,
        type: notificationType,
        subject: channel === "email" ? subject : undefined,
        body,
        links: magicUrl ? [{ label: "Respond to Availability", url: magicUrl }] : undefined,
        metadata: {
          leagueId: leagueRow.id,
          seasonId: seasonRow.id,
          leagueDayId: dayRow.id,
          playerId: targetPlayer.id,
        },
      });

      db.insert(notificationDelivery)
        .values({
          id: randomUUID(),
          leagueId: leagueRow.id,
          seasonId: seasonRow.id,
          leagueDayId: dayRow.id,
          playerId: targetPlayer.id,
          notificationType,
          channel,
          recipient,
          status: result.status,
          providerMessageId: result.providerMessageId ?? null,
          error: result.error ?? null,
          triggerSource,
          createdAt: now,
        })
        .run();

      if (result.status === "opted_out") {
        optedOutCount += 1;
        db.update(player)
          .set(
            channel === "sms"
              ? { smsOptedOut: true, updatedAt: now }
              : { emailOptedOut: true, updatedAt: now },
          )
          .where(eq(player.id, targetPlayer.id))
          .run();
      } else if (result.status === "failed") {
        failedCount += 1;
      } else {
        sentCount += 1;
      }
    }
  }

  return {
    leagueDayId: dayRow.id,
    kind,
    targetedPlayers,
    sentCount,
    failedCount,
    optedOutCount,
    skippedOptedOutChannelCount,
    skippedConfirmedCount,
  };
}

export async function getLeagueDayAvailability(
  db: Db,
  organizerId: string,
  leagueId: string,
  seasonId: string,
  leagueDayId: string,
): Promise<LeagueDayAvailabilityDetail> {
  const leagueRow = await requireLeagueAccess(db, organizerId, leagueId);
  const { seasonRow, dayRow } = requireSeasonAndLeagueDay(db, leagueId, seasonId, leagueDayId);

  const roster = loadSeasonRegularRoster(db, leagueRow.format, seasonRow.id);
  const avRows = db
    .select()
    .from(availability)
    .where(eq(availability.leagueDayId, dayRow.id))
    .all();
  const avByPlayer = new Map(avRows.map((a) => [a.playerId, a]));

  const deliveryRows = db
    .select()
    .from(notificationDelivery)
    .where(eq(notificationDelivery.leagueDayId, dayRow.id))
    .orderBy(desc(notificationDelivery.createdAt))
    .all();

  const latestDeliveryByPlayerChannel = new Map<string, typeof notificationDelivery.$inferSelect>();
  for (const row of deliveryRows) {
    if (!row.playerId) {
      continue;
    }
    const key = `${row.playerId}:${row.channel}`;
    if (!latestDeliveryByPlayerChannel.has(key)) {
      latestDeliveryByPlayerChannel.set(key, row);
    }
  }

  const players: Array<LeagueDayPlayerAvailability> = [];
  const yesGroup: Array<LeagueDayPlayerAvailability> = [];
  const maybeGroup: Array<LeagueDayPlayerAvailability> = [];
  const noGroup: Array<LeagueDayPlayerAvailability> = [];
  const nonResponderGroup: Array<LeagueDayPlayerAvailability> = [];

  let sentPlayers = 0;
  let failedPlayers = 0;
  let optedOutPlayers = 0;

  for (const entry of roster) {
    const p = entry.player;
    const av = avByPlayer.get(p.id);
    const channels = getPreferredChannels(p.preferredChannel);

    const channelDeliveries: Array<LeagueDayChannelDelivery> = channels.map((ch) => {
      const latest = latestDeliveryByPlayerChannel.get(`${p.id}:${ch}`);
      const isDbOptedOut = ch === "sms" ? p.smsOptedOut : p.emailOptedOut;
      const recipient = ch === "sms" ? p.phone : p.email;

      if (latest) {
        const mappedStatus =
          latest.status === "queued"
            ? "not_sent"
            : isDbOptedOut && latest.status !== "opted_out"
              ? "opted_out"
              : latest.status;
        return {
          channel: ch,
          status: mappedStatus,
          recipient: latest.recipient,
          error: latest.error,
          notificationType: latest.notificationType,
          sentAt: latest.createdAt,
        };
      }

      if (isDbOptedOut) {
        return {
          channel: ch,
          status: "opted_out",
          recipient,
          error: "Channel opted out (STOP)",
          notificationType: null,
          sentAt: null,
        };
      }

      return {
        channel: ch,
        status: "not_sent",
        recipient,
        error: null,
        notificationType: null,
        sentAt: null,
      };
    });

    const hasFailure = channelDeliveries.some((d) => d.status === "failed");
    const hasSent = channelDeliveries.some((d) => d.status === "sent");
    const hasOptOut = channelDeliveries.some((d) => d.status === "opted_out");
    const allOptedOut =
      channelDeliveries.length > 0 && channelDeliveries.every((d) => d.status === "opted_out");

    let deliveryStatus: LeagueDayDeliverySummaryStatus = "not_sent";
    if (hasFailure) {
      deliveryStatus = "failed";
      failedPlayers += 1;
    } else if (allOptedOut || (hasOptOut && !hasSent)) {
      deliveryStatus = "opted_out";
      optedOutPlayers += 1;
    } else if (hasSent) {
      deliveryStatus = "sent";
      sentPlayers += 1;
    }

    const item: LeagueDayPlayerAvailability = {
      playerId: p.id,
      name: p.name,
      skillLabel: p.skillLabel,
      teamId: entry.teamId,
      teamName: entry.teamName,
      preferredChannel: p.preferredChannel,
      email: p.email,
      phone: p.phone,
      smsOptedOut: p.smsOptedOut,
      emailOptedOut: p.emailOptedOut,
      response: av?.response ?? null,
      respondedAt: av?.respondedAt ?? null,
      deliveryStatus,
      channelDeliveries,
    };

    players.push(item);
    if (item.response === "yes") {
      yesGroup.push(item);
    } else if (item.response === "maybe") {
      maybeGroup.push(item);
    } else if (item.response === "no") {
      noGroup.push(item);
    } else {
      nonResponderGroup.push(item);
    }
  }

  const tzAbbr = getTimezoneShortName(dayRow.date, leagueRow.timezone);

  return {
    league: {
      id: leagueRow.id,
      name: leagueRow.name,
      discipline: leagueRow.discipline,
      format: leagueRow.format,
      timezone: leagueRow.timezone,
      defaultAskDaysBefore: leagueRow.defaultAskDaysBefore,
      defaultReminderDaysBefore: leagueRow.defaultReminderDaysBefore,
    },
    season: {
      id: seasonRow.id,
      name: seasonRow.name,
      startDate: seasonRow.startDate,
      endDate: seasonRow.endDate,
    },
    leagueDay: {
      id: dayRow.id,
      date: dayRow.date,
      formattedDate: formatLeagueDayDate(dayRow.date, leagueRow.timezone),
      timezoneAbbr: tzAbbr,
      venue: dayRow.venue,
      courtSlots: dayRow.courtSlots.map((slot) => ({
        court: slot.court,
        startTime: slot.startTime,
        formattedTime: `${formatCourtTimeShort(dayRow.date, slot.startTime, leagueRow.timezone)} ${tzAbbr}`,
      })),
      status: dayRow.status,
      rescheduledFromDate: dayRow.rescheduledFromDate,
      formattedRescheduledFromDate: dayRow.rescheduledFromDate
        ? formatLeagueDayDate(dayRow.rescheduledFromDate, leagueRow.timezone)
        : null,
      notes: dayRow.notes,
      askSentAt: dayRow.askSentAt,
      reminderSentAt: dayRow.reminderSentAt,
      autoAskDispatchedAt: dayRow.autoAskDispatchedAt,
      autoReminderDispatchedAt: dayRow.autoReminderDispatchedAt,
    },
    counts: {
      totalRoster: players.length,
      yes: yesGroup.length,
      maybe: maybeGroup.length,
      no: noGroup.length,
      nonResponder: nonResponderGroup.length,
      sent: sentPlayers,
      failed: failedPlayers,
      optedOut: optedOutPlayers,
    },
    groups: {
      yes: yesGroup,
      maybe: maybeGroup,
      no: noGroup,
      nonResponder: nonResponderGroup,
    },
    players,
  };
}

export async function sendLeagueDayAvailabilityAsk(
  db: Db,
  clock: Clock,
  notifications: NotificationTransport,
  organizerId: string,
  leagueId: string,
  seasonId: string,
  leagueDayId: string,
  baseURL = "http://localhost:3000",
): Promise<AvailabilityDispatchSummary> {
  const leagueRow = await requireLeagueAccess(db, organizerId, leagueId);
  const { seasonRow, dayRow } = requireSeasonAndLeagueDay(db, leagueId, seasonId, leagueDayId);

  if (dayRow.status === "cancelled") {
    throw new AppError("CONFLICT", "Cannot send Availability asks for a cancelled League Day.");
  }

  const now = clock.now();
  db.update(leagueDay)
    .set({ askSentAt: now, updatedAt: now })
    .where(eq(leagueDay.id, dayRow.id))
    .run();

  return dispatchLeagueDayNotifications(db, clock, notifications, {
    leagueRow,
    seasonRow,
    dayRow,
    kind: "ask",
    triggerSource: "manual",
    baseURL,
  });
}

export async function remindLeagueDayNonResponders(
  db: Db,
  clock: Clock,
  notifications: NotificationTransport,
  organizerId: string,
  leagueId: string,
  seasonId: string,
  leagueDayId: string,
  baseURL = "http://localhost:3000",
): Promise<AvailabilityDispatchSummary> {
  const leagueRow = await requireLeagueAccess(db, organizerId, leagueId);
  const { seasonRow, dayRow } = requireSeasonAndLeagueDay(db, leagueId, seasonId, leagueDayId);

  if (dayRow.status === "cancelled") {
    throw new AppError(
      "CONFLICT",
      "Cannot send Availability reminders for a cancelled League Day.",
    );
  }

  const now = clock.now();
  db.update(leagueDay)
    .set({ reminderSentAt: now, updatedAt: now })
    .where(eq(leagueDay.id, dayRow.id))
    .run();

  return dispatchLeagueDayNotifications(db, clock, notifications, {
    leagueRow,
    seasonRow,
    dayRow,
    kind: "reminder",
    triggerSource: "manual",
    baseURL,
  });
}

export async function runAvailabilitySchedulerTick(
  db: Db,
  clock: Clock,
  notifications: NotificationTransport,
  options?: { baseURL?: string; leagueId?: string },
): Promise<SchedulerTickResult> {
  const now = clock.now();
  const baseURL = options?.baseURL ?? "http://localhost:3000";

  const whereClause = options?.leagueId
    ? and(ne(leagueDay.status, "cancelled"), eq(leagueDay.leagueId, options.leagueId))
    : ne(leagueDay.status, "cancelled");

  const candidates = db
    .select({
      dayRow: leagueDay,
      seasonRow: season,
      leagueRow: league,
    })
    .from(leagueDay)
    .innerJoin(season, eq(season.id, leagueDay.seasonId))
    .innerJoin(league, eq(league.id, leagueDay.leagueId))
    .where(whereClause)
    .orderBy(asc(leagueDay.date), asc(leagueDay.createdAt))
    .all();

  let evaluatedLeagueDays = 0;
  let asksSent = 0;
  let remindersSent = 0;
  let sent = 0;
  let failed = 0;
  let optedOut = 0;
  let skippedOptedOutChannel = 0;
  const dispatchedDays: SchedulerTickResult["dispatchedDays"] = [];

  for (const { dayRow, seasonRow, leagueRow } of candidates) {
    const todayLocal = getLocalDateInTimezone(now, leagueRow.timezone);
    const daysUntil = diffCalendarDays(todayLocal, dayRow.date);
    if (daysUntil < 0) {
      continue;
    }

    evaluatedLeagueDays += 1;

    if (
      dayRow.autoAskDispatchedAt === null &&
      dayRow.askSentAt === null &&
      daysUntil <= leagueRow.defaultAskDaysBefore
    ) {
      const [claimed] = db
        .update(leagueDay)
        .set({
          autoAskDispatchedAt: now,
          askSentAt: now,
          updatedAt: now,
        })
        .where(
          and(
            eq(leagueDay.id, dayRow.id),
            isNull(leagueDay.autoAskDispatchedAt),
            isNull(leagueDay.askSentAt),
          ),
        )
        .returning({ id: leagueDay.id })
        .all();

      if (claimed) {
        const summary = await dispatchLeagueDayNotifications(db, clock, notifications, {
          leagueRow,
          seasonRow,
          dayRow,
          kind: "ask",
          triggerSource: "scheduler",
          baseURL,
        });
        asksSent += 1;
        sent += summary.sentCount;
        failed += summary.failedCount;
        optedOut += summary.optedOutCount;
        skippedOptedOutChannel += summary.skippedOptedOutChannelCount;
        dispatchedDays.push({
          leagueId: leagueRow.id,
          leagueDayId: dayRow.id,
          date: dayRow.date,
          kind: "ask",
          recipientCount: summary.targetedPlayers,
        });
      }
      continue;
    }

    if (
      dayRow.autoReminderDispatchedAt === null &&
      dayRow.reminderSentAt === null &&
      daysUntil <= leagueRow.defaultReminderDaysBefore
    ) {
      if (dayRow.askSentAt !== null) {
        const askLocalDate = getLocalDateInTimezone(dayRow.askSentAt, leagueRow.timezone);
        if (askLocalDate >= todayLocal) {
          continue;
        }
      }

      const [claimed] = db
        .update(leagueDay)
        .set({
          autoReminderDispatchedAt: now,
          reminderSentAt: now,
          updatedAt: now,
        })
        .where(
          and(
            eq(leagueDay.id, dayRow.id),
            isNull(leagueDay.autoReminderDispatchedAt),
            isNull(leagueDay.reminderSentAt),
          ),
        )
        .returning({ id: leagueDay.id })
        .all();

      if (claimed) {
        const summary = await dispatchLeagueDayNotifications(db, clock, notifications, {
          leagueRow,
          seasonRow,
          dayRow,
          kind: "reminder",
          triggerSource: "scheduler",
          baseURL,
        });
        remindersSent += 1;
        sent += summary.sentCount;
        failed += summary.failedCount;
        optedOut += summary.optedOutCount;
        skippedOptedOutChannel += summary.skippedOptedOutChannelCount;
        dispatchedDays.push({
          leagueId: leagueRow.id,
          leagueDayId: dayRow.id,
          date: dayRow.date,
          kind: "reminder",
          recipientCount: summary.targetedPlayers,
        });
      }
    }
  }

  return {
    evaluatedAt: now,
    evaluatedLeagueDays,
    asksSent,
    remindersSent,
    deliveries: {
      sent,
      failed,
      optedOut,
      skippedOptedOutChannel,
    },
    dispatchedDays,
  };
}
