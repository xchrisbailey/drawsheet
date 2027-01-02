import { checkRosterCapacity } from "#/features/community/capacity.server.ts";
import { randomBytes, randomUUID } from "node:crypto";
import { and, asc, desc, eq, inArray, ne, sql } from "drizzle-orm";
import type { Fee, SeasonFeeRole } from "#/features/leagues/fees.ts";
import {
  leagueFeeFromRow,
  resolveEffectiveFee,
  seasonFeeOverrideFromRow,
} from "#/features/leagues/fees.ts";
import { requireLeagueAccess } from "#/features/leagues/leagues.server.ts";
import { normalizeOptionalText } from "#/features/players/players.schema.ts";
import type {
  PublicMatchResultSummary,
  SeasonStandings,
} from "#/features/results/results.schema.ts";
import {
  computeSeasonStandings,
  loadMatchResultsForMatches,
  toPublicMatchResultSummary,
} from "#/features/results/results.server.ts";
import type { Clock } from "#/server/clock.ts";
import type { Db } from "#/server/db.ts";
import { AppError } from "#/server/errors.ts";
import { getPreferredChannels } from "#/server/notification-helpers.ts";
import type { NotificationTransport, NotificationType } from "#/server/notifications.ts";
import { buildPlayerMagicUrl, hashToken } from "#/server/tokens.ts";
import type {
  CourtSlot,
  GenderCategory,
  LeagueDayStatus,
  LeagueDiscipline,
  LeagueFormat,
  LineupStatus,
  MatchSide,
  MatchSlotStatus,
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
  seasonSubMember,
  subInvite,
  team,
  teamBye,
  teamMatch,
  teamMember,
} from "#/server/schema.ts";
import { generateRoundRobinSchedule } from "./round-robin.ts";
import type {
  AddLeagueDayInput,
  CancelLeagueDayInput,
  GenerateLeagueDaysInput,
  ParsedCreateSeasonInput,
  ParsedUpdateSeasonInput,
  RescheduleLeagueDayInput,
  UpdateLeagueDayInput,
} from "./seasons.schema.ts";
import {
  formatCourtTimeShort,
  formatLeagueDayDate,
  generateRecurringDates,
  getTimezoneShortName,
  MAX_LEAGUE_DAYS_PER_SEASON,
} from "./seasons.schema.ts";

export type SeasonSummary = {
  id: string;
  leagueId: string;
  name: string;
  startDate: string;
  endDate: string;
  shareToken: string;
  sharePath: string;
  shareUrl: string;
  rolledOverFromSeasonId: string | null;
  /** The Season's own Fee override, or null when it follows the League default. */
  fee: Fee | null;
  effectiveFee: Fee;
  leagueDayCount: number;
  teamCount: number;
  rosterCount: number;
  subListCount: number;
  createdAt: Date;
  updatedAt: Date;
};

export type LeagueDayAvailabilityCounts = {
  yes: number;
  maybe: number;
  no: number;
  nonResponder: number;
  totalRoster: number;
};

export type SeasonLeagueDay = {
  id: string;
  seasonId: string;
  leagueId: string;
  date: string;
  venue: string;
  courtSlots: Array<CourtSlot>;
  status: LeagueDayStatus;
  rescheduledFromDate: string | null;
  lineupStatus: LineupStatus;
  notes: string | null;
  isVenueOverridden: boolean;
  isCourtSlotsOverridden: boolean;
  askSentAt: Date | null;
  reminderSentAt: Date | null;
  availabilityCounts: LeagueDayAvailabilityCounts;
  createdAt: Date;
  updatedAt: Date;
};

export type SeasonRosterPlayer = {
  id: string;
  name: string;
  email: string | null;
  phone: string | null;
  preferredChannel: PlayerNotificationChannel;
  skillLabel: string | null;
  active: boolean;
  isSubList: boolean;
};

export type SeasonTeam = {
  id: string;
  seasonId: string;
  name: string;
  members: Array<SeasonRosterPlayer>;
  createdAt: Date;
  updatedAt: Date;
};

export type PriorSeasonOption = {
  id: string;
  name: string;
  startDate: string;
  endDate: string;
  teamCount: number;
  rosterCount: number;
  subListCount: number;
};

export type TeamRef = {
  id: string;
  name: string;
};

export type SeasonTeamMatch = {
  id: string;
  seasonId: string;
  leagueDayId: string;
  teamA: TeamRef;
  teamB: TeamRef;
  sortOrder: number;
  createdAt: Date;
  updatedAt: Date;
};

export type SeasonTeamBye = {
  id: string;
  seasonId: string;
  leagueDayId: string;
  teamId: string;
  teamName: string;
  createdAt: Date;
};

export type SeasonDetail = {
  season: SeasonSummary;
  league: {
    id: string;
    name: string;
    discipline: LeagueDiscipline;
    format: LeagueFormat;
    timezone: string;
    defaultVenue: string;
    defaultCourtSlots: Array<CourtSlot>;
    fee: Fee;
  };
  leagueDays: Array<SeasonLeagueDay>;
  teams: Array<SeasonTeam>;
  teamMatches: Array<SeasonTeamMatch>;
  teamByes: Array<SeasonTeamBye>;
  poolPlayers: Array<SeasonRosterPlayer>;
  subListPlayers: Array<SeasonRosterPlayer>;
  eligibleRegularPlayers: Array<SeasonRosterPlayer>;
  eligibleSubListPlayers: Array<SeasonRosterPlayer>;
  priorSeasons: Array<PriorSeasonOption>;
  standings?: SeasonStandings;
};

export type RolloverSummary = {
  sourceSeasonId: string;
  sourceSeasonName: string;
  teamsCopied: number;
  playersCopied: number;
  subListCopied: number;
  skippedInactiveOrMovedCount: number;
};

export type RolloverResult = {
  season: SeasonDetail;
  summary: RolloverSummary;
};

export type PublicSeasonPlayer = {
  id: string;
  name: string;
  skillLabel: string | null;
};

export type PublicLineupSlot = {
  side: MatchSide;
  position: number;
  status: MatchSlotStatus;
  isSub: boolean;
  player: PublicSeasonPlayer | null;
};

export type PublicTeamMatchLine = {
  matchId: string;
  lineNumber: number;
  label: string;
  court: string | null;
  startTime: string | null;
  formattedTime: string | null;
  sideASlots: Array<PublicLineupSlot>;
  sideBSlots: Array<PublicLineupSlot>;
  result?: PublicMatchResultSummary | null;
};

export type PublicPoolMatch = {
  matchId: string;
  sortOrder: number;
  court: string;
  startTime: string;
  formattedTime: string;
  sideASlots: Array<PublicLineupSlot>;
  sideBSlots: Array<PublicLineupSlot>;
  result?: PublicMatchResultSummary | null;
};

export type PublicPublishedLineup = {
  publishedAt: Date | null;
  teamMatchLines: Array<{
    teamMatchId: string;
    teamA: TeamRef;
    teamB: TeamRef;
    lines: Array<PublicTeamMatchLine>;
  }>;
  poolMatches: Array<PublicPoolMatch>;
  poolByes: Array<PublicSeasonPlayer>;
};

export type PublicTeamMatch = {
  id: string;
  teamA: TeamRef;
  teamB: TeamRef;
};

export type PublicTeamBye = {
  id: string;
  teamId: string;
  teamName: string;
};

export type PublicSeasonLeagueDay = {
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
  lineupStatus: LineupStatus;
  notes: string | null;
  teamMatches: Array<PublicTeamMatch>;
  teamByes: Array<PublicTeamBye>;
  publishedLineup: PublicPublishedLineup | null;
};

export type PublicSeasonView =
  | { status: "invalid" }
  | {
      status: "valid";
      league: {
        id: string;
        name: string;
        discipline: LeagueDiscipline;
        format: LeagueFormat;
        genderCategory: GenderCategory;
        timezone: string;
        defaultVenue: string;
      };
      season: {
        id: string;
        name: string;
        startDate: string;
        endDate: string;
      };
      leagueDays: Array<PublicSeasonLeagueDay>;
      teams: Array<{
        id: string;
        name: string;
        players: Array<PublicSeasonPlayer>;
      }>;
      poolPlayers: Array<PublicSeasonPlayer>;
      subListPlayers: Array<PublicSeasonPlayer>;
      standings?: SeasonStandings;
    };

function generateShareToken() {
  const token = randomBytes(24).toString("base64url");
  return { token, tokenHash: hashToken(token) };
}

export function buildSeasonSharePath(token: string): string {
  return `/s/${encodeURIComponent(token)}`;
}

function buildSeasonShareUrl(token: string, baseURL: string): string {
  const normalizedBase = baseURL.replace(/\/+$/, "");
  return `${normalizedBase}${buildSeasonSharePath(token)}`;
}

function areCourtSlotsEqual(a: ReadonlyArray<CourtSlot>, b: ReadonlyArray<CourtSlot>): boolean {
  if (a.length !== b.length) {
    return false;
  }
  for (let i = 0; i < a.length; i++) {
    const slotA = a[i];
    const slotB = b[i];
    if (!slotA || !slotB) {
      return false;
    }
    if (slotA.court !== slotB.court || slotA.startTime !== slotB.startTime) {
      return false;
    }
  }
  return true;
}

function cloneCourtSlots(slots: ReadonlyArray<CourtSlot>): Array<CourtSlot> {
  return slots.map((slot) => ({ court: slot.court, startTime: slot.startTime }));
}

const EMPTY_AVAILABILITY_COUNTS: LeagueDayAvailabilityCounts = {
  yes: 0,
  maybe: 0,
  no: 0,
  nonResponder: 0,
  totalRoster: 0,
};

function toSeasonLeagueDay(
  row: typeof leagueDay.$inferSelect,
  leagueDefaults: { defaultVenue: string; defaultCourtSlots: Array<CourtSlot> },
  availabilityCounts: LeagueDayAvailabilityCounts = EMPTY_AVAILABILITY_COUNTS,
): SeasonLeagueDay {
  return {
    id: row.id,
    seasonId: row.seasonId,
    leagueId: row.leagueId,
    date: row.date,
    venue: row.venue,
    courtSlots: row.courtSlots,
    status: row.status,
    rescheduledFromDate: row.rescheduledFromDate,
    lineupStatus: row.lineupStatus,
    notes: row.notes,
    isVenueOverridden: row.venue !== leagueDefaults.defaultVenue,
    isCourtSlotsOverridden: !areCourtSlotsEqual(row.courtSlots, leagueDefaults.defaultCourtSlots),
    askSentAt: row.askSentAt,
    reminderSentAt: row.reminderSentAt,
    availabilityCounts,
    createdAt: row.createdAt,
    updatedAt: row.updatedAt,
  };
}

function toRosterPlayer(row: typeof player.$inferSelect): SeasonRosterPlayer {
  return {
    id: row.id,
    name: row.name,
    email: row.email,
    phone: row.phone,
    preferredChannel: row.preferredChannel,
    skillLabel: row.skillLabel,
    active: row.active,
    isSubList: row.isSubList,
  };
}

function requireSeasonInLeague(
  db: Db,
  leagueId: string,
  seasonId: string,
): typeof season.$inferSelect {
  const [found] = db
    .select()
    .from(season)
    .where(and(eq(season.id, seasonId), eq(season.leagueId, leagueId)))
    .limit(1)
    .all();

  if (!found) {
    throw new AppError("NOT_FOUND", "Season not found.");
  }
  return found;
}

type DbQueryRunner = Db | Parameters<Parameters<Db["transaction"]>[0]>[0];

/**
 * Whether the Player is on a Team or in the Player Pool for this Season. The one
 * roster rule behind a Player's Season Fee role, shared by the Player portal and
 * the Sub invite, so the two can't disagree about who is rostered.
 */
export function isPlayerRosteredInSeason(
  db: DbQueryRunner,
  format: LeagueFormat,
  seasonId: string,
  playerId: string,
): boolean {
  if (format === "team") {
    const [enrolled] = db
      .select({ playerId: teamMember.playerId })
      .from(teamMember)
      .where(and(eq(teamMember.seasonId, seasonId), eq(teamMember.playerId, playerId)))
      .limit(1)
      .all();
    return Boolean(enrolled);
  }

  const [enrolled] = db
    .select({ playerId: seasonPoolMember.playerId })
    .from(seasonPoolMember)
    .where(and(eq(seasonPoolMember.seasonId, seasonId), eq(seasonPoolMember.playerId, playerId)))
    .limit(1)
    .all();
  return Boolean(enrolled);
}

/** A rostered Player owes the Season Fee; anyone else filling in is a Sub. */
export function getSeasonFeeRole(
  db: DbQueryRunner,
  format: LeagueFormat,
  seasonId: string,
  playerId: string,
): SeasonFeeRole {
  return isPlayerRosteredInSeason(db, format, seasonId, playerId) ? "rostered" : "sub";
}

function countBySeason(
  rows: ReadonlyArray<{ seasonId: string; count: number }>,
): Map<string, number> {
  return new Map(rows.map((r) => [r.seasonId, Number(r.count)]));
}

function buildSeasonSummaries(
  db: Db,
  leagueRow: typeof league.$inferSelect,
  seasonRows: ReadonlyArray<typeof season.$inferSelect>,
  baseURL: string,
): Array<SeasonSummary> {
  if (seasonRows.length === 0) {
    return [];
  }
  const leagueFee = leagueFeeFromRow(leagueRow);
  const seasonIds = seasonRows.map((s) => s.id);

  const dayCounts = countBySeason(
    db
      .select({ seasonId: leagueDay.seasonId, count: sql<number>`count(*)` })
      .from(leagueDay)
      .where(inArray(leagueDay.seasonId, seasonIds))
      .groupBy(leagueDay.seasonId)
      .all(),
  );

  const teamCounts = countBySeason(
    db
      .select({ seasonId: team.seasonId, count: sql<number>`count(*)` })
      .from(team)
      .where(inArray(team.seasonId, seasonIds))
      .groupBy(team.seasonId)
      .all(),
  );

  const rosterCounts =
    leagueRow.format === "team"
      ? countBySeason(
          db
            .select({ seasonId: teamMember.seasonId, count: sql<number>`count(*)` })
            .from(teamMember)
            .innerJoin(player, eq(teamMember.playerId, player.id))
            .where(
              and(
                inArray(teamMember.seasonId, seasonIds),
                eq(player.active, true),
                eq(player.isSubList, false),
              ),
            )
            .groupBy(teamMember.seasonId)
            .all(),
        )
      : countBySeason(
          db
            .select({ seasonId: seasonPoolMember.seasonId, count: sql<number>`count(*)` })
            .from(seasonPoolMember)
            .innerJoin(player, eq(seasonPoolMember.playerId, player.id))
            .where(
              and(
                inArray(seasonPoolMember.seasonId, seasonIds),
                eq(player.active, true),
                eq(player.isSubList, false),
              ),
            )
            .groupBy(seasonPoolMember.seasonId)
            .all(),
        );

  const subCounts = countBySeason(
    db
      .select({ seasonId: seasonSubMember.seasonId, count: sql<number>`count(*)` })
      .from(seasonSubMember)
      .innerJoin(player, eq(seasonSubMember.playerId, player.id))
      .where(
        and(
          inArray(seasonSubMember.seasonId, seasonIds),
          eq(player.active, true),
          eq(player.isSubList, true),
        ),
      )
      .groupBy(seasonSubMember.seasonId)
      .all(),
  );

  return seasonRows.map((row) => {
    const fee = seasonFeeOverrideFromRow(row);
    return {
      id: row.id,
      leagueId: row.leagueId,
      name: row.name,
      startDate: row.startDate,
      endDate: row.endDate,
      shareToken: row.shareToken,
      sharePath: buildSeasonSharePath(row.shareToken),
      shareUrl: buildSeasonShareUrl(row.shareToken, baseURL),
      rolledOverFromSeasonId: row.rolledOverFromSeasonId,
      fee,
      effectiveFee: resolveEffectiveFee(leagueFee, fee),
      leagueDayCount: dayCounts.get(row.id) ?? 0,
      teamCount: teamCounts.get(row.id) ?? 0,
      rosterCount: rosterCounts.get(row.id) ?? 0,
      subListCount: subCounts.get(row.id) ?? 0,
      createdAt: row.createdAt,
      updatedAt: row.updatedAt,
    };
  });
}

export async function listLeagueSeasons(
  db: Db,
  organizerId: string,
  leagueId: string,
  baseURL = "http://localhost:3000",
): Promise<Array<SeasonSummary>> {
  const leagueRow = await requireLeagueAccess(db, organizerId, leagueId);

  const seasonRows = db
    .select()
    .from(season)
    .where(eq(season.leagueId, leagueId))
    .orderBy(desc(season.startDate), desc(season.createdAt))
    .all();

  return buildSeasonSummaries(db, leagueRow, seasonRows, baseURL);
}

export async function getSeasonDetail(
  db: Db,
  organizerId: string,
  leagueId: string,
  seasonId: string,
  baseURL = "http://localhost:3000",
): Promise<SeasonDetail> {
  const leagueRow = await requireLeagueAccess(db, organizerId, leagueId);
  const seasonRow = requireSeasonInLeague(db, leagueId, seasonId);

  const [summary] = buildSeasonSummaries(db, leagueRow, [seasonRow], baseURL);
  if (!summary) {
    throw new AppError("NOT_FOUND", "Season not found.");
  }

  const dayRows = db
    .select()
    .from(leagueDay)
    .where(eq(leagueDay.seasonId, seasonId))
    .orderBy(asc(leagueDay.date))
    .all();

  const leaguePlayers = db
    .select()
    .from(player)
    .where(eq(player.leagueId, leagueId))
    .orderBy(asc(player.name), asc(player.createdAt))
    .all();
  const playerMap = new Map(leaguePlayers.map((p) => [p.id, toRosterPlayer(p)]));

  const teams: Array<SeasonTeam> = [];
  const teamMatches: Array<SeasonTeamMatch> = [];
  const teamByes: Array<SeasonTeamBye> = [];
  const enrolledRegularIds = new Set<string>();

  if (leagueRow.format === "team") {
    const teamRows = db
      .select()
      .from(team)
      .where(eq(team.seasonId, seasonId))
      .orderBy(asc(team.name), asc(team.createdAt))
      .all();
    const memberRows = db.select().from(teamMember).where(eq(teamMember.seasonId, seasonId)).all();

    const membersByTeam = new Map<string, Array<SeasonRosterPlayer>>();
    for (const m of memberRows) {
      const rosterPlayer = playerMap.get(m.playerId);
      if (!rosterPlayer || !rosterPlayer.active || rosterPlayer.isSubList) {
        continue;
      }
      enrolledRegularIds.add(m.playerId);
      const list = membersByTeam.get(m.teamId) ?? [];
      list.push(rosterPlayer);
      membersByTeam.set(m.teamId, list);
    }

    const teamNameMap = new Map<string, string>();
    for (const t of teamRows) {
      teamNameMap.set(t.id, t.name);
      const members = (membersByTeam.get(t.id) ?? []).toSorted((a, b) =>
        a.name.localeCompare(b.name),
      );
      teams.push({
        id: t.id,
        seasonId: t.seasonId,
        name: t.name,
        members,
        createdAt: t.createdAt,
        updatedAt: t.updatedAt,
      });
    }

    const dayOrderMap = new Map(dayRows.map((d, idx) => [d.id, idx]));

    const matchRows = db
      .select()
      .from(teamMatch)
      .where(eq(teamMatch.seasonId, seasonId))
      .orderBy(asc(teamMatch.sortOrder), asc(teamMatch.createdAt))
      .all();

    matchRows.sort((a, b) => {
      const dayDiff = (dayOrderMap.get(a.leagueDayId) ?? 0) - (dayOrderMap.get(b.leagueDayId) ?? 0);
      if (dayDiff !== 0) {
        return dayDiff;
      }
      return a.sortOrder - b.sortOrder;
    });

    for (const m of matchRows) {
      const teamAName = teamNameMap.get(m.teamAId);
      const teamBName = teamNameMap.get(m.teamBId);
      if (!teamAName || !teamBName) {
        continue;
      }
      teamMatches.push({
        id: m.id,
        seasonId: m.seasonId,
        leagueDayId: m.leagueDayId,
        teamA: { id: m.teamAId, name: teamAName },
        teamB: { id: m.teamBId, name: teamBName },
        sortOrder: m.sortOrder,
        createdAt: m.createdAt,
        updatedAt: m.updatedAt,
      });
    }

    const byeRows = db
      .select()
      .from(teamBye)
      .where(eq(teamBye.seasonId, seasonId))
      .orderBy(asc(teamBye.createdAt))
      .all();

    byeRows.sort((a, b) => {
      const dayDiff = (dayOrderMap.get(a.leagueDayId) ?? 0) - (dayOrderMap.get(b.leagueDayId) ?? 0);
      if (dayDiff !== 0) {
        return dayDiff;
      }
      const nameA = teamNameMap.get(a.teamId) ?? "";
      const nameB = teamNameMap.get(b.teamId) ?? "";
      return nameA.localeCompare(nameB);
    });

    for (const b of byeRows) {
      const teamName = teamNameMap.get(b.teamId);
      if (!teamName) {
        continue;
      }
      teamByes.push({
        id: b.id,
        seasonId: b.seasonId,
        leagueDayId: b.leagueDayId,
        teamId: b.teamId,
        teamName,
        createdAt: b.createdAt,
      });
    }
  }

  const poolPlayers: Array<SeasonRosterPlayer> = [];
  if (leagueRow.format === "pool") {
    const poolRows = db
      .select()
      .from(seasonPoolMember)
      .where(eq(seasonPoolMember.seasonId, seasonId))
      .all();

    for (const row of poolRows) {
      const rosterPlayer = playerMap.get(row.playerId);
      if (rosterPlayer && rosterPlayer.active && !rosterPlayer.isSubList) {
        enrolledRegularIds.add(row.playerId);
        poolPlayers.push(rosterPlayer);
      }
    }
    poolPlayers.sort((a, b) => a.name.localeCompare(b.name));
  }

  const subMemberRows = db
    .select()
    .from(seasonSubMember)
    .where(eq(seasonSubMember.seasonId, seasonId))
    .all();
  const enrolledSubIds = new Set<string>();
  const subListPlayers: Array<SeasonRosterPlayer> = [];
  for (const row of subMemberRows) {
    const subPlayer = playerMap.get(row.playerId);
    if (subPlayer && subPlayer.active && subPlayer.isSubList) {
      enrolledSubIds.add(row.playerId);
      subListPlayers.push(subPlayer);
    }
  }
  subListPlayers.sort((a, b) => a.name.localeCompare(b.name));

  const eligibleRegularPlayers: Array<SeasonRosterPlayer> = [];
  const eligibleSubListPlayers: Array<SeasonRosterPlayer> = [];
  for (const p of leaguePlayers) {
    if (!p.active) {
      continue;
    }
    const mapped = toRosterPlayer(p);
    if (p.isSubList) {
      if (!enrolledSubIds.has(p.id)) {
        eligibleSubListPlayers.push(mapped);
      }
    } else if (!enrolledRegularIds.has(p.id)) {
      eligibleRegularPlayers.push(mapped);
    }
  }

  const otherSeasonRows = db
    .select()
    .from(season)
    .where(and(eq(season.leagueId, leagueId), ne(season.id, seasonId)))
    .orderBy(desc(season.startDate), desc(season.createdAt))
    .all();
  const otherSummaries = buildSeasonSummaries(db, leagueRow, otherSeasonRows, baseURL);

  const activeRegularRosterIds = new Set<string>();
  for (const playerId of enrolledRegularIds) {
    const p = playerMap.get(playerId);
    if (p && p.active && !p.isSubList) {
      activeRegularRosterIds.add(playerId);
    }
  }
  const totalRoster = activeRegularRosterIds.size;

  const availabilityRows = db
    .select({
      leagueDayId: availability.leagueDayId,
      playerId: availability.playerId,
      response: availability.response,
    })
    .from(availability)
    .where(eq(availability.seasonId, seasonId))
    .all();

  const countsByDayId = new Map<string, { yes: number; maybe: number; no: number }>();
  for (const av of availabilityRows) {
    if (!activeRegularRosterIds.has(av.playerId)) {
      continue;
    }
    const bucket = countsByDayId.get(av.leagueDayId) ?? { yes: 0, maybe: 0, no: 0 };
    if (av.response === "yes") {
      bucket.yes += 1;
    } else if (av.response === "maybe") {
      bucket.maybe += 1;
    } else {
      bucket.no += 1;
    }
    countsByDayId.set(av.leagueDayId, bucket);
  }

  return {
    season: summary,
    league: {
      id: leagueRow.id,
      name: leagueRow.name,
      discipline: leagueRow.discipline,
      format: leagueRow.format,
      timezone: leagueRow.timezone,
      defaultVenue: leagueRow.defaultVenue,
      defaultCourtSlots: leagueRow.defaultCourtSlots,
      fee: leagueFeeFromRow(leagueRow),
    },
    leagueDays: dayRows.map((row) => {
      const bucket = countsByDayId.get(row.id) ?? { yes: 0, maybe: 0, no: 0 };
      const responded = bucket.yes + bucket.maybe + bucket.no;
      return toSeasonLeagueDay(row, leagueRow, {
        yes: bucket.yes,
        maybe: bucket.maybe,
        no: bucket.no,
        nonResponder: Math.max(0, totalRoster - responded),
        totalRoster,
      });
    }),
    teams,
    teamMatches,
    teamByes,
    poolPlayers,
    subListPlayers,
    eligibleRegularPlayers,
    eligibleSubListPlayers,
    priorSeasons: otherSummaries.map((s) => ({
      id: s.id,
      name: s.name,
      startDate: s.startDate,
      endDate: s.endDate,
      teamCount: s.teamCount,
      rosterCount: s.rosterCount,
      subListCount: s.subListCount,
    })),
    standings: computeSeasonStandings(db, seasonId),
  };
}

/**
 * Maps a Season override to its columns. A null or omitted override clears every
 * fee column, which is what "use the League default" means on the row.
 */
function feeOverrideColumns(fee: Fee | null | undefined) {
  return {
    feeKind: fee?.kind ?? null,
    feeAmountCents: fee?.amountCents ?? null,
    feeSubPerPlayCents: fee?.subPerPlayCents ?? null,
    feePaymentNote: fee?.paymentNote ?? null,
  };
}

export async function createSeason(
  db: Db,
  clock: Clock,
  organizerId: string,
  leagueId: string,
  input: Omit<ParsedCreateSeasonInput, "leagueId">,
  baseURL = "http://localhost:3000",
): Promise<SeasonDetail> {
  const leagueRow = await requireLeagueAccess(db, organizerId, leagueId);

  const now = clock.now();
  const seasonId = randomUUID();
  const { token, tokenHash } = generateShareToken();

  const existingSeasonCount = db
    .select({ count: sql<number>`count(*)` })
    .from(season)
    .where(eq(season.leagueId, leagueId))
    .all()[0]?.count;

  const isFirstSeason = Number(existingSeasonCount ?? 0) === 0;
  const rolloverSourceId = input.rolloverFromSeasonId ?? null;
  if (rolloverSourceId) {
    requireSeasonInLeague(db, leagueId, rolloverSourceId);
  }

  const datesSet = new Set<string>(input.initialDates ?? []);
  if (input.scheduleGenerator) {
    const generated = generateRecurringDates(
      input.startDate,
      input.endDate,
      input.scheduleGenerator.weekdays,
      input.scheduleGenerator.intervalWeeks,
    );
    for (const d of generated) {
      datesSet.add(d);
    }
  }
  const initialDates = Array.from(datesSet).toSorted();
  if (initialDates.length > MAX_LEAGUE_DAYS_PER_SEASON) {
    throw new AppError(
      "VALIDATION",
      `A Season can have at most ${MAX_LEAGUE_DAYS_PER_SEASON} League Days.`,
      "endDate",
    );
  }

  const shouldIncludeInitialSubList = !rolloverSourceId && (input.includeSubList ?? isFirstSeason);

  const rolloverSource = rolloverSourceId
    ? requireSeasonInLeague(db, leagueId, rolloverSourceId)
    : null;

  db.transaction((tx) => {
    tx.insert(season)
      .values({
        id: seasonId,
        leagueId,
        name: input.name,
        startDate: input.startDate,
        endDate: input.endDate,
        shareToken: token,
        shareTokenHash: tokenHash,
        rolledOverFromSeasonId: rolloverSourceId,
        ...feeOverrideColumns(input.fee),
        createdAt: now,
        updatedAt: now,
      })
      .run();

    for (const date of initialDates) {
      tx.insert(leagueDay)
        .values({
          id: randomUUID(),
          seasonId,
          leagueId,
          date,
          venue: leagueRow.defaultVenue,
          courtSlots: cloneCourtSlots(leagueRow.defaultCourtSlots),
          status: "scheduled",
          notes: null,
          createdAt: now,
          updatedAt: now,
        })
        .run();
    }

    if (rolloverSource) {
      performSeasonRolloverTx(tx, leagueRow, seasonId, rolloverSource, now);
    } else if (shouldIncludeInitialSubList) {
      const activeSubs = tx
        .select({ id: player.id })
        .from(player)
        .where(
          and(eq(player.leagueId, leagueId), eq(player.isSubList, true), eq(player.active, true)),
        )
        .all();

      for (const sub of activeSubs) {
        tx.insert(seasonSubMember)
          .values({
            seasonId,
            playerId: sub.id,
            createdAt: now,
          })
          .onConflictDoNothing()
          .run();
      }
    }
  });

  return getSeasonDetail(db, organizerId, leagueId, seasonId, baseURL);
}

export async function updateSeason(
  db: Db,
  clock: Clock,
  organizerId: string,
  leagueId: string,
  seasonId: string,
  input: Omit<ParsedUpdateSeasonInput, "leagueId" | "seasonId">,
  baseURL = "http://localhost:3000",
): Promise<SeasonDetail> {
  await requireLeagueAccess(db, organizerId, leagueId);
  requireSeasonInLeague(db, leagueId, seasonId);

  const updateValues = {
    name: input.name,
    startDate: input.startDate,
    endDate: input.endDate,
    updatedAt: clock.now(),
  };
  // An omitted Fee leaves the override alone; null clears it back to the League default.
  const values =
    input.fee === undefined ? updateValues : { ...updateValues, ...feeOverrideColumns(input.fee) };

  await db
    .update(season)
    .set(values)
    .where(and(eq(season.id, seasonId), eq(season.leagueId, leagueId)));

  return getSeasonDetail(db, organizerId, leagueId, seasonId, baseURL);
}

export async function deleteSeason(
  db: Db,
  organizerId: string,
  leagueId: string,
  seasonId: string,
): Promise<void> {
  await requireLeagueAccess(db, organizerId, leagueId);
  requireSeasonInLeague(db, leagueId, seasonId);

  await db.delete(season).where(and(eq(season.id, seasonId), eq(season.leagueId, leagueId)));
}

export async function regenerateSeasonShareLink(
  db: Db,
  clock: Clock,
  organizerId: string,
  leagueId: string,
  seasonId: string,
  baseURL = "http://localhost:3000",
): Promise<SeasonSummary> {
  const leagueRow = await requireLeagueAccess(db, organizerId, leagueId);
  requireSeasonInLeague(db, leagueId, seasonId);

  const { token, tokenHash } = generateShareToken();
  const [updated] = await db
    .update(season)
    .set({
      shareToken: token,
      shareTokenHash: tokenHash,
      updatedAt: clock.now(),
    })
    .where(and(eq(season.id, seasonId), eq(season.leagueId, leagueId)))
    .returning();

  if (!updated) {
    throw new AppError("NOT_FOUND", "Season not found.");
  }

  const [summary] = buildSeasonSummaries(db, leagueRow, [updated], baseURL);
  if (!summary) {
    throw new AppError("NOT_FOUND", "Season not found.");
  }
  return summary;
}

export async function addLeagueDay(
  db: Db,
  clock: Clock,
  organizerId: string,
  leagueId: string,
  seasonId: string,
  input: Omit<AddLeagueDayInput, "leagueId" | "seasonId">,
): Promise<SeasonLeagueDay> {
  const leagueRow = await requireLeagueAccess(db, organizerId, leagueId);
  requireSeasonInLeague(db, leagueId, seasonId);

  const [existing] = db
    .select({ id: leagueDay.id })
    .from(leagueDay)
    .where(and(eq(leagueDay.seasonId, seasonId), eq(leagueDay.date, input.date)))
    .limit(1)
    .all();

  if (existing) {
    throw new AppError(
      "CONFLICT",
      `A League Day on ${input.date} is already scheduled in this Season.`,
      "date",
    );
  }

  const now = clock.now();
  const id = randomUUID();
  const venue = input.venue ?? leagueRow.defaultVenue;
  const courtSlots = cloneCourtSlots(input.courtSlots ?? leagueRow.defaultCourtSlots);
  const notes = normalizeOptionalText(input.notes);

  const [inserted] = await db
    .insert(leagueDay)
    .values({
      id,
      seasonId,
      leagueId,
      date: input.date,
      venue,
      courtSlots,
      status: "scheduled",
      notes,
      createdAt: now,
      updatedAt: now,
    })
    .returning();

  if (!inserted) {
    throw new AppError("INTERNAL", "Failed to create League Day.");
  }

  return toSeasonLeagueDay(inserted, leagueRow);
}

export async function generateLeagueDays(
  db: Db,
  clock: Clock,
  organizerId: string,
  leagueId: string,
  seasonId: string,
  input: Omit<GenerateLeagueDaysInput, "leagueId" | "seasonId">,
): Promise<{ addedDays: Array<SeasonLeagueDay>; skippedDates: Array<string> }> {
  const leagueRow = await requireLeagueAccess(db, organizerId, leagueId);
  const seasonRow = requireSeasonInLeague(db, leagueId, seasonId);

  const candidateDates = generateRecurringDates(
    seasonRow.startDate,
    seasonRow.endDate,
    input.weekdays,
    input.intervalWeeks,
  );
  if (candidateDates.length > MAX_LEAGUE_DAYS_PER_SEASON) {
    throw new AppError(
      "VALIDATION",
      `Generated schedule exceeds the ${MAX_LEAGUE_DAYS_PER_SEASON} League Day limit.`,
      "weekdays",
    );
  }

  if (candidateDates.length === 0) {
    return { addedDays: [], skippedDates: [] };
  }

  const existingRows = db
    .select({ date: leagueDay.date })
    .from(leagueDay)
    .where(eq(leagueDay.seasonId, seasonId))
    .all();
  const existingDateSet = new Set(existingRows.map((r) => r.date));

  const addedRows: Array<typeof leagueDay.$inferSelect> = [];
  const skippedDates: Array<string> = [];
  const now = clock.now();

  db.transaction((tx) => {
    for (const date of candidateDates) {
      if (existingDateSet.has(date)) {
        skippedDates.push(date);
        continue;
      }
      const [inserted] = tx
        .insert(leagueDay)
        .values({
          id: randomUUID(),
          seasonId,
          leagueId,
          date,
          venue: leagueRow.defaultVenue,
          courtSlots: cloneCourtSlots(leagueRow.defaultCourtSlots),
          status: "scheduled",
          notes: null,
          createdAt: now,
          updatedAt: now,
        })
        .returning()
        .all();
      if (inserted) {
        addedRows.push(inserted);
      }
    }
  });

  return {
    addedDays: addedRows.map((row) => toSeasonLeagueDay(row, leagueRow)),
    skippedDates,
  };
}

export async function updateLeagueDay(
  db: Db,
  clock: Clock,
  organizerId: string,
  leagueId: string,
  seasonId: string,
  leagueDayId: string,
  input: Omit<UpdateLeagueDayInput, "leagueId" | "seasonId" | "leagueDayId">,
): Promise<SeasonLeagueDay> {
  const leagueRow = await requireLeagueAccess(db, organizerId, leagueId);
  requireSeasonInLeague(db, leagueId, seasonId);

  const [existing] = db
    .select()
    .from(leagueDay)
    .where(and(eq(leagueDay.id, leagueDayId), eq(leagueDay.seasonId, seasonId)))
    .limit(1)
    .all();

  if (!existing) {
    throw new AppError("NOT_FOUND", "League Day not found.");
  }

  if (input.date !== existing.date) {
    const [duplicateDate] = db
      .select({ id: leagueDay.id })
      .from(leagueDay)
      .where(
        and(
          eq(leagueDay.seasonId, seasonId),
          eq(leagueDay.date, input.date),
          ne(leagueDay.id, leagueDayId),
        ),
      )
      .limit(1)
      .all();

    if (duplicateDate) {
      throw new AppError(
        "CONFLICT",
        `Another League Day is already scheduled on ${input.date}.`,
        "date",
      );
    }
  }

  const now = clock.now();
  const [updated] = await db
    .update(leagueDay)
    .set({
      date: input.date,
      venue: input.venue,
      courtSlots: cloneCourtSlots(input.courtSlots),
      notes: normalizeOptionalText(input.notes),
      updatedAt: now,
    })
    .where(and(eq(leagueDay.id, leagueDayId), eq(leagueDay.seasonId, seasonId)))
    .returning();

  if (!updated) {
    throw new AppError("NOT_FOUND", "League Day not found.");
  }

  return toSeasonLeagueDay(updated, leagueRow);
}

export type LeagueDayRainoutResult = {
  leagueDay: SeasonLeagueDay;
  recipientScope: "scheduled_players" | "enrolled_active_players";
  targetedPlayers: number;
  sentCount: number;
  failedCount: number;
  optedOutCount: number;
  skippedOptedOutChannelCount: number;
};

type RainoutTargetPlayers = {
  recipientScope: "scheduled_players" | "enrolled_active_players";
  players: Array<typeof player.$inferSelect>;
};

function loadRainoutTargetPlayers(
  db: Db,
  leagueFormat: LeagueFormat,
  seasonId: string,
  dayRow: typeof leagueDay.$inferSelect,
): RainoutTargetPlayers {
  if (dayRow.lineupStatus === "published") {
    const slotRows = db
      .select({ playerId: matchSlot.playerId })
      .from(matchSlot)
      .where(eq(matchSlot.leagueDayId, dayRow.id))
      .all();

    const scheduledIds = Array.from(
      new Set(slotRows.map((s) => s.playerId).filter((id): id is string => Boolean(id))),
    );
    if (scheduledIds.length === 0) {
      return { recipientScope: "scheduled_players", players: [] };
    }

    const scheduledPlayers = db
      .select()
      .from(player)
      .where(and(inArray(player.id, scheduledIds), eq(player.active, true)))
      .orderBy(asc(player.name), asc(player.createdAt))
      .all();

    return { recipientScope: "scheduled_players", players: scheduledPlayers };
  }

  if (leagueFormat === "team") {
    const rows = db
      .select({ playerRow: player })
      .from(teamMember)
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
    return { recipientScope: "enrolled_active_players", players: rows.map((r) => r.playerRow) };
  }

  const rows = db
    .select({ playerRow: player })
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

  return { recipientScope: "enrolled_active_players", players: rows.map((r) => r.playerRow) };
}

async function dispatchRainoutNotifications(
  db: Db,
  clock: Clock,
  notifications: NotificationTransport,
  params: {
    leagueRow: typeof league.$inferSelect;
    seasonRow: typeof season.$inferSelect;
    dayRow: typeof leagueDay.$inferSelect;
    targetPlayers: ReadonlyArray<typeof player.$inferSelect>;
    type: NotificationType;
    subject: string;
    buildBody: (targetPlayer: typeof player.$inferSelect, magicUrl: string | null) => string;
    linkLabel: string;
    baseURL: string;
    metadata?: Record<string, string>;
  },
): Promise<{
  targetedPlayers: number;
  sentCount: number;
  failedCount: number;
  optedOutCount: number;
  skippedOptedOutChannelCount: number;
}> {
  const {
    leagueRow,
    seasonRow,
    dayRow,
    targetPlayers,
    type,
    subject,
    buildBody,
    linkLabel,
    baseURL,
    metadata,
  } = params;

  const now = clock.now();
  let targetedPlayers = 0;
  let sentCount = 0;
  let failedCount = 0;
  let optedOutCount = 0;
  let skippedOptedOutChannelCount = 0;

  for (const targetPlayer of targetPlayers) {
    targetedPlayers += 1;
    const magicUrl = buildPlayerMagicUrl(targetPlayer.magicToken, baseURL);
    const body = buildBody(targetPlayer, magicUrl);
    const channels = getPreferredChannels(targetPlayer.preferredChannel);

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
            organizerUserId: null,
            notificationType: type,
            channel,
            recipient,
            status: "opted_out",
            providerMessageId: null,
            error: "Channel opted out (STOP)",
            triggerSource: "manual",
            createdAt: now,
          })
          .run();
        continue;
      }

      const result = await notifications.send({
        to: recipient,
        channel,
        type,
        subject: channel === "email" ? subject : undefined,
        body,
        links: magicUrl ? [{ label: linkLabel, url: magicUrl }] : undefined,
        metadata: {
          leagueId: leagueRow.id,
          seasonId: seasonRow.id,
          leagueDayId: dayRow.id,
          playerId: targetPlayer.id,
          ...metadata,
        },
      });

      db.insert(notificationDelivery)
        .values({
          id: randomUUID(),
          leagueId: leagueRow.id,
          seasonId: seasonRow.id,
          leagueDayId: dayRow.id,
          playerId: targetPlayer.id,
          organizerUserId: null,
          notificationType: type,
          channel,
          recipient,
          status: result.status,
          providerMessageId: result.providerMessageId ?? null,
          error: result.error ?? null,
          triggerSource: "manual",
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
    targetedPlayers,
    sentCount,
    failedCount,
    optedOutCount,
    skippedOptedOutChannelCount,
  };
}

export async function cancelLeagueDay(
  db: Db,
  clock: Clock,
  notifications: NotificationTransport,
  organizerId: string,
  leagueId: string,
  seasonId: string,
  leagueDayId: string,
  input?: Omit<CancelLeagueDayInput, "leagueId" | "seasonId" | "leagueDayId">,
  baseURL = "http://localhost:3000",
): Promise<LeagueDayRainoutResult> {
  const leagueRow = await requireLeagueAccess(db, organizerId, leagueId);
  const seasonRow = requireSeasonInLeague(db, leagueId, seasonId);

  const [existing] = db
    .select()
    .from(leagueDay)
    .where(and(eq(leagueDay.id, leagueDayId), eq(leagueDay.seasonId, seasonId)))
    .limit(1)
    .all();

  if (!existing) {
    throw new AppError("NOT_FOUND", "League Day not found.");
  }
  if (existing.status === "cancelled") {
    throw new AppError("CONFLICT", "This League Day is already cancelled.");
  }

  const now = clock.now();
  const nextNotes =
    input?.notes !== undefined ? normalizeOptionalText(input.notes) : existing.notes;

  const updated = db.transaction((tx) => {
    const [row] = tx
      .update(leagueDay)
      .set({
        status: "cancelled",
        notes: nextNotes,
        updatedAt: now,
      })
      .where(and(eq(leagueDay.id, leagueDayId), eq(leagueDay.seasonId, seasonId)))
      .returning()
      .all();

    if (!row) {
      return null;
    }

    tx.update(subInvite)
      .set({
        status: "cancelled",
        cancelReason: "day_cancelled",
        cancelledAt: now,
        updatedAt: now,
      })
      .where(and(eq(subInvite.leagueDayId, leagueDayId), eq(subInvite.status, "pending")))
      .run();

    return row;
  });

  if (!updated) {
    throw new AppError("NOT_FOUND", "League Day not found.");
  }

  const { recipientScope, players: targetPlayers } = loadRainoutTargetPlayers(
    db,
    leagueRow.format,
    seasonId,
    updated,
  );

  const formattedDate = formatLeagueDayDate(updated.date, leagueRow.timezone);
  const dispatchStats = await dispatchRainoutNotifications(db, clock, notifications, {
    leagueRow,
    seasonRow,
    dayRow: updated,
    targetPlayers,
    type: "league_day_cancelled",
    subject: `[${leagueRow.name}] League Day Cancelled: ${formattedDate}`,
    buildBody: (_targetPlayer, magicUrl) => {
      const lines = [
        `${leagueRow.name}: League Day on ${formattedDate} at ${updated.venue} has been cancelled.`,
      ];
      if (updated.notes) {
        lines.push(`Reason: ${updated.notes}`);
      }
      if (magicUrl) {
        lines.push(`View Season schedule: ${magicUrl}`);
      }
      return lines.join("\n");
    },
    linkLabel: "View Schedule",
    baseURL,
    metadata: { status: "cancelled" },
  });

  return {
    leagueDay: toSeasonLeagueDay(updated, leagueRow),
    recipientScope,
    ...dispatchStats,
  };
}

function remapRescheduledMatchesTx(
  tx: DbTx,
  params: {
    leagueDayId: string;
    format: LeagueFormat;
    previousSlots: ReadonlyArray<CourtSlot>;
    nextSlots: ReadonlyArray<CourtSlot>;
    now: Date;
  },
): void {
  const { leagueDayId, format, previousSlots, nextSlots, now } = params;
  if (areCourtSlotsEqual(previousSlots, nextSlots)) {
    return;
  }

  const dayMatches = tx
    .select()
    .from(match)
    .where(eq(match.leagueDayId, leagueDayId))
    .orderBy(asc(match.sortOrder), asc(match.createdAt))
    .all();

  if (dayMatches.length === 0) {
    return;
  }

  const previousIndexByKey = new Map<string, number>();
  previousSlots.forEach((slot, idx) => {
    previousIndexByKey.set(`${slot.court.toLowerCase()}@@${slot.startTime}`, idx);
  });

  for (let i = 0; i < dayMatches.length; i += 1) {
    const m = dayMatches[i];
    if (!m) {
      continue;
    }

    const key = m.court && m.startTime ? `${m.court.toLowerCase()}@@${m.startTime}` : null;
    const prevIdx = key ? previousIndexByKey.get(key) : undefined;

    if (format === "pool") {
      const targetSlot =
        (prevIdx !== undefined ? nextSlots[prevIdx] : undefined) ??
        nextSlots[m.sortOrder % Math.max(1, nextSlots.length)] ??
        nextSlots[0];
      if (!targetSlot) {
        continue;
      }
      tx.update(match)
        .set({
          court: targetSlot.court,
          startTime: targetSlot.startTime,
          updatedAt: now,
        })
        .where(eq(match.id, m.id))
        .run();
    } else if (m.court !== null || m.startTime !== null) {
      const targetSlot = prevIdx !== undefined ? nextSlots[prevIdx] : undefined;
      tx.update(match)
        .set({
          court: targetSlot ? targetSlot.court : null,
          startTime: targetSlot ? targetSlot.startTime : null,
          updatedAt: now,
        })
        .where(eq(match.id, m.id))
        .run();
    }
  }
}

function loadPublishedMatchSummaryByPlayer(
  db: Db,
  leagueDayId: string,
  timezone: string,
  dateStr: string,
): Map<string, string> {
  const result = new Map<string, string>();
  const tzAbbr = getTimezoneShortName(dateStr, timezone);
  const dayMatches = db.select().from(match).where(eq(match.leagueDayId, leagueDayId)).all();
  if (dayMatches.length === 0) {
    return result;
  }
  const matchById = new Map(dayMatches.map((m) => [m.id, m]));
  const slots = db.select().from(matchSlot).where(eq(matchSlot.leagueDayId, leagueDayId)).all();

  for (const slot of slots) {
    if (!slot.playerId || result.has(slot.playerId)) {
      continue;
    }
    const m = matchById.get(slot.matchId);
    if (!m) {
      continue;
    }
    if (m.court && m.startTime) {
      result.set(
        slot.playerId,
        `${m.court} at ${formatCourtTimeShort(dateStr, m.startTime, timezone)} ${tzAbbr}`,
      );
    } else if (m.court) {
      result.set(slot.playerId, m.court);
    }
  }
  return result;
}

export async function rescheduleLeagueDay(
  db: Db,
  clock: Clock,
  notifications: NotificationTransport,
  organizerId: string,
  leagueId: string,
  seasonId: string,
  leagueDayId: string,
  input: Omit<RescheduleLeagueDayInput, "leagueId" | "seasonId" | "leagueDayId">,
  baseURL = "http://localhost:3000",
): Promise<LeagueDayRainoutResult> {
  const leagueRow = await requireLeagueAccess(db, organizerId, leagueId);
  const seasonRow = requireSeasonInLeague(db, leagueId, seasonId);

  const [existing] = db
    .select()
    .from(leagueDay)
    .where(and(eq(leagueDay.id, leagueDayId), eq(leagueDay.seasonId, seasonId)))
    .limit(1)
    .all();

  if (!existing) {
    throw new AppError("NOT_FOUND", "League Day not found.");
  }

  if (input.date !== existing.date) {
    const [duplicateDate] = db
      .select({ id: leagueDay.id })
      .from(leagueDay)
      .where(
        and(
          eq(leagueDay.seasonId, seasonId),
          eq(leagueDay.date, input.date),
          ne(leagueDay.id, leagueDayId),
        ),
      )
      .limit(1)
      .all();

    if (duplicateDate) {
      throw new AppError(
        "CONFLICT",
        `Another League Day is already scheduled on ${input.date}.`,
        "date",
      );
    }
  }

  const now = clock.now();
  const nextVenue = input.venue ?? existing.venue;
  const nextCourtSlots = cloneCourtSlots(input.courtSlots ?? existing.courtSlots);
  const nextNotes = input.notes !== undefined ? normalizeOptionalText(input.notes) : existing.notes;
  const rescheduledFromDate =
    input.date !== existing.date ? existing.date : existing.rescheduledFromDate;

  const updated = db.transaction((tx) => {
    const [row] = tx
      .update(leagueDay)
      .set({
        date: input.date,
        venue: nextVenue,
        courtSlots: nextCourtSlots,
        status: "rescheduled",
        rescheduledFromDate,
        notes: nextNotes,
        updatedAt: now,
      })
      .where(and(eq(leagueDay.id, leagueDayId), eq(leagueDay.seasonId, seasonId)))
      .returning()
      .all();

    if (!row) {
      throw new AppError("NOT_FOUND", "League Day not found.");
    }

    remapRescheduledMatchesTx(tx, {
      leagueDayId: row.id,
      format: leagueRow.format,
      previousSlots: existing.courtSlots,
      nextSlots: nextCourtSlots,
      now,
    });

    return row;
  });

  const { recipientScope, players: targetPlayers } = loadRainoutTargetPlayers(
    db,
    leagueRow.format,
    seasonId,
    updated,
  );

  const newFormattedDate = formatLeagueDayDate(updated.date, leagueRow.timezone);
  const oldFormattedDate = formatLeagueDayDate(existing.date, leagueRow.timezone);
  const tzAbbr = getTimezoneShortName(updated.date, leagueRow.timezone);
  const slotsSummary = updated.courtSlots
    .map(
      (slot) =>
        `${slot.court} at ${formatCourtTimeShort(updated.date, slot.startTime, leagueRow.timezone)} ${tzAbbr}`,
    )
    .join(" / ");
  const playerMatchSummary =
    updated.lineupStatus === "published"
      ? loadPublishedMatchSummaryByPlayer(db, updated.id, leagueRow.timezone, updated.date)
      : new Map<string, string>();

  const dispatchStats = await dispatchRainoutNotifications(db, clock, notifications, {
    leagueRow,
    seasonRow,
    dayRow: updated,
    targetPlayers,
    type: "league_day_rescheduled",
    subject: `[${leagueRow.name}] League Day Rescheduled: ${newFormattedDate}`,
    buildBody: (targetPlayer, magicUrl) => {
      const headline =
        updated.date !== existing.date
          ? `${leagueRow.name}: League Day originally scheduled for ${oldFormattedDate} has been rescheduled to ${newFormattedDate}.`
          : `${leagueRow.name}: Schedule update for ${newFormattedDate}.`;
      const lines = [headline, `Venue: ${updated.venue}`, `Courts & Times: ${slotsSummary}`];
      const assignedCourtTime = playerMatchSummary.get(targetPlayer.id);
      if (assignedCourtTime) {
        lines.push(`Your Match: ${assignedCourtTime}`);
      }
      if (updated.notes) {
        lines.push(`Notes: ${updated.notes}`);
      }
      if (magicUrl) {
        lines.push(`View schedule & Availability: ${magicUrl}`);
      }
      return lines.join("\n");
    },
    linkLabel: "View Schedule",
    baseURL,
    metadata: {
      status: "rescheduled",
      newDate: updated.date,
      previousDate: existing.date,
    },
  });

  return {
    leagueDay: toSeasonLeagueDay(updated, leagueRow),
    recipientScope,
    ...dispatchStats,
  };
}

export async function deleteLeagueDay(
  db: Db,
  organizerId: string,
  leagueId: string,
  seasonId: string,
  leagueDayId: string,
): Promise<void> {
  await requireLeagueAccess(db, organizerId, leagueId);
  requireSeasonInLeague(db, leagueId, seasonId);

  const deleted = await db
    .delete(leagueDay)
    .where(and(eq(leagueDay.id, leagueDayId), eq(leagueDay.seasonId, seasonId)))
    .returning({ id: leagueDay.id });

  if (deleted.length === 0) {
    throw new AppError("NOT_FOUND", "League Day not found.");
  }
}

function normalizeTeamName(name: string): string {
  return name.trim().toLowerCase();
}

function getTeamWithMembers(db: Db, seasonId: string, teamId: string): SeasonTeam {
  const [teamRow] = db
    .select()
    .from(team)
    .where(and(eq(team.id, teamId), eq(team.seasonId, seasonId)))
    .limit(1)
    .all();

  if (!teamRow) {
    throw new AppError("NOT_FOUND", "Team not found.");
  }

  const memberRows = db
    .select({ playerRow: player })
    .from(teamMember)
    .innerJoin(player, eq(teamMember.playerId, player.id))
    .where(and(eq(teamMember.seasonId, seasonId), eq(teamMember.teamId, teamId)))
    .orderBy(asc(player.name), asc(player.createdAt))
    .all();

  return {
    id: teamRow.id,
    seasonId: teamRow.seasonId,
    name: teamRow.name,
    members: memberRows.map((m) => toRosterPlayer(m.playerRow)),
    createdAt: teamRow.createdAt,
    updatedAt: teamRow.updatedAt,
  };
}

export async function createTeam(
  db: Db,
  clock: Clock,
  organizerId: string,
  leagueId: string,
  seasonId: string,
  name: string,
): Promise<SeasonTeam> {
  const leagueRow = await requireLeagueAccess(db, organizerId, leagueId);
  if (leagueRow.format !== "team") {
    throw new AppError("CONFLICT", "Teams are only available in Team-format Leagues.");
  }
  requireSeasonInLeague(db, leagueId, seasonId);

  const normalized = normalizeTeamName(name);
  const [duplicate] = db
    .select({ id: team.id })
    .from(team)
    .where(and(eq(team.seasonId, seasonId), eq(team.nameNormalized, normalized)))
    .limit(1)
    .all();

  if (duplicate) {
    throw new AppError("CONFLICT", `A Team named "${name}" already exists in this Season.`, "name");
  }

  const now = clock.now();
  const teamId = randomUUID();
  await db.insert(team).values({
    id: teamId,
    seasonId,
    leagueId,
    name,
    nameNormalized: normalized,
    createdAt: now,
    updatedAt: now,
  });

  return getTeamWithMembers(db, seasonId, teamId);
}

export async function updateTeam(
  db: Db,
  clock: Clock,
  organizerId: string,
  leagueId: string,
  seasonId: string,
  teamId: string,
  name: string,
): Promise<SeasonTeam> {
  const leagueRow = await requireLeagueAccess(db, organizerId, leagueId);
  if (leagueRow.format !== "team") {
    throw new AppError("CONFLICT", "Teams are only available in Team-format Leagues.");
  }
  requireSeasonInLeague(db, leagueId, seasonId);

  const [existing] = db
    .select()
    .from(team)
    .where(and(eq(team.id, teamId), eq(team.seasonId, seasonId)))
    .limit(1)
    .all();

  if (!existing) {
    throw new AppError("NOT_FOUND", "Team not found.");
  }

  const normalized = normalizeTeamName(name);
  const [duplicate] = db
    .select({ id: team.id })
    .from(team)
    .where(
      and(eq(team.seasonId, seasonId), eq(team.nameNormalized, normalized), ne(team.id, teamId)),
    )
    .limit(1)
    .all();

  if (duplicate) {
    throw new AppError("CONFLICT", `A Team named "${name}" already exists in this Season.`, "name");
  }

  await db
    .update(team)
    .set({
      name,
      nameNormalized: normalized,
      updatedAt: clock.now(),
    })
    .where(and(eq(team.id, teamId), eq(team.seasonId, seasonId)));

  return getTeamWithMembers(db, seasonId, teamId);
}

export async function deleteTeam(
  db: Db,
  organizerId: string,
  leagueId: string,
  seasonId: string,
  teamId: string,
): Promise<void> {
  const leagueRow = await requireLeagueAccess(db, organizerId, leagueId);
  if (leagueRow.format !== "team") {
    throw new AppError("CONFLICT", "Teams are only available in Team-format Leagues.");
  }
  requireSeasonInLeague(db, leagueId, seasonId);

  const deleted = await db
    .delete(team)
    .where(and(eq(team.id, teamId), eq(team.seasonId, seasonId)))
    .returning({ id: team.id });

  if (deleted.length === 0) {
    throw new AppError("NOT_FOUND", "Team not found.");
  }
}

export async function assignPlayerToTeam(
  db: Db,
  clock: Clock,
  organizerId: string,
  leagueId: string,
  seasonId: string,
  teamId: string,
  playerId: string,
): Promise<SeasonTeam> {
  const leagueRow = await requireLeagueAccess(db, organizerId, leagueId);
  if (leagueRow.format !== "team") {
    throw new AppError("CONFLICT", "Teams are only available in Team-format Leagues.");
  }
  requireSeasonInLeague(db, leagueId, seasonId);

  const [targetTeam] = db
    .select()
    .from(team)
    .where(and(eq(team.id, teamId), eq(team.seasonId, seasonId)))
    .limit(1)
    .all();
  if (!targetTeam) {
    throw new AppError("NOT_FOUND", "Team not found.");
  }

  const [playerRow] = db
    .select()
    .from(player)
    .where(and(eq(player.id, playerId), eq(player.leagueId, leagueId)))
    .limit(1)
    .all();
  if (!playerRow) {
    throw new AppError("NOT_FOUND", "Player not found in this League.");
  }
  if (!playerRow.active) {
    throw new AppError("CONFLICT", `Reactivate ${playerRow.name} before assigning them to a Team.`);
  }
  if (playerRow.isSubList) {
    throw new AppError(
      "CONFLICT",
      `${playerRow.name} is on the Sub List. Move them to the regular roster before assigning to a Team.`,
    );
  }

  const [existingAssignment] = db
    .select({ teamId: teamMember.teamId, teamName: team.name })
    .from(teamMember)
    .innerJoin(team, eq(teamMember.teamId, team.id))
    .where(and(eq(teamMember.seasonId, seasonId), eq(teamMember.playerId, playerId)))
    .limit(1)
    .all();

  if (existingAssignment) {
    if (existingAssignment.teamId === teamId) {
      return getTeamWithMembers(db, seasonId, teamId);
    }
    throw new AppError(
      "CONFLICT",
      `${playerRow.name} is already assigned to ${existingAssignment.teamName} in this Season.`,
    );
  }

  db.transaction((tx) => {
    tx.insert(teamMember)
      .values({
        seasonId,
        teamId,
        playerId,
        createdAt: clock.now(),
      })
      .run();
    checkRosterCapacity(tx, seasonId);
  });

  return getTeamWithMembers(db, seasonId, teamId);
}

export async function removePlayerFromTeam(
  db: Db,
  organizerId: string,
  leagueId: string,
  seasonId: string,
  teamId: string,
  playerId: string,
): Promise<void> {
  const leagueRow = await requireLeagueAccess(db, organizerId, leagueId);
  if (leagueRow.format !== "team") {
    throw new AppError("CONFLICT", "Teams are only available in Team-format Leagues.");
  }
  requireSeasonInLeague(db, leagueId, seasonId);

  const deleted = await db
    .delete(teamMember)
    .where(
      and(
        eq(teamMember.seasonId, seasonId),
        eq(teamMember.teamId, teamId),
        eq(teamMember.playerId, playerId),
      ),
    )
    .returning({ playerId: teamMember.playerId });

  if (deleted.length === 0) {
    throw new AppError("NOT_FOUND", "Player is not assigned to this Team.");
  }
}

export async function enrollPoolPlayers(
  db: Db,
  clock: Clock,
  organizerId: string,
  leagueId: string,
  seasonId: string,
  playerIds: Array<string>,
): Promise<SeasonDetail> {
  const leagueRow = await requireLeagueAccess(db, organizerId, leagueId);
  if (leagueRow.format !== "pool") {
    throw new AppError("CONFLICT", "Player Pool enrollment is only for Pool-format Leagues.");
  }
  requireSeasonInLeague(db, leagueId, seasonId);

  const uniqueIds = Array.from(new Set(playerIds));
  const playerRows = db
    .select()
    .from(player)
    .where(and(eq(player.leagueId, leagueId), inArray(player.id, uniqueIds)))
    .all();

  if (playerRows.length !== uniqueIds.length) {
    throw new AppError("NOT_FOUND", "One or more selected Players were not found in this League.");
  }

  for (const p of playerRows) {
    if (!p.active) {
      throw new AppError("CONFLICT", `Reactivate ${p.name} before enrolling in the Player Pool.`);
    }
    if (p.isSubList) {
      throw new AppError(
        "CONFLICT",
        `${p.name} is on the Sub List. Move them to the regular roster before enrolling in the Player Pool.`,
      );
    }
  }

  const now = clock.now();
  db.transaction((tx) => {
    for (const playerId of uniqueIds) {
      tx.insert(seasonPoolMember)
        .values({
          seasonId,
          playerId,
          createdAt: now,
        })
        .onConflictDoNothing()
        .run();
    }
    checkRosterCapacity(tx, seasonId);
  });

  return getSeasonDetail(db, organizerId, leagueId, seasonId);
}

export async function removePoolPlayer(
  db: Db,
  organizerId: string,
  leagueId: string,
  seasonId: string,
  playerId: string,
): Promise<void> {
  const leagueRow = await requireLeagueAccess(db, organizerId, leagueId);
  if (leagueRow.format !== "pool") {
    throw new AppError("CONFLICT", "Player Pool enrollment is only for Pool-format Leagues.");
  }
  requireSeasonInLeague(db, leagueId, seasonId);

  const deleted = await db
    .delete(seasonPoolMember)
    .where(and(eq(seasonPoolMember.seasonId, seasonId), eq(seasonPoolMember.playerId, playerId)))
    .returning({ playerId: seasonPoolMember.playerId });

  if (deleted.length === 0) {
    throw new AppError("NOT_FOUND", "Player is not enrolled in this Season's Player Pool.");
  }
}

export async function enrollSeasonSubPlayers(
  db: Db,
  clock: Clock,
  organizerId: string,
  leagueId: string,
  seasonId: string,
  playerIds: Array<string>,
): Promise<SeasonDetail> {
  await requireLeagueAccess(db, organizerId, leagueId);
  requireSeasonInLeague(db, leagueId, seasonId);

  const uniqueIds = Array.from(new Set(playerIds));
  const playerRows = db
    .select()
    .from(player)
    .where(and(eq(player.leagueId, leagueId), inArray(player.id, uniqueIds)))
    .all();

  if (playerRows.length !== uniqueIds.length) {
    throw new AppError("NOT_FOUND", "One or more selected Players were not found in this League.");
  }

  for (const p of playerRows) {
    if (!p.active) {
      throw new AppError("CONFLICT", `Reactivate ${p.name} before adding them to the Sub List.`);
    }
    if (!p.isSubList) {
      throw new AppError("CONFLICT", `${p.name} is on the regular roster, not the Sub List.`);
    }
  }

  const now = clock.now();
  db.transaction((tx) => {
    for (const playerId of uniqueIds) {
      tx.insert(seasonSubMember)
        .values({
          seasonId,
          playerId,
          createdAt: now,
        })
        .onConflictDoNothing()
        .run();
    }
  });

  return getSeasonDetail(db, organizerId, leagueId, seasonId);
}

export async function removeSeasonSubPlayer(
  db: Db,
  organizerId: string,
  leagueId: string,
  seasonId: string,
  playerId: string,
): Promise<void> {
  await requireLeagueAccess(db, organizerId, leagueId);
  requireSeasonInLeague(db, leagueId, seasonId);

  const deleted = await db
    .delete(seasonSubMember)
    .where(and(eq(seasonSubMember.seasonId, seasonId), eq(seasonSubMember.playerId, playerId)))
    .returning({ playerId: seasonSubMember.playerId });

  if (deleted.length === 0) {
    throw new AppError("NOT_FOUND", "Player is not on this Season's Sub List.");
  }
}

type DbTx = Parameters<Parameters<Db["transaction"]>[0]>[0];

function performSeasonRolloverTx(
  tx: DbTx,
  leagueRow: typeof league.$inferSelect,
  targetSeasonId: string,
  sourceSeason: typeof season.$inferSelect,
  now: Date,
): RolloverSummary {
  let teamsCopied = 0;
  let playersCopied = 0;
  let subListCopied = 0;
  let skippedInactiveOrMovedCount = 0;

  tx.update(season)
    .set({
      rolledOverFromSeasonId: sourceSeason.id,
      updatedAt: now,
    })
    .where(eq(season.id, targetSeasonId))
    .run();

  if (leagueRow.format === "team") {
    const sourceTeams = tx
      .select()
      .from(team)
      .where(eq(team.seasonId, sourceSeason.id))
      .orderBy(asc(team.name), asc(team.createdAt))
      .all();

    const existingTargetTeams = tx
      .select()
      .from(team)
      .where(eq(team.seasonId, targetSeasonId))
      .all();
    const targetTeamByNorm = new Map(existingTargetTeams.map((t) => [t.nameNormalized, t.id]));

    const teamIdMap = new Map<string, string>();
    for (const srcTeam of sourceTeams) {
      const existingTargetId = targetTeamByNorm.get(srcTeam.nameNormalized);
      if (existingTargetId) {
        teamIdMap.set(srcTeam.id, existingTargetId);
      } else {
        const newTeamId = randomUUID();
        tx.insert(team)
          .values({
            id: newTeamId,
            seasonId: targetSeasonId,
            leagueId: leagueRow.id,
            name: srcTeam.name,
            nameNormalized: srcTeam.nameNormalized,
            createdAt: now,
            updatedAt: now,
          })
          .run();
        teamIdMap.set(srcTeam.id, newTeamId);
        targetTeamByNorm.set(srcTeam.nameNormalized, newTeamId);
        teamsCopied += 1;
      }
    }

    const existingAssignedIds = new Set(
      tx
        .select({ playerId: teamMember.playerId })
        .from(teamMember)
        .where(eq(teamMember.seasonId, targetSeasonId))
        .all()
        .map((r) => r.playerId),
    );

    const sourceMembers = tx
      .select({
        teamId: teamMember.teamId,
        playerRow: player,
      })
      .from(teamMember)
      .innerJoin(player, eq(teamMember.playerId, player.id))
      .where(eq(teamMember.seasonId, sourceSeason.id))
      .all();

    for (const entry of sourceMembers) {
      if (!entry.playerRow.active || entry.playerRow.isSubList) {
        skippedInactiveOrMovedCount += 1;
        continue;
      }
      const mappedTeamId = teamIdMap.get(entry.teamId);
      if (!mappedTeamId || existingAssignedIds.has(entry.playerRow.id)) {
        continue;
      }
      tx.insert(teamMember)
        .values({
          seasonId: targetSeasonId,
          teamId: mappedTeamId,
          playerId: entry.playerRow.id,
          createdAt: now,
        })
        .onConflictDoNothing()
        .run();
      existingAssignedIds.add(entry.playerRow.id);
      playersCopied += 1;
    }
  } else {
    const existingPoolIds = new Set(
      tx
        .select({ playerId: seasonPoolMember.playerId })
        .from(seasonPoolMember)
        .where(eq(seasonPoolMember.seasonId, targetSeasonId))
        .all()
        .map((r) => r.playerId),
    );

    const sourcePoolMembers = tx
      .select({ playerRow: player })
      .from(seasonPoolMember)
      .innerJoin(player, eq(seasonPoolMember.playerId, player.id))
      .where(eq(seasonPoolMember.seasonId, sourceSeason.id))
      .all();

    for (const entry of sourcePoolMembers) {
      if (!entry.playerRow.active || entry.playerRow.isSubList) {
        skippedInactiveOrMovedCount += 1;
        continue;
      }
      if (existingPoolIds.has(entry.playerRow.id)) {
        continue;
      }
      tx.insert(seasonPoolMember)
        .values({
          seasonId: targetSeasonId,
          playerId: entry.playerRow.id,
          createdAt: now,
        })
        .onConflictDoNothing()
        .run();
      existingPoolIds.add(entry.playerRow.id);
      playersCopied += 1;
    }
  }

  const existingSubIds = new Set(
    tx
      .select({ playerId: seasonSubMember.playerId })
      .from(seasonSubMember)
      .where(eq(seasonSubMember.seasonId, targetSeasonId))
      .all()
      .map((r) => r.playerId),
  );

  const sourceSubs = tx
    .select({ playerRow: player })
    .from(seasonSubMember)
    .innerJoin(player, eq(seasonSubMember.playerId, player.id))
    .where(eq(seasonSubMember.seasonId, sourceSeason.id))
    .all();

  const activeLeagueSubs = tx
    .select()
    .from(player)
    .where(
      and(eq(player.leagueId, leagueRow.id), eq(player.isSubList, true), eq(player.active, true)),
    )
    .all();

  const subIdsToEnroll = new Set<string>();
  for (const entry of sourceSubs) {
    if (entry.playerRow.active && entry.playerRow.isSubList) {
      subIdsToEnroll.add(entry.playerRow.id);
    }
  }
  for (const sub of activeLeagueSubs) {
    subIdsToEnroll.add(sub.id);
  }

  for (const subId of subIdsToEnroll) {
    if (existingSubIds.has(subId)) {
      continue;
    }
    tx.insert(seasonSubMember)
      .values({
        seasonId: targetSeasonId,
        playerId: subId,
        createdAt: now,
      })
      .onConflictDoNothing()
      .run();
    existingSubIds.add(subId);
    subListCopied += 1;
  }

  return {
    sourceSeasonId: sourceSeason.id,
    sourceSeasonName: sourceSeason.name,
    teamsCopied,
    playersCopied,
    subListCopied,
    skippedInactiveOrMovedCount,
  };
}

export async function rolloverFromSeason(
  db: Db,
  clock: Clock,
  organizerId: string,
  leagueId: string,
  seasonId: string,
  sourceSeasonId: string,
  baseURL = "http://localhost:3000",
): Promise<RolloverResult> {
  const leagueRow = await requireLeagueAccess(db, organizerId, leagueId);
  requireSeasonInLeague(db, leagueId, seasonId);
  if (seasonId === sourceSeasonId) {
    throw new AppError("VALIDATION", "Choose a different Season to carry over from.");
  }
  const sourceSeason = requireSeasonInLeague(db, leagueId, sourceSeasonId);

  const now = clock.now();
  const summary = db.transaction((tx) => {
    const result = performSeasonRolloverTx(tx, leagueRow, seasonId, sourceSeason, now);
    checkRosterCapacity(tx, seasonId);
    return result;
  });

  const updatedSeason = await getSeasonDetail(db, organizerId, leagueId, seasonId, baseURL);
  return {
    season: updatedSeason,
    summary,
  };
}

async function requireTeamSeason(db: Db, organizerId: string, leagueId: string, seasonId: string) {
  const leagueRow = await requireLeagueAccess(db, organizerId, leagueId);
  if (leagueRow.format !== "team") {
    throw new AppError(
      "CONFLICT",
      "Team Match schedules are only available in Team-format Leagues.",
    );
  }
  const seasonRow = requireSeasonInLeague(db, leagueId, seasonId);
  return { leagueRow, seasonRow };
}

export async function generateTeamSchedule(
  db: Db,
  clock: Clock,
  organizerId: string,
  leagueId: string,
  seasonId: string,
  options?: { replaceExisting?: boolean },
  baseURL = "http://localhost:3000",
): Promise<SeasonDetail> {
  await requireTeamSeason(db, organizerId, leagueId, seasonId);

  const teamRows = db
    .select({ id: team.id })
    .from(team)
    .where(eq(team.seasonId, seasonId))
    .orderBy(asc(team.name), asc(team.createdAt), asc(team.id))
    .all();

  if (teamRows.length < 2) {
    throw new AppError(
      "CONFLICT",
      "Add at least 2 Teams to this Season before generating a round-robin schedule.",
    );
  }

  const dayRows = db
    .select({ id: leagueDay.id })
    .from(leagueDay)
    .where(and(eq(leagueDay.seasonId, seasonId), ne(leagueDay.status, "cancelled")))
    .orderBy(asc(leagueDay.date))
    .all();

  if (dayRows.length === 0) {
    throw new AppError(
      "CONFLICT",
      "Add at least one scheduled League Day before generating a Team Match schedule.",
    );
  }

  const existingMatch = db
    .select({ id: teamMatch.id })
    .from(teamMatch)
    .where(eq(teamMatch.seasonId, seasonId))
    .limit(1)
    .all()[0];
  const existingBye = db
    .select({ id: teamBye.id })
    .from(teamBye)
    .where(eq(teamBye.seasonId, seasonId))
    .limit(1)
    .all()[0];

  if ((existingMatch || existingBye) && !options?.replaceExisting) {
    throw new AppError(
      "CONFLICT",
      "A Team Match schedule already exists for this Season. Confirm replacement to regenerate.",
    );
  }

  const generated = generateRoundRobinSchedule(
    teamRows.map((t) => t.id),
    dayRows.map((d) => d.id),
  );
  const now = clock.now();

  db.transaction((tx) => {
    if (options?.replaceExisting) {
      tx.delete(teamMatch).where(eq(teamMatch.seasonId, seasonId)).run();
      tx.delete(teamBye).where(eq(teamBye.seasonId, seasonId)).run();
    }

    for (const dayPlan of generated) {
      for (let idx = 0; idx < dayPlan.matches.length; idx += 1) {
        const pair = dayPlan.matches[idx];
        if (!pair) {
          continue;
        }
        tx.insert(teamMatch)
          .values({
            id: randomUUID(),
            seasonId,
            leagueId,
            leagueDayId: dayPlan.leagueDayId,
            teamAId: pair.teamAId,
            teamBId: pair.teamBId,
            sortOrder: idx,
            createdAt: now,
            updatedAt: now,
          })
          .run();
      }

      if (dayPlan.byeTeamId) {
        tx.insert(teamBye)
          .values({
            id: randomUUID(),
            seasonId,
            leagueId,
            leagueDayId: dayPlan.leagueDayId,
            teamId: dayPlan.byeTeamId,
            createdAt: now,
          })
          .run();
      }
    }
  });

  return getSeasonDetail(db, organizerId, leagueId, seasonId, baseURL);
}

function requireLeagueDayInSeason(
  db: Db,
  seasonId: string,
  leagueDayId: string,
): typeof leagueDay.$inferSelect {
  const [dayRow] = db
    .select()
    .from(leagueDay)
    .where(and(eq(leagueDay.id, leagueDayId), eq(leagueDay.seasonId, seasonId)))
    .limit(1)
    .all();

  if (!dayRow) {
    throw new AppError("NOT_FOUND", "League Day not found in this Season.");
  }
  return dayRow;
}

function requireTeamsInSeason(
  db: Db,
  seasonId: string,
  teamIds: ReadonlyArray<string>,
): Map<string, typeof team.$inferSelect> {
  const uniqueIds = Array.from(new Set(teamIds));
  const rows = db
    .select()
    .from(team)
    .where(and(eq(team.seasonId, seasonId), inArray(team.id, uniqueIds)))
    .all();

  if (rows.length !== uniqueIds.length) {
    throw new AppError("NOT_FOUND", "One or more selected Teams were not found in this Season.");
  }
  return new Map(rows.map((r) => [r.id, r]));
}

function assertTeamsFreeOnLeagueDay(
  db: Db,
  seasonId: string,
  dayRow: typeof leagueDay.$inferSelect,
  teamMap: Map<string, typeof team.$inferSelect>,
  targetTeamIds: ReadonlyArray<string>,
  excludeMatchId?: string,
): void {
  const dayMatches = db
    .select()
    .from(teamMatch)
    .where(and(eq(teamMatch.seasonId, seasonId), eq(teamMatch.leagueDayId, dayRow.id)))
    .all();

  for (const m of dayMatches) {
    if (excludeMatchId && m.id === excludeMatchId) {
      continue;
    }
    for (const tid of targetTeamIds) {
      if (m.teamAId === tid || m.teamBId === tid) {
        const teamName = teamMap.get(tid)?.name ?? "Team";
        throw new AppError(
          "CONFLICT",
          `${teamName} is already scheduled in a Team Match on ${dayRow.date}.`,
        );
      }
    }
  }

  const dayByes = db
    .select()
    .from(teamBye)
    .where(and(eq(teamBye.seasonId, seasonId), eq(teamBye.leagueDayId, dayRow.id)))
    .all();

  for (const b of dayByes) {
    if (targetTeamIds.includes(b.teamId)) {
      const teamName = teamMap.get(b.teamId)?.name ?? "Team";
      throw new AppError("CONFLICT", `${teamName} is already assigned a Bye on ${dayRow.date}.`);
    }
  }
}

export async function createTeamMatch(
  db: Db,
  clock: Clock,
  organizerId: string,
  leagueId: string,
  seasonId: string,
  input: { leagueDayId: string; teamAId: string; teamBId: string },
  baseURL = "http://localhost:3000",
): Promise<SeasonDetail> {
  await requireTeamSeason(db, organizerId, leagueId, seasonId);
  if (input.teamAId === input.teamBId) {
    throw new AppError("VALIDATION", "Select two different Teams for a Team Match.", "teamBId");
  }

  const dayRow = requireLeagueDayInSeason(db, seasonId, input.leagueDayId);
  const teamMap = requireTeamsInSeason(db, seasonId, [input.teamAId, input.teamBId]);
  const now = clock.now();

  db.transaction((tx) => {
    assertTeamsFreeOnLeagueDay(tx, seasonId, dayRow, teamMap, [input.teamAId, input.teamBId]);

    const existingDayMatches = tx
      .select({ sortOrder: teamMatch.sortOrder })
      .from(teamMatch)
      .where(and(eq(teamMatch.seasonId, seasonId), eq(teamMatch.leagueDayId, dayRow.id)))
      .all();
    const maxSort = existingDayMatches.reduce((acc, m) => Math.max(acc, m.sortOrder), -1);

    tx.insert(teamMatch)
      .values({
        id: randomUUID(),
        seasonId,
        leagueId,
        leagueDayId: dayRow.id,
        teamAId: input.teamAId,
        teamBId: input.teamBId,
        sortOrder: maxSort + 1,
        createdAt: now,
        updatedAt: now,
      })
      .run();
  });

  return getSeasonDetail(db, organizerId, leagueId, seasonId, baseURL);
}

export async function updateTeamMatch(
  db: Db,
  clock: Clock,
  organizerId: string,
  leagueId: string,
  seasonId: string,
  teamMatchId: string,
  input: { leagueDayId: string; teamAId: string; teamBId: string },
  baseURL = "http://localhost:3000",
): Promise<SeasonDetail> {
  await requireTeamSeason(db, organizerId, leagueId, seasonId);
  if (input.teamAId === input.teamBId) {
    throw new AppError("VALIDATION", "Select two different Teams for a Team Match.", "teamBId");
  }

  const [existing] = db
    .select()
    .from(teamMatch)
    .where(and(eq(teamMatch.id, teamMatchId), eq(teamMatch.seasonId, seasonId)))
    .limit(1)
    .all();

  if (!existing) {
    throw new AppError("NOT_FOUND", "Team Match not found.");
  }

  const targetDay = requireLeagueDayInSeason(db, seasonId, input.leagueDayId);
  const teamMap = requireTeamsInSeason(db, seasonId, [input.teamAId, input.teamBId]);
  const now = clock.now();

  db.transaction((tx) => {
    assertTeamsFreeOnLeagueDay(
      tx,
      seasonId,
      targetDay,
      teamMap,
      [input.teamAId, input.teamBId],
      teamMatchId,
    );

    let nextSortOrder = existing.sortOrder;
    if (existing.leagueDayId !== targetDay.id) {
      const targetDayMatches = tx
        .select({ sortOrder: teamMatch.sortOrder })
        .from(teamMatch)
        .where(and(eq(teamMatch.seasonId, seasonId), eq(teamMatch.leagueDayId, targetDay.id)))
        .all();
      nextSortOrder = targetDayMatches.reduce((acc, m) => Math.max(acc, m.sortOrder), -1) + 1;
    }

    tx.update(teamMatch)
      .set({
        leagueDayId: targetDay.id,
        teamAId: input.teamAId,
        teamBId: input.teamBId,
        sortOrder: nextSortOrder,
        updatedAt: now,
      })
      .where(and(eq(teamMatch.id, teamMatchId), eq(teamMatch.seasonId, seasonId)))
      .run();
  });

  return getSeasonDetail(db, organizerId, leagueId, seasonId, baseURL);
}

export async function deleteTeamMatch(
  db: Db,
  organizerId: string,
  leagueId: string,
  seasonId: string,
  teamMatchId: string,
  baseURL = "http://localhost:3000",
): Promise<SeasonDetail> {
  await requireTeamSeason(db, organizerId, leagueId, seasonId);

  const deleted = await db
    .delete(teamMatch)
    .where(and(eq(teamMatch.id, teamMatchId), eq(teamMatch.seasonId, seasonId)))
    .returning({ id: teamMatch.id });

  if (deleted.length === 0) {
    throw new AppError("NOT_FOUND", "Team Match not found.");
  }

  return getSeasonDetail(db, organizerId, leagueId, seasonId, baseURL);
}

export async function swapTeamMatchTeams(
  db: Db,
  clock: Clock,
  organizerId: string,
  leagueId: string,
  seasonId: string,
  input: { leagueDayId: string; firstTeamId: string; secondTeamId: string },
  baseURL = "http://localhost:3000",
): Promise<SeasonDetail> {
  await requireTeamSeason(db, organizerId, leagueId, seasonId);
  if (input.firstTeamId === input.secondTeamId) {
    throw new AppError("VALIDATION", "Select two different Teams to swap.", "secondTeamId");
  }

  const dayRow = requireLeagueDayInSeason(db, seasonId, input.leagueDayId);
  requireTeamsInSeason(db, seasonId, [input.firstTeamId, input.secondTeamId]);
  const now = clock.now();

  db.transaction((tx) => {
    const dayMatches = tx
      .select()
      .from(teamMatch)
      .where(and(eq(teamMatch.seasonId, seasonId), eq(teamMatch.leagueDayId, dayRow.id)))
      .all();
    const dayByes = tx
      .select()
      .from(teamBye)
      .where(and(eq(teamBye.seasonId, seasonId), eq(teamBye.leagueDayId, dayRow.id)))
      .all();

    type SlotRef =
      | { kind: "matchA"; match: typeof teamMatch.$inferSelect }
      | { kind: "matchB"; match: typeof teamMatch.$inferSelect }
      | { kind: "bye"; bye: typeof teamBye.$inferSelect };

    const findSlot = (tid: string): SlotRef | null => {
      for (const m of dayMatches) {
        if (m.teamAId === tid) {
          return { kind: "matchA", match: m };
        }
        if (m.teamBId === tid) {
          return { kind: "matchB", match: m };
        }
      }
      for (const b of dayByes) {
        if (b.teamId === tid) {
          return { kind: "bye", bye: b };
        }
      }
      return null;
    };

    const firstSlot = findSlot(input.firstTeamId);
    const secondSlot = findSlot(input.secondTeamId);

    if (!firstSlot || !secondSlot) {
      throw new AppError(
        "CONFLICT",
        `Both Teams must be scheduled in a Team Match or on a Bye on ${dayRow.date} to swap.`,
      );
    }

    const applySlotTeam = (slot: SlotRef, newTeamId: string) => {
      if (slot.kind === "matchA") {
        tx.update(teamMatch)
          .set({ teamAId: newTeamId, updatedAt: now })
          .where(eq(teamMatch.id, slot.match.id))
          .run();
      } else if (slot.kind === "matchB") {
        tx.update(teamMatch)
          .set({ teamBId: newTeamId, updatedAt: now })
          .where(eq(teamMatch.id, slot.match.id))
          .run();
      } else {
        tx.update(teamBye).set({ teamId: newTeamId }).where(eq(teamBye.id, slot.bye.id)).run();
      }
    };

    if (
      firstSlot.kind !== "bye" &&
      secondSlot.kind !== "bye" &&
      firstSlot.match.id === secondSlot.match.id
    ) {
      // Flipping sides within the same Team Match.
      tx.update(teamMatch)
        .set({
          teamAId: firstSlot.match.teamBId,
          teamBId: firstSlot.match.teamAId,
          updatedAt: now,
        })
        .where(eq(teamMatch.id, firstSlot.match.id))
        .run();
      return;
    }

    applySlotTeam(firstSlot, input.secondTeamId);
    applySlotTeam(secondSlot, input.firstTeamId);
  });

  return getSeasonDetail(db, organizerId, leagueId, seasonId, baseURL);
}

export async function swapTeamMatchesBetweenDays(
  db: Db,
  clock: Clock,
  organizerId: string,
  leagueId: string,
  seasonId: string,
  input: { firstMatchId: string; secondMatchId: string },
  baseURL = "http://localhost:3000",
): Promise<SeasonDetail> {
  await requireTeamSeason(db, organizerId, leagueId, seasonId);
  if (input.firstMatchId === input.secondMatchId) {
    throw new AppError("VALIDATION", "Select two different Team Matches to swap.", "secondMatchId");
  }

  const matchRows = db
    .select()
    .from(teamMatch)
    .where(
      and(
        eq(teamMatch.seasonId, seasonId),
        inArray(teamMatch.id, [input.firstMatchId, input.secondMatchId]),
      ),
    )
    .all();

  const first = matchRows.find((m) => m.id === input.firstMatchId);
  const second = matchRows.find((m) => m.id === input.secondMatchId);
  if (!first || !second) {
    throw new AppError("NOT_FOUND", "One or both Team Matches were not found in this Season.");
  }

  const firstDay = requireLeagueDayInSeason(db, seasonId, first.leagueDayId);
  const secondDay = requireLeagueDayInSeason(db, seasonId, second.leagueDayId);
  const teamMap = requireTeamsInSeason(db, seasonId, [
    first.teamAId,
    first.teamBId,
    second.teamAId,
    second.teamBId,
  ]);
  const now = clock.now();

  db.transaction((tx) => {
    if (firstDay.id !== secondDay.id) {
      assertTeamsFreeOnLeagueDay(
        tx,
        seasonId,
        secondDay,
        teamMap,
        [first.teamAId, first.teamBId],
        second.id,
      );
      assertTeamsFreeOnLeagueDay(
        tx,
        seasonId,
        firstDay,
        teamMap,
        [second.teamAId, second.teamBId],
        first.id,
      );
    }

    tx.update(teamMatch)
      .set({
        leagueDayId: second.leagueDayId,
        sortOrder: second.sortOrder,
        updatedAt: now,
      })
      .where(eq(teamMatch.id, first.id))
      .run();

    tx.update(teamMatch)
      .set({
        leagueDayId: first.leagueDayId,
        sortOrder: first.sortOrder,
        updatedAt: now,
      })
      .where(eq(teamMatch.id, second.id))
      .run();
  });

  return getSeasonDetail(db, organizerId, leagueId, seasonId, baseURL);
}

export async function setLeagueDayBye(
  db: Db,
  clock: Clock,
  organizerId: string,
  leagueId: string,
  seasonId: string,
  input: { leagueDayId: string; teamId: string | null },
  baseURL = "http://localhost:3000",
): Promise<SeasonDetail> {
  await requireTeamSeason(db, organizerId, leagueId, seasonId);
  const dayRow = requireLeagueDayInSeason(db, seasonId, input.leagueDayId);
  const now = clock.now();

  if (input.teamId === null) {
    await db
      .delete(teamBye)
      .where(and(eq(teamBye.seasonId, seasonId), eq(teamBye.leagueDayId, dayRow.id)));
    return getSeasonDetail(db, organizerId, leagueId, seasonId, baseURL);
  }

  const targetTeamId = input.teamId;
  const teamMap = requireTeamsInSeason(db, seasonId, [targetTeamId]);
  const targetTeamName = teamMap.get(targetTeamId)?.name ?? "Team";

  db.transaction((tx) => {
    const existingByes = tx
      .select()
      .from(teamBye)
      .where(and(eq(teamBye.seasonId, seasonId), eq(teamBye.leagueDayId, dayRow.id)))
      .all();

    if (existingByes.some((b) => b.teamId === targetTeamId)) {
      return;
    }

    const dayMatches = tx
      .select()
      .from(teamMatch)
      .where(and(eq(teamMatch.seasonId, seasonId), eq(teamMatch.leagueDayId, dayRow.id)))
      .all();

    const playingMatch = dayMatches.find(
      (m) => m.teamAId === targetTeamId || m.teamBId === targetTeamId,
    );

    if (playingMatch) {
      const priorBye = existingByes[0];
      if (!priorBye) {
        throw new AppError(
          "CONFLICT",
          `${targetTeamName} is scheduled in a Team Match on ${dayRow.date}. Edit or remove that match first.`,
        );
      }

      if (playingMatch.teamAId === targetTeamId) {
        tx.update(teamMatch)
          .set({ teamAId: priorBye.teamId, updatedAt: now })
          .where(eq(teamMatch.id, playingMatch.id))
          .run();
      } else {
        tx.update(teamMatch)
          .set({ teamBId: priorBye.teamId, updatedAt: now })
          .where(eq(teamMatch.id, playingMatch.id))
          .run();
      }

      tx.update(teamBye).set({ teamId: targetTeamId }).where(eq(teamBye.id, priorBye.id)).run();
      return;
    }

    const priorBye = existingByes[0];
    if (priorBye) {
      tx.update(teamBye).set({ teamId: targetTeamId }).where(eq(teamBye.id, priorBye.id)).run();
    } else {
      tx.insert(teamBye)
        .values({
          id: randomUUID(),
          seasonId,
          leagueId,
          leagueDayId: dayRow.id,
          teamId: targetTeamId,
          createdAt: now,
        })
        .run();
    }
  });

  return getSeasonDetail(db, organizerId, leagueId, seasonId, baseURL);
}

function buildPublicSideSlots(
  matchId: string,
  side: MatchSide,
  slotsPerSide: number,
  slotByKey: ReadonlyMap<string, typeof matchSlot.$inferSelect>,
  playerMap: ReadonlyMap<string, PublicSeasonPlayer>,
): Array<PublicLineupSlot> {
  const result: Array<PublicLineupSlot> = [];
  for (let pos = 1; pos <= slotsPerSide; pos += 1) {
    const existing = slotByKey.get(`${matchId}:${side}:${pos}`);
    result.push({
      side,
      position: pos,
      status: existing?.status ?? "empty",
      isSub: existing?.isSub ?? false,
      player: existing?.playerId ? (playerMap.get(existing.playerId) ?? null) : null,
    });
  }
  return result;
}

export function loadPublicSeasonLeagueDays(
  db: Db,
  seasonId: string,
  timezone: string,
  format: LeagueFormat,
  teamNameMap?: ReadonlyMap<string, string>,
  discipline: LeagueDiscipline = "doubles",
): Array<PublicSeasonLeagueDay> {
  const dayRows = db
    .select()
    .from(leagueDay)
    .where(eq(leagueDay.seasonId, seasonId))
    .orderBy(asc(leagueDay.date))
    .all();

  const matchesByDay = new Map<string, Array<PublicTeamMatch>>();
  const byesByDay = new Map<string, Array<PublicTeamBye>>();

  if (format === "team") {
    const resolvedNameMap =
      teamNameMap ??
      new Map(
        db
          .select({ id: team.id, name: team.name })
          .from(team)
          .where(eq(team.seasonId, seasonId))
          .all()
          .map((t) => [t.id, t.name]),
      );

    const matchRows = db
      .select()
      .from(teamMatch)
      .where(eq(teamMatch.seasonId, seasonId))
      .orderBy(asc(teamMatch.sortOrder), asc(teamMatch.createdAt))
      .all();

    for (const m of matchRows) {
      const teamAName = resolvedNameMap.get(m.teamAId);
      const teamBName = resolvedNameMap.get(m.teamBId);
      if (!teamAName || !teamBName) {
        continue;
      }
      const list = matchesByDay.get(m.leagueDayId) ?? [];
      list.push({
        id: m.id,
        teamA: { id: m.teamAId, name: teamAName },
        teamB: { id: m.teamBId, name: teamBName },
      });
      matchesByDay.set(m.leagueDayId, list);
    }

    const byeRows = db
      .select()
      .from(teamBye)
      .where(eq(teamBye.seasonId, seasonId))
      .orderBy(asc(teamBye.createdAt))
      .all();

    for (const b of byeRows) {
      const teamName = resolvedNameMap.get(b.teamId);
      if (!teamName) {
        continue;
      }
      const list = byesByDay.get(b.leagueDayId) ?? [];
      list.push({
        id: b.id,
        teamId: b.teamId,
        teamName,
      });
      byesByDay.set(b.leagueDayId, list);
    }
  }

  const publishedDayIds = dayRows.filter((d) => d.lineupStatus === "published").map((d) => d.id);

  const publishedMatchRows =
    publishedDayIds.length > 0
      ? db
          .select()
          .from(match)
          .where(inArray(match.leagueDayId, publishedDayIds))
          .orderBy(asc(match.sortOrder), asc(match.lineNumber), asc(match.createdAt))
          .all()
      : [];
  const publishedResultsByMatchId = loadMatchResultsForMatches(
    db,
    publishedMatchRows.map((m) => m.id),
  );
  const publishedSlotRows =
    publishedDayIds.length > 0
      ? db
          .select()
          .from(matchSlot)
          .where(inArray(matchSlot.leagueDayId, publishedDayIds))
          .orderBy(asc(matchSlot.side), asc(matchSlot.position))
          .all()
      : [];
  const publishedPoolByeRows =
    publishedDayIds.length > 0 && format === "pool"
      ? db.select().from(poolBye).where(inArray(poolBye.leagueDayId, publishedDayIds)).all()
      : [];

  const referencedPlayerIds = new Set<string>();
  for (const s of publishedSlotRows) {
    if (s.playerId) {
      referencedPlayerIds.add(s.playerId);
    }
  }
  for (const b of publishedPoolByeRows) {
    referencedPlayerIds.add(b.playerId);
  }

  const publicPlayerMap = new Map<string, PublicSeasonPlayer>();
  if (referencedPlayerIds.size > 0) {
    const pRows = db
      .select({
        id: player.id,
        name: player.name,
        skillLabel: player.skillLabel,
      })
      .from(player)
      .where(inArray(player.id, Array.from(referencedPlayerIds)))
      .all();
    for (const p of pRows) {
      publicPlayerMap.set(p.id, p);
    }
  }

  const slotByKey = new Map(
    publishedSlotRows.map((s) => [`${s.matchId}:${s.side}:${s.position}`, s]),
  );
  const matchesByPublishedDay = new Map<string, Array<typeof match.$inferSelect>>();
  for (const m of publishedMatchRows) {
    const list = matchesByPublishedDay.get(m.leagueDayId) ?? [];
    list.push(m);
    matchesByPublishedDay.set(m.leagueDayId, list);
  }
  const poolByesByPublishedDay = new Map<string, Array<PublicSeasonPlayer>>();
  for (const b of publishedPoolByeRows) {
    const p = publicPlayerMap.get(b.playerId);
    if (!p) {
      continue;
    }
    const list = poolByesByPublishedDay.get(b.leagueDayId) ?? [];
    list.push(p);
    poolByesByPublishedDay.set(b.leagueDayId, list);
  }
  for (const list of poolByesByPublishedDay.values()) {
    list.sort((a, b) => a.name.localeCompare(b.name));
  }

  const slotsPerSide = discipline === "singles" ? 1 : 2;
  const linePrefix = discipline === "singles" ? "Singles" : "Doubles";

  return dayRows.map((d) => {
    const tzAbbr = getTimezoneShortName(d.date, timezone);
    const dayTeamMatches = matchesByDay.get(d.id) ?? [];

    let publishedLineup: PublicPublishedLineup | null = null;
    if (d.lineupStatus === "published") {
      const dayLineMatches = matchesByPublishedDay.get(d.id) ?? [];
      if (format === "team") {
        const byTeamMatch = new Map<string, Array<PublicTeamMatchLine>>();
        for (const m of dayLineMatches) {
          if (!m.teamMatchId || m.lineNumber === null) {
            continue;
          }
          const formattedTime = m.startTime
            ? `${formatCourtTimeShort(d.date, m.startTime, timezone)} ${tzAbbr}`
            : null;
          const list = byTeamMatch.get(m.teamMatchId) ?? [];
          const matchResultRow = publishedResultsByMatchId.get(m.id);
          list.push({
            matchId: m.id,
            lineNumber: m.lineNumber,
            label: `${linePrefix} ${m.lineNumber}`,
            court: m.court,
            startTime: m.startTime,
            formattedTime,
            sideASlots: buildPublicSideSlots(m.id, "a", slotsPerSide, slotByKey, publicPlayerMap),
            sideBSlots: buildPublicSideSlots(m.id, "b", slotsPerSide, slotByKey, publicPlayerMap),
            result: matchResultRow ? toPublicMatchResultSummary(matchResultRow) : null,
          });
          byTeamMatch.set(m.teamMatchId, list);
        }

        publishedLineup = {
          publishedAt: d.lineupPublishedAt,
          teamMatchLines: dayTeamMatches.map((tm) => ({
            teamMatchId: tm.id,
            teamA: tm.teamA,
            teamB: tm.teamB,
            lines: (byTeamMatch.get(tm.id) ?? []).sort((a, b) => a.lineNumber - b.lineNumber),
          })),
          poolMatches: [],
          poolByes: [],
        };
      } else {
        const poolMatches: Array<PublicPoolMatch> = dayLineMatches
          .filter((m) => m.teamMatchId === null)
          .map((m) => {
            const startTime = m.startTime ?? d.courtSlots[0]?.startTime ?? "18:00";
            const matchResultRow = publishedResultsByMatchId.get(m.id);
            return {
              matchId: m.id,
              sortOrder: m.sortOrder,
              court: m.court ?? "Court",
              startTime,
              formattedTime: `${formatCourtTimeShort(d.date, startTime, timezone)} ${tzAbbr}`,
              sideASlots: buildPublicSideSlots(m.id, "a", slotsPerSide, slotByKey, publicPlayerMap),
              sideBSlots: buildPublicSideSlots(m.id, "b", slotsPerSide, slotByKey, publicPlayerMap),
              result: matchResultRow ? toPublicMatchResultSummary(matchResultRow) : null,
            };
          });

        publishedLineup = {
          publishedAt: d.lineupPublishedAt,
          teamMatchLines: [],
          poolMatches,
          poolByes: poolByesByPublishedDay.get(d.id) ?? [],
        };
      }
    }

    return {
      id: d.id,
      date: d.date,
      formattedDate: formatLeagueDayDate(d.date, timezone),
      timezoneAbbr: tzAbbr,
      venue: d.venue,
      courtSlots: d.courtSlots.map((slot) => ({
        court: slot.court,
        startTime: slot.startTime,
        formattedTime: formatCourtTimeShort(d.date, slot.startTime, timezone),
      })),
      status: d.status,
      rescheduledFromDate: d.rescheduledFromDate,
      formattedRescheduledFromDate: d.rescheduledFromDate
        ? formatLeagueDayDate(d.rescheduledFromDate, timezone)
        : null,
      lineupStatus: d.lineupStatus,
      notes: d.notes,
      teamMatches: dayTeamMatches,
      teamByes: byesByDay.get(d.id) ?? [],
      publishedLineup,
    };
  });
}

export async function getPublicSeasonByToken(db: Db, token: string): Promise<PublicSeasonView> {
  const trimmed = token.trim();
  if (!trimmed) {
    return { status: "invalid" };
  }

  const tokenHash = hashToken(trimmed);
  const [row] = db
    .select({
      seasonRow: season,
      leagueRow: league,
    })
    .from(season)
    .innerJoin(league, eq(season.leagueId, league.id))
    .where(eq(season.shareTokenHash, tokenHash))
    .limit(1)
    .all();

  if (!row) {
    return { status: "invalid" };
  }

  const { seasonRow, leagueRow } = row;

  const teams: Array<{ id: string; name: string; players: Array<PublicSeasonPlayer> }> = [];
  const poolPlayers: Array<PublicSeasonPlayer> = [];
  const teamNameMap = new Map<string, string>();

  if (leagueRow.format === "team") {
    const teamRows = db
      .select()
      .from(team)
      .where(eq(team.seasonId, seasonRow.id))
      .orderBy(asc(team.name), asc(team.createdAt))
      .all();

    const memberRows = db
      .select({
        teamId: teamMember.teamId,
        playerId: player.id,
        playerName: player.name,
        skillLabel: player.skillLabel,
      })
      .from(teamMember)
      .innerJoin(player, eq(teamMember.playerId, player.id))
      .where(
        and(
          eq(teamMember.seasonId, seasonRow.id),
          eq(player.active, true),
          eq(player.isSubList, false),
        ),
      )
      .orderBy(asc(player.name))
      .all();

    const byTeam = new Map<string, Array<PublicSeasonPlayer>>();
    for (const m of memberRows) {
      const list = byTeam.get(m.teamId) ?? [];
      list.push({
        id: m.playerId,
        name: m.playerName,
        skillLabel: m.skillLabel,
      });
      byTeam.set(m.teamId, list);
    }

    for (const t of teamRows) {
      teamNameMap.set(t.id, t.name);
      teams.push({
        id: t.id,
        name: t.name,
        players: byTeam.get(t.id) ?? [],
      });
    }
  } else {
    const poolRows = db
      .select({
        playerId: player.id,
        playerName: player.name,
        skillLabel: player.skillLabel,
      })
      .from(seasonPoolMember)
      .innerJoin(player, eq(seasonPoolMember.playerId, player.id))
      .where(
        and(
          eq(seasonPoolMember.seasonId, seasonRow.id),
          eq(player.active, true),
          eq(player.isSubList, false),
        ),
      )
      .orderBy(asc(player.name))
      .all();

    for (const p of poolRows) {
      poolPlayers.push({
        id: p.playerId,
        name: p.playerName,
        skillLabel: p.skillLabel,
      });
    }
  }

  const subRows = db
    .select({
      playerId: player.id,
      playerName: player.name,
      skillLabel: player.skillLabel,
    })
    .from(seasonSubMember)
    .innerJoin(player, eq(seasonSubMember.playerId, player.id))
    .where(
      and(
        eq(seasonSubMember.seasonId, seasonRow.id),
        eq(player.active, true),
        eq(player.isSubList, true),
      ),
    )
    .orderBy(asc(player.name))
    .all();

  const subListPlayers: Array<PublicSeasonPlayer> = subRows.map((s) => ({
    id: s.playerId,
    name: s.playerName,
    skillLabel: s.skillLabel,
  }));

  const publicLeagueDays = loadPublicSeasonLeagueDays(
    db,
    seasonRow.id,
    leagueRow.timezone,
    leagueRow.format,
    teamNameMap,
    leagueRow.discipline,
  );

  return {
    status: "valid",
    league: {
      id: leagueRow.id,
      name: leagueRow.name,
      discipline: leagueRow.discipline,
      format: leagueRow.format,
      genderCategory: leagueRow.genderCategory,
      timezone: leagueRow.timezone,
      defaultVenue: leagueRow.defaultVenue,
    },
    season: {
      id: seasonRow.id,
      name: seasonRow.name,
      startDate: seasonRow.startDate,
      endDate: seasonRow.endDate,
    },
    leagueDays: publicLeagueDays,
    teams,
    poolPlayers,
    subListPlayers,
    standings: computeSeasonStandings(db, seasonRow.id),
  };
}
