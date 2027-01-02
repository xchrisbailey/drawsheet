import { and, asc, eq, gte, inArray, isNull, ne } from "drizzle-orm";
import { getLocalDateInTimezone } from "#/features/availability/availability.schema.ts";
import { getPlayerPortalUpcomingLeagueDays } from "#/features/availability/availability.server.ts";
import { formatMatchSlotScheduleSummary } from "#/features/lineups/lineups.server.ts";
import type { Clock } from "#/server/clock.ts";
import type { Db } from "#/server/db.ts";
import {
  league,
  leagueDay,
  match,
  matchResult,
  matchSlot,
  player,
  playerLink,
  season,
  seasonPoolMember,
  seasonSubMember,
  subEnrollment,
  teamMember,
} from "#/server/schema.ts";

export type DashboardMembership = {
  leagueName: string;
  seasonName: string;
  seasonId: string;
};

export type DashboardMatch = {
  matchId: string;
  leagueName: string;
  seasonName: string;
  date: string;
  venue: string;
  details: string;
  isSub: boolean;
};

export type DashboardDay = {
  leagueDayId: string;
  playerId: string;
  leagueName: string;
  date: string;
  response: string | null;
};

export type PlayerDashboard = {
  memberships: Array<DashboardMembership>;
  matches: Array<DashboardMatch>;
  days: Array<DashboardDay>;
};

type LinkedPlayer = {
  playerId: string;
  leagueId: string;
  leagueName: string;
  timezone: string;
  format: "team" | "pool";
  discipline: "singles" | "doubles";
  isSubList: boolean;
};

function loadLinkedPlayers(db: Db, userId: string): Array<LinkedPlayer> {
  return db
    .select({
      playerId: player.id,
      leagueId: player.leagueId,
      leagueName: league.name,
      timezone: league.timezone,
      format: league.format,
      discipline: league.discipline,
      isSubList: player.isSubList,
    })
    .from(playerLink)
    .innerJoin(
      player,
      and(eq(playerLink.playerId, player.id), eq(playerLink.leagueId, player.leagueId)),
    )
    .innerJoin(league, eq(playerLink.leagueId, league.id))
    .where(and(eq(playerLink.userId, userId), eq(player.active, true)))
    .orderBy(asc(league.name), asc(player.name), asc(player.id))
    .all();
}

function loadMemberships(db: Db, link: LinkedPlayer, now: Date): Array<DashboardMembership> {
  const todayLocal = getLocalDateInTimezone(now, link.timezone);
  const rows: Array<DashboardMembership> = [];

  const rosterRows = db
    .select({ seasonId: season.id, seasonName: season.name, leagueName: league.name })
    .from(teamMember)
    .innerJoin(season, eq(season.id, teamMember.seasonId))
    .innerJoin(league, eq(league.id, season.leagueId))
    .where(
      and(
        eq(teamMember.playerId, link.playerId),
        eq(season.leagueId, link.leagueId),
        gte(season.endDate, todayLocal),
      ),
    )
    .all();
  rows.push(...rosterRows);

  const poolRows = db
    .select({ seasonId: season.id, seasonName: season.name, leagueName: league.name })
    .from(seasonPoolMember)
    .innerJoin(season, eq(season.id, seasonPoolMember.seasonId))
    .innerJoin(league, eq(league.id, season.leagueId))
    .where(
      and(
        eq(seasonPoolMember.playerId, link.playerId),
        eq(season.leagueId, link.leagueId),
        gte(season.endDate, todayLocal),
      ),
    )
    .all();
  rows.push(...poolRows);

  const subMemberRows = db
    .select({ seasonId: season.id, seasonName: season.name, leagueName: league.name })
    .from(seasonSubMember)
    .innerJoin(season, eq(season.id, seasonSubMember.seasonId))
    .innerJoin(league, eq(league.id, season.leagueId))
    .where(
      and(
        eq(seasonSubMember.playerId, link.playerId),
        eq(season.leagueId, link.leagueId),
        gte(season.endDate, todayLocal),
      ),
    )
    .all();
  rows.push(...subMemberRows);

  const subEnrollmentRows = db
    .select({ seasonId: season.id, seasonName: season.name, leagueName: league.name })
    .from(subEnrollment)
    .innerJoin(season, eq(season.id, subEnrollment.seasonId))
    .innerJoin(league, eq(league.id, season.leagueId))
    .where(
      and(
        eq(subEnrollment.playerId, link.playerId),
        eq(subEnrollment.status, "approved"),
        eq(season.leagueId, link.leagueId),
        gte(season.endDate, todayLocal),
      ),
    )
    .all();
  rows.push(...subEnrollmentRows);

  return rows;
}

type Appearance = {
  matchRow: typeof match.$inferSelect;
  dayRow: typeof leagueDay.$inferSelect;
  leagueRow: typeof league.$inferSelect;
  seasonName: string;
  slot: typeof matchSlot.$inferSelect;
  playerId: string;
};

function loadUpcomingAppearances(db: Db, link: LinkedPlayer, now: Date): Array<Appearance> {
  const todayLocal = getLocalDateInTimezone(now, link.timezone);
  return db
    .select({
      matchRow: match,
      dayRow: leagueDay,
      leagueRow: league,
      seasonName: season.name,
      slot: matchSlot,
      playerId: matchSlot.playerId,
    })
    .from(matchSlot)
    .innerJoin(match, eq(match.id, matchSlot.matchId))
    .innerJoin(leagueDay, eq(leagueDay.id, match.leagueDayId))
    .innerJoin(league, eq(league.id, match.leagueId))
    .innerJoin(season, and(eq(season.id, match.seasonId), eq(season.leagueId, league.id)))
    .leftJoin(matchResult, eq(matchResult.matchId, match.id))
    .where(
      and(
        eq(matchSlot.playerId, link.playerId),
        eq(matchSlot.leagueId, link.leagueId),
        eq(match.leagueId, link.leagueId),
        eq(leagueDay.lineupStatus, "published"),
        ne(leagueDay.status, "cancelled"),
        gte(leagueDay.date, todayLocal),
        isNull(matchResult.matchId),
      ),
    )
    .all()
    .flatMap((row) =>
      row.playerId
        ? [
            {
              matchRow: row.matchRow,
              dayRow: row.dayRow,
              leagueRow: row.leagueRow,
              seasonName: row.seasonName,
              slot: row.slot,
              playerId: row.playerId,
            },
          ]
        : [],
    );
}

function buildMatchDetails(
  appearance: Appearance,
  slotsByMatch: ReadonlyMap<
    string,
    Array<{
      id: string;
      side: "a" | "b";
      position: number;
      playerId: string | null;
      name: string | null;
    }>
  >,
): string {
  const { matchRow, dayRow, leagueRow, slot } = appearance;
  const linePrefix = leagueRow.discipline === "singles" ? "Singles" : "Doubles";
  const parts: Array<string> = [];
  if (matchRow.lineNumber !== null) {
    parts.push(`${linePrefix} ${matchRow.lineNumber}`);
  }
  parts.push(formatMatchSlotScheduleSummary(leagueRow, dayRow, matchRow));

  const partners: Array<string> = [];
  const opponents: Array<string> = [];
  for (const other of slotsByMatch.get(matchRow.id) ?? []) {
    if (other.id === slot.id || !other.playerId) {
      continue;
    }
    const name = other.name ?? "Player";
    if (other.side === slot.side) {
      partners.push(name);
    } else {
      opponents.push(name);
    }
  }
  if (partners.length > 0) {
    parts.push(`with ${partners.join(" & ")}`);
  }
  if (opponents.length > 0) {
    parts.push(`vs ${opponents.join(" & ")}`);
  }
  return parts.join(" · ");
}

function loadMatchSlots(
  db: Db,
  matchIds: Array<string>,
): Map<
  string,
  Array<{
    id: string;
    side: "a" | "b";
    position: number;
    playerId: string | null;
    name: string | null;
  }>
> {
  const slotsByMatch = new Map<
    string,
    Array<{
      id: string;
      side: "a" | "b";
      position: number;
      playerId: string | null;
      name: string | null;
    }>
  >();
  if (matchIds.length === 0) {
    return slotsByMatch;
  }
  const rows = db
    .select({
      id: matchSlot.id,
      matchId: matchSlot.matchId,
      side: matchSlot.side,
      position: matchSlot.position,
      playerId: matchSlot.playerId,
      name: player.name,
    })
    .from(matchSlot)
    .leftJoin(player, eq(matchSlot.playerId, player.id))
    .where(inArray(matchSlot.matchId, matchIds))
    .orderBy(asc(matchSlot.matchId), asc(matchSlot.side), asc(matchSlot.position))
    .all();
  for (const row of rows) {
    const list = slotsByMatch.get(row.matchId) ?? [];
    list.push({
      id: row.id,
      side: row.side,
      position: row.position,
      playerId: row.playerId,
      name: row.name,
    });
    slotsByMatch.set(row.matchId, list);
  }
  return slotsByMatch;
}

export async function getDashboard(db: Db, clock: Clock, userId: string): Promise<PlayerDashboard> {
  const linkedPlayers = loadLinkedPlayers(db, userId);
  if (linkedPlayers.length === 0) {
    return { memberships: [], matches: [], days: [] };
  }
  const now = clock.now();

  const membershipMap = new Map<string, DashboardMembership>();
  for (const link of linkedPlayers) {
    for (const row of loadMemberships(db, link, now)) {
      membershipMap.set(row.seasonId, row);
    }
  }
  const memberships = Array.from(membershipMap.values()).sort(
    (a, b) =>
      a.leagueName.localeCompare(b.leagueName) ||
      a.seasonName.localeCompare(b.seasonName) ||
      a.seasonId.localeCompare(b.seasonId),
  );

  const appearances: Array<Appearance> = [];
  const seenMatches = new Set<string>();
  for (const link of linkedPlayers) {
    for (const appearance of loadUpcomingAppearances(db, link, now)) {
      if (seenMatches.has(appearance.matchRow.id)) {
        continue;
      }
      seenMatches.add(appearance.matchRow.id);
      appearances.push(appearance);
    }
  }
  appearances.sort((a, b) => {
    if (a.dayRow.date !== b.dayRow.date) {
      return a.dayRow.date < b.dayRow.date ? -1 : 1;
    }
    const aTime = a.matchRow.startTime ?? "99:99";
    const bTime = b.matchRow.startTime ?? "99:99";
    if (aTime !== bTime) {
      return aTime < bTime ? -1 : 1;
    }
    if (a.leagueRow.name !== b.leagueRow.name) {
      return a.leagueRow.name < b.leagueRow.name ? -1 : 1;
    }
    if (a.matchRow.id !== b.matchRow.id) {
      return a.matchRow.id < b.matchRow.id ? -1 : 1;
    }
    return 0;
  });

  const slotsByMatch = loadMatchSlots(
    db,
    appearances.map((appearance) => appearance.matchRow.id),
  );
  const matches: Array<DashboardMatch> = appearances.map((appearance) => ({
    matchId: appearance.matchRow.id,
    leagueName: appearance.leagueRow.name,
    seasonName: appearance.seasonName,
    date: appearance.dayRow.date,
    venue: appearance.dayRow.venue,
    details: buildMatchDetails(appearance, slotsByMatch),
    isSub: appearance.slot.isSub,
  }));

  const daysMap = new Map<string, DashboardDay>();
  for (const link of linkedPlayers) {
    if (link.isSubList) {
      continue;
    }
    const upcoming = await getPlayerPortalUpcomingLeagueDays(db, clock, {
      playerId: link.playerId,
      leagueId: link.leagueId,
      format: link.format,
      discipline: link.discipline,
      timezone: link.timezone,
      isSubList: link.isSubList,
    });
    const portalDays = [
      ...(upcoming.nextLeagueDay ? [upcoming.nextLeagueDay] : []),
      ...upcoming.futureLeagueDays,
    ];
    for (const day of portalDays) {
      if (day.status === "cancelled") {
        continue;
      }
      const key = `${day.id}:${link.playerId}`;
      if (daysMap.has(key)) {
        continue;
      }
      daysMap.set(key, {
        leagueDayId: day.id,
        playerId: link.playerId,
        leagueName: link.leagueName,
        date: day.date,
        response: day.availability,
      });
    }
  }
  const days = Array.from(daysMap.values()).sort(
    (a, b) =>
      a.date.localeCompare(b.date) ||
      a.leagueName.localeCompare(b.leagueName) ||
      a.playerId.localeCompare(b.playerId) ||
      a.leagueDayId.localeCompare(b.leagueDayId),
  );

  return { memberships, matches, days };
}
