import { randomUUID } from "node:crypto";
import { and, asc, desc, eq, inArray, lt, ne } from "drizzle-orm";
import type {
  LeagueDayAvailabilityDetail,
  LeagueDayPlayerAvailability,
} from "#/features/availability/availability.server.ts";
import { getLeagueDayAvailability } from "#/features/availability/availability.server.ts";
import { requireLeagueAccess } from "#/features/leagues/leagues.server.ts";
import { isMixedDoubles } from "#/features/leagues/gender-category.ts";
import type { GenderCategory } from "#/features/leagues/gender-category.ts";
import type { TeamRef } from "#/features/seasons/seasons.server.ts";
import {
  formatCourtTimeShort,
  formatLeagueDayDate,
  getTimezoneShortName,
} from "#/features/seasons/seasons.schema.ts";
import type { Clock } from "#/server/clock.ts";
import type { Db } from "#/server/db.ts";
import { AppError } from "#/server/errors.ts";
import { getPreferredChannels } from "#/server/notification-helpers.ts";
import type { NotificationTransport, NotificationType } from "#/server/notifications.ts";
import { buildPlayerMagicUrl } from "#/server/tokens.ts";
import type {
  AvailabilityResponse,
  CourtSlot,
  LeagueDiscipline,
  LineupStatus,
  MatchSide,
  MatchSlotStatus,
  PlayerGender,
  PlayerNotificationChannel,
  league,
} from "#/server/schema.ts";
import {
  availability,
  leagueDay,
  leagueOrganizer,
  match,
  matchResult,
  matchSlot,
  notificationDelivery,
  player,
  playerLink,
  playerProfile,
  poolBye,
  season,
  seasonPoolMember,
  subEnrollment,
  subInvite,
  team,
  teamBye,
  teamMatch,
  teamMember,
  user,
} from "#/server/schema.ts";
import type {
  NotificationScope,
  SaveDraftLineupInput,
  UpdatePublishedLineupInput,
} from "./lineups.schema.ts";
import {
  generateAutoSuggestPoolLineup,
  generateAutoSuggestTeamLineup,
  makePlayerPairKey,
} from "./auto-suggest.ts";
import type { AutoSuggestCandidatePlayer } from "./auto-suggest.ts";
import type { GenderNeed } from "./mixed-warnings.ts";
import { neededGenderForSavedSide } from "./mixed-warnings.ts";
import type { MatchResultSummary } from "#/features/results/results.schema.ts";
import { loadMatchResultsForMatches } from "#/features/results/results.server.ts";

export type LineupSlotPlayer = {
  id: string;
  name: string;
  skillLabel: string | null;
  gender: PlayerGender;
};

export type SlotPendingSubInvite = {
  inviteId: string;
  candidatePlayerId: string;
  candidateName: string;
  candidateSkillLabel: string | null;
  isSubList: boolean;
  isGuest: boolean;
  createdAt: Date;
};

export type SubCandidateSource = "sub_list" | "idle_regular" | "guest";

export type SubCandidate = {
  playerId: string;
  name: string;
  skillLabel: string | null;
  source: SubCandidateSource;
  teamId: string | null;
  teamName: string | null;
  isOnBye: boolean;
  availability: AvailabilityResponse | null;
  preferredChannel: PlayerNotificationChannel;
  hasReachableContact: boolean;
  /** True when the Player is linked to an account and can receive in-app Match offers. */
  hasInAppAccess?: boolean;
  /** Organizer-only: drives Mixed Sub suggestions. */
  gender: PlayerGender;
};

export type LineupSlot = {
  slotId: string | null;
  side: MatchSide;
  position: number;
  status: MatchSlotStatus;
  isSub: boolean;
  player: LineupSlotPlayer | null;
  availability: AvailabilityResponse | null;
  droppedOutPlayer: { id: string; name: string } | null;
  droppedOutAt: Date | null;
  pendingInvite: SlotPendingSubInvite | null;
};

export type TeamLineupLine = {
  matchId: string | null;
  lineNumber: number;
  label: string;
  court: string | null;
  startTime: string | null;
  formattedTime: string | null;
  sideASlots: Array<LineupSlot>;
  sideBSlots: Array<LineupSlot>;
  result?: MatchResultSummary | null;
};

export type TeamMatchLineup = {
  id: string;
  teamA: TeamRef;
  teamB: TeamRef;
  sortOrder: number;
  lines: Array<TeamLineupLine>;
};

export type TeamByeLineup = {
  id: string;
  teamId: string;
  teamName: string;
  players: Array<{
    id: string;
    name: string;
    skillLabel: string | null;
    availability: AvailabilityResponse | null;
  }>;
};

export type PoolMatchLineup = {
  matchId: string | null;
  sortOrder: number;
  court: string;
  startTime: string;
  formattedTime: string;
  sideASlots: Array<LineupSlot>;
  sideBSlots: Array<LineupSlot>;
  result?: MatchResultSummary | null;
};

export type PoolByePlayer = {
  playerId: string;
  name: string;
  skillLabel: string | null;
  availability: AvailabilityResponse | null;
};

export type NeedsSubAlert = {
  slotId: string;
  matchId: string;
  matchLabel: string;
  side: MatchSide;
  position: number;
  droppedOutPlayerId: string | null;
  droppedOutPlayerName: string | null;
  droppedOutAt: Date | null;
  pendingInvite: SlotPendingSubInvite | null;
  /** Organizer-only: the gender an open spot needs to keep its side mixed. */
  neededGender: GenderNeed | null;
};

export type LeagueDayLineupDetail = {
  league: LeagueDayAvailabilityDetail["league"] & {
    genderCategory: GenderCategory;
    defaultVenue: string;
    defaultCourtSlots: Array<CourtSlot>;
    teamLinesPerMatch: number | null;
  };
  season: LeagueDayAvailabilityDetail["season"];
  leagueDay: LeagueDayAvailabilityDetail["leagueDay"] & {
    lineupStatus: LineupStatus;
    lineupPublishedAt: Date | null;
    lineupUpdatedAt: Date | null;
  };
  availability: {
    counts: LeagueDayAvailabilityDetail["counts"];
    groups: LeagueDayAvailabilityDetail["groups"];
    players: Array<LeagueDayPlayerAvailability>;
  };
  teamMatches: Array<TeamMatchLineup>;
  teamByes: Array<TeamByeLineup>;
  poolMatches: Array<PoolMatchLineup>;
  poolByes: Array<PoolByePlayer>;
  needsSubSlots: Array<NeedsSubAlert>;
  subCandidates: Array<SubCandidate>;
};

export function hasPlayerReachableContact(p: {
  preferredChannel: PlayerNotificationChannel;
  email: string | null;
  phone: string | null;
}): boolean {
  if (p.preferredChannel === "email") {
    return Boolean(p.email);
  }
  if (p.preferredChannel === "sms") {
    return Boolean(p.phone);
  }
  return Boolean(p.email || p.phone);
}

export function formatLineLabel(discipline: LeagueDiscipline, lineNumber: number): string {
  return `${discipline === "singles" ? "Singles" : "Doubles"} ${lineNumber}`;
}

export function getSlotsPerSide(discipline: LeagueDiscipline): number {
  return discipline === "singles" ? 1 : 2;
}

function buildEmptySlots(side: MatchSide, slotsPerSide: number): Array<LineupSlot> {
  const result: Array<LineupSlot> = [];
  for (let pos = 1; pos <= slotsPerSide; pos += 1) {
    result.push({
      slotId: null,
      side,
      position: pos,
      status: "empty",
      isSub: false,
      player: null,
      availability: null,
      droppedOutPlayer: null,
      droppedOutAt: null,
      pendingInvite: null,
    });
  }
  return result;
}

function mapSavedSlotsForSide(
  matchRowId: string,
  side: MatchSide,
  slotsPerSide: number,
  slotByKey: ReadonlyMap<string, typeof matchSlot.$inferSelect>,
  playerMap: ReadonlyMap<string, LineupSlotPlayer>,
  availabilityMap: ReadonlyMap<string, AvailabilityResponse>,
  pendingInviteBySlotId: ReadonlyMap<string, SlotPendingSubInvite>,
): Array<LineupSlot> {
  const result: Array<LineupSlot> = [];
  for (let pos = 1; pos <= slotsPerSide; pos += 1) {
    const existing = slotByKey.get(`${matchRowId}:${side}:${pos}`);
    if (!existing) {
      result.push({
        slotId: null,
        side,
        position: pos,
        status: "empty",
        isSub: false,
        player: null,
        availability: null,
        droppedOutPlayer: null,
        droppedOutAt: null,
        pendingInvite: null,
      });
      continue;
    }

    const assignedPlayer = existing.playerId ? (playerMap.get(existing.playerId) ?? null) : null;
    const droppedPlayer = existing.droppedOutPlayerId
      ? (playerMap.get(existing.droppedOutPlayerId) ?? null)
      : null;

    result.push({
      slotId: existing.id,
      side,
      position: pos,
      status: existing.status,
      isSub: existing.isSub,
      player: assignedPlayer,
      availability: assignedPlayer ? (availabilityMap.get(assignedPlayer.id) ?? null) : null,
      droppedOutPlayer: droppedPlayer ? { id: droppedPlayer.id, name: droppedPlayer.name } : null,
      droppedOutAt: existing.droppedOutAt,
      pendingInvite: pendingInviteBySlotId.get(existing.id) ?? null,
    });
  }
  return result;
}

export async function getLeagueDayLineup(
  db: Db,
  organizerId: string,
  leagueId: string,
  seasonId: string,
  leagueDayId: string,
): Promise<LeagueDayLineupDetail> {
  const leagueRow = await requireLeagueAccess(db, organizerId, leagueId);
  const avDetail = await getLeagueDayAvailability(db, organizerId, leagueId, seasonId, leagueDayId);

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

  const slotsPerSide = getSlotsPerSide(leagueRow.discipline);
  const tzAbbr = getTimezoneShortName(dayRow.date, leagueRow.timezone);

  const matchRows = db
    .select()
    .from(match)
    .where(eq(match.leagueDayId, dayRow.id))
    .orderBy(asc(match.sortOrder), asc(match.lineNumber), asc(match.createdAt))
    .all();

  const resultByMatchId = loadMatchResultsForMatches(
    db,
    matchRows.map((m) => m.id),
  );

  const slotRows = db
    .select()
    .from(matchSlot)
    .where(eq(matchSlot.leagueDayId, dayRow.id))
    .orderBy(asc(matchSlot.side), asc(matchSlot.position))
    .all();

  const slotByKey = new Map<string, typeof matchSlot.$inferSelect>();
  const referencedPlayerIds = new Set<string>();
  const scheduledPlayerIds = new Set<string>();
  for (const s of slotRows) {
    slotByKey.set(`${s.matchId}:${s.side}:${s.position}`, s);
    if (s.playerId) {
      referencedPlayerIds.add(s.playerId);
      scheduledPlayerIds.add(s.playerId);
    }
    if (s.droppedOutPlayerId) {
      referencedPlayerIds.add(s.droppedOutPlayerId);
    }
  }

  const pendingInviteRows = db
    .select()
    .from(subInvite)
    .where(and(eq(subInvite.leagueDayId, dayRow.id), eq(subInvite.status, "pending")))
    .all();
  for (const inv of pendingInviteRows) {
    referencedPlayerIds.add(inv.candidatePlayerId);
  }

  const poolByeRows = db
    .select()
    .from(poolBye)
    .where(eq(poolBye.leagueDayId, dayRow.id))
    .orderBy(asc(poolBye.createdAt))
    .all();
  for (const b of poolByeRows) {
    referencedPlayerIds.add(b.playerId);
  }

  const availabilityMap = new Map<string, AvailabilityResponse>(
    avDetail.players
      .filter(
        (p): p is LeagueDayPlayerAvailability & { response: AvailabilityResponse } =>
          p.response !== null,
      )
      .map((p) => [p.playerId, p.response]),
  );

  const playerMap = new Map<string, LineupSlotPlayer>();
  const playerMetaMap = new Map<string, { isSubList: boolean; isGuest: boolean }>();
  for (const p of avDetail.players) {
    playerMap.set(p.playerId, {
      id: p.playerId,
      name: p.name,
      skillLabel: p.skillLabel,
      gender: p.gender,
    });
    playerMetaMap.set(p.playerId, { isSubList: false, isGuest: false });
  }

  const missingIds = Array.from(referencedPlayerIds).filter((id) => !playerMap.has(id));
  if (missingIds.length > 0) {
    const extraPlayers = db
      .select({
        id: player.id,
        name: player.name,
        skillLabel: player.skillLabel,
        gender: player.gender,
        isSubList: player.isSubList,
        isGuest: player.isGuest,
      })
      .from(player)
      .where(inArray(player.id, missingIds))
      .all();
    for (const p of extraPlayers) {
      playerMap.set(p.id, { id: p.id, name: p.name, skillLabel: p.skillLabel, gender: p.gender });
      playerMetaMap.set(p.id, { isSubList: p.isSubList, isGuest: p.isGuest });
    }
  }

  const pendingInviteBySlotId = new Map<string, SlotPendingSubInvite>();
  for (const inv of pendingInviteRows) {
    const candidate = playerMap.get(inv.candidatePlayerId);
    const meta = playerMetaMap.get(inv.candidatePlayerId);
    pendingInviteBySlotId.set(inv.matchSlotId, {
      inviteId: inv.id,
      candidatePlayerId: inv.candidatePlayerId,
      candidateName: candidate?.name ?? "Sub",
      candidateSkillLabel: candidate?.skillLabel ?? null,
      isSubList: meta?.isSubList ?? false,
      isGuest: meta?.isGuest ?? false,
      createdAt: inv.createdAt,
    });
  }

  const needsSubSlots: Array<NeedsSubAlert> = [];
  const teamMatchesResult: Array<TeamMatchLineup> = [];
  const teamByesResult: Array<TeamByeLineup> = [];
  const poolMatchesResult: Array<PoolMatchLineup> = [];
  const poolByesResult: Array<PoolByePlayer> = [];

  if (leagueRow.format === "team") {
    const tmRows = db
      .select()
      .from(teamMatch)
      .where(eq(teamMatch.leagueDayId, dayRow.id))
      .orderBy(asc(teamMatch.sortOrder), asc(teamMatch.createdAt))
      .all();

    const tbRows = db
      .select()
      .from(teamBye)
      .where(eq(teamBye.leagueDayId, dayRow.id))
      .orderBy(asc(teamBye.createdAt))
      .all();

    const teamRows = db
      .select({ id: team.id, name: team.name })
      .from(team)
      .where(eq(team.seasonId, seasonId))
      .all();
    const teamNameMap = new Map(teamRows.map((t) => [t.id, t.name]));

    const linesPerMatch = leagueRow.teamLinesPerMatch ?? 1;
    const matchByTeamLine = new Map<string, typeof match.$inferSelect>();
    for (const m of matchRows) {
      if (m.teamMatchId && m.lineNumber !== null) {
        matchByTeamLine.set(`${m.teamMatchId}:${m.lineNumber}`, m);
      }
    }

    for (const tm of tmRows) {
      const teamAName = teamNameMap.get(tm.teamAId) ?? "Team A";
      const teamBName = teamNameMap.get(tm.teamBId) ?? "Team B";
      const lines: Array<TeamLineupLine> = [];

      for (let lineNum = 1; lineNum <= linesPerMatch; lineNum += 1) {
        const existingMatch = matchByTeamLine.get(`${tm.id}:${lineNum}`);
        const label = formatLineLabel(leagueRow.discipline, lineNum);
        const sideASlots = existingMatch
          ? mapSavedSlotsForSide(
              existingMatch.id,
              "a",
              slotsPerSide,
              slotByKey,
              playerMap,
              availabilityMap,
              pendingInviteBySlotId,
            )
          : buildEmptySlots("a", slotsPerSide);
        const sideBSlots = existingMatch
          ? mapSavedSlotsForSide(
              existingMatch.id,
              "b",
              slotsPerSide,
              slotByKey,
              playerMap,
              availabilityMap,
              pendingInviteBySlotId,
            )
          : buildEmptySlots("b", slotsPerSide);

        for (const slot of [...sideASlots, ...sideBSlots]) {
          if (slot.status === "needs_sub" && slot.slotId && existingMatch) {
            const sideSlots = slot.side === "a" ? sideASlots : sideBSlots;
            needsSubSlots.push({
              slotId: slot.slotId,
              matchId: existingMatch.id,
              matchLabel: `${teamAName} vs ${teamBName} · ${label}`,
              side: slot.side,
              position: slot.position,
              droppedOutPlayerId: slot.droppedOutPlayer?.id ?? null,
              droppedOutPlayerName: slot.droppedOutPlayer?.name ?? null,
              droppedOutAt: slot.droppedOutAt,
              pendingInvite: slot.pendingInvite,
              neededGender: isMixedDoubles(leagueRow)
                ? neededGenderForSavedSide(sideSlots, slot.position)
                : null,
            });
          }
        }

        const formattedTime = existingMatch?.startTime
          ? `${formatCourtTimeShort(dayRow.date, existingMatch.startTime, leagueRow.timezone)} ${tzAbbr}`
          : null;

        lines.push({
          matchId: existingMatch?.id ?? null,
          lineNumber: lineNum,
          label,
          court: existingMatch?.court ?? null,
          startTime: existingMatch?.startTime ?? null,
          formattedTime,
          sideASlots,
          sideBSlots,
          result: existingMatch ? (resultByMatchId.get(existingMatch.id) ?? null) : null,
        });
      }

      teamMatchesResult.push({
        id: tm.id,
        teamA: { id: tm.teamAId, name: teamAName },
        teamB: { id: tm.teamBId, name: teamBName },
        sortOrder: tm.sortOrder,
        lines,
      });
    }

    const byeTeamIds = tbRows.map((b) => b.teamId);
    const byePlayersByTeam = new Map<string, TeamByeLineup["players"]>();
    if (byeTeamIds.length > 0) {
      const members = db
        .select({
          teamId: teamMember.teamId,
          playerId: player.id,
          name: player.name,
          skillLabel: player.skillLabel,
        })
        .from(teamMember)
        .innerJoin(player, eq(teamMember.playerId, player.id))
        .where(
          and(
            eq(teamMember.seasonId, seasonId),
            inArray(teamMember.teamId, byeTeamIds),
            eq(player.active, true),
            eq(player.isSubList, false),
          ),
        )
        .orderBy(asc(player.name))
        .all();

      for (const m of members) {
        const list = byePlayersByTeam.get(m.teamId) ?? [];
        list.push({
          id: m.playerId,
          name: m.name,
          skillLabel: m.skillLabel,
          availability: availabilityMap.get(m.playerId) ?? null,
        });
        byePlayersByTeam.set(m.teamId, list);
      }
    }

    for (const tb of tbRows) {
      teamByesResult.push({
        id: tb.id,
        teamId: tb.teamId,
        teamName: teamNameMap.get(tb.teamId) ?? "Team",
        players: byePlayersByTeam.get(tb.teamId) ?? [],
      });
    }
  } else {
    const poolMatchesRows = matchRows.filter((m) => m.teamMatchId === null);
    if (poolMatchesRows.length > 0) {
      for (const m of poolMatchesRows) {
        const court = m.court ?? "Court";
        const startTime = m.startTime ?? dayRow.courtSlots[0]?.startTime ?? "18:00";
        const formattedTime = `${formatCourtTimeShort(dayRow.date, startTime, leagueRow.timezone)} ${tzAbbr}`;
        const sideASlots = mapSavedSlotsForSide(
          m.id,
          "a",
          slotsPerSide,
          slotByKey,
          playerMap,
          availabilityMap,
          pendingInviteBySlotId,
        );
        const sideBSlots = mapSavedSlotsForSide(
          m.id,
          "b",
          slotsPerSide,
          slotByKey,
          playerMap,
          availabilityMap,
          pendingInviteBySlotId,
        );

        for (const slot of [...sideASlots, ...sideBSlots]) {
          if (slot.status === "needs_sub" && slot.slotId) {
            const sideSlots = slot.side === "a" ? sideASlots : sideBSlots;
            needsSubSlots.push({
              slotId: slot.slotId,
              matchId: m.id,
              matchLabel: `${court} (${formattedTime})`,
              side: slot.side,
              position: slot.position,
              droppedOutPlayerId: slot.droppedOutPlayer?.id ?? null,
              droppedOutPlayerName: slot.droppedOutPlayer?.name ?? null,
              droppedOutAt: slot.droppedOutAt,
              pendingInvite: slot.pendingInvite,
              neededGender: isMixedDoubles(leagueRow)
                ? neededGenderForSavedSide(sideSlots, slot.position)
                : null,
            });
          }
        }

        poolMatchesResult.push({
          matchId: m.id,
          sortOrder: m.sortOrder,
          court,
          startTime,
          formattedTime,
          sideASlots,
          sideBSlots,
          result: resultByMatchId.get(m.id) ?? null,
        });
      }
    } else {
      dayRow.courtSlots.forEach((slot, index) => {
        poolMatchesResult.push({
          matchId: null,
          sortOrder: index,
          court: slot.court,
          startTime: slot.startTime,
          formattedTime: `${formatCourtTimeShort(dayRow.date, slot.startTime, leagueRow.timezone)} ${tzAbbr}`,
          sideASlots: buildEmptySlots("a", slotsPerSide),
          sideBSlots: buildEmptySlots("b", slotsPerSide),
        });
      });
    }

    for (const pb of poolByeRows) {
      const p = playerMap.get(pb.playerId);
      if (!p) {
        continue;
      }
      poolByesResult.push({
        playerId: pb.playerId,
        name: p.name,
        skillLabel: p.skillLabel,
        availability: availabilityMap.get(pb.playerId) ?? null,
      });
    }
    poolByesResult.sort((a, b) => a.name.localeCompare(b.name));
  }

  const byeTeamIdSet = new Set(teamByesResult.map((b) => b.teamId));
  const poolByeIdSet = new Set(poolByeRows.map((b) => b.playerId));
  const subCandidates: Array<SubCandidate> = [];
  const subCandidateIds = new Set<string>();

  const linkRows = db
    .select({ playerId: playerLink.playerId, userId: playerLink.userId })
    .from(playerLink)
    .where(eq(playerLink.leagueId, leagueRow.id))
    .all();
  const linkedUserByPlayer = new Map(linkRows.map((r) => [r.playerId, r.userId]));
  const disabledAlertUserIds = new Set(
    (linkRows.length > 0
      ? db
          .select({ userId: playerProfile.userId })
          .from(playerProfile)
          .where(
            and(
              inArray(playerProfile.userId, Array.from(new Set(linkRows.map((r) => r.userId)))),
              eq(playerProfile.notify, false),
            ),
          )
          .all()
      : []
    ).map((row) => row.userId),
  );
  const hasInAppAccessFor = (playerId: string): boolean => {
    const linkedUserId = linkedUserByPlayer.get(playerId);
    return Boolean(linkedUserId && !disabledAlertUserIds.has(linkedUserId));
  };
  const enrollmentRows = db
    .select()
    .from(subEnrollment)
    .where(eq(subEnrollment.seasonId, seasonId))
    .all();
  const enrollmentByPlayer = new Map(enrollmentRows.map((e) => [e.playerId, e]));

  const hasApprovedEnrollment = (playerId: string): boolean => {
    const enrollment = enrollmentByPlayer.get(playerId);
    if (!enrollment) {
      return false;
    }
    return (
      enrollment.status === "approved" && linkedUserByPlayer.get(playerId) === enrollment.userId
    );
  };
  const enrollmentAllowsSubCandidate = (playerId: string): boolean => {
    const enrollment = enrollmentByPlayer.get(playerId);
    if (!enrollment) {
      return true;
    }
    return hasApprovedEnrollment(playerId);
  };

  const subPlayersRows = db
    .select()
    .from(player)
    .where(
      and(eq(player.leagueId, leagueRow.id), eq(player.active, true), eq(player.isSubList, true)),
    )
    .orderBy(asc(player.name), asc(player.createdAt))
    .all();

  for (const sp of subPlayersRows) {
    if (scheduledPlayerIds.has(sp.id) || !enrollmentAllowsSubCandidate(sp.id)) {
      continue;
    }
    subCandidateIds.add(sp.id);
    subCandidates.push({
      playerId: sp.id,
      name: sp.name,
      skillLabel: sp.skillLabel,
      source: sp.isGuest ? "guest" : "sub_list",
      teamId: null,
      teamName: null,
      isOnBye: false,
      availability: null,
      preferredChannel: sp.preferredChannel,
      hasReachableContact: hasPlayerReachableContact(sp),
      hasInAppAccess: hasInAppAccessFor(sp.id),
      gender: sp.gender,
    });
  }

  const approvedVolunteerIds = Array.from(enrollmentByPlayer.values())
    .filter((e) => e.status === "approved" && linkedUserByPlayer.get(e.playerId) === e.userId)
    .map((e) => e.playerId);
  const approvedVolunteerRows =
    approvedVolunteerIds.length > 0
      ? db
          .select()
          .from(player)
          .where(
            and(
              eq(player.leagueId, leagueRow.id),
              eq(player.active, true),
              inArray(player.id, approvedVolunteerIds),
            ),
          )
          .orderBy(asc(player.name), asc(player.createdAt))
          .all()
      : [];

  for (const vp of approvedVolunteerRows) {
    if (
      scheduledPlayerIds.has(vp.id) ||
      subCandidateIds.has(vp.id) ||
      availabilityMap.get(vp.id) === "no"
    ) {
      continue;
    }
    const avPlayer = avDetail.players.find((p) => p.playerId === vp.id);
    const isOnBye =
      leagueRow.format === "team"
        ? Boolean(avPlayer?.teamId && byeTeamIdSet.has(avPlayer.teamId))
        : poolByeIdSet.has(vp.id);
    subCandidateIds.add(vp.id);
    subCandidates.push({
      playerId: vp.id,
      name: vp.name,
      skillLabel: vp.skillLabel,
      source: "sub_list",
      teamId: avPlayer?.teamId ?? null,
      teamName: avPlayer?.teamName ?? null,
      isOnBye,
      availability: availabilityMap.get(vp.id) ?? null,
      preferredChannel: vp.preferredChannel,
      hasReachableContact: hasPlayerReachableContact(vp),
      hasInAppAccess: hasInAppAccessFor(vp.id),
      gender: vp.gender,
    });
  }

  for (const rp of avDetail.players) {
    if (
      scheduledPlayerIds.has(rp.playerId) ||
      !enrollmentAllowsSubCandidate(rp.playerId) ||
      subCandidateIds.has(rp.playerId) ||
      rp.response === "no"
    ) {
      continue;
    }
    const isOnBye =
      leagueRow.format === "team"
        ? Boolean(rp.teamId && byeTeamIdSet.has(rp.teamId))
        : poolByeIdSet.has(rp.playerId);
    subCandidateIds.add(rp.playerId);
    subCandidates.push({
      playerId: rp.playerId,
      name: rp.name,
      skillLabel: rp.skillLabel,
      source: "idle_regular",
      teamId: rp.teamId,
      teamName: rp.teamName,
      isOnBye,
      availability: rp.response,
      preferredChannel: rp.preferredChannel,
      hasReachableContact: hasPlayerReachableContact(rp),
      hasInAppAccess: hasInAppAccessFor(rp.playerId),
      gender: rp.gender,
    });
  }

  return {
    league: {
      ...avDetail.league,
      genderCategory: leagueRow.genderCategory,
      defaultVenue: leagueRow.defaultVenue,
      defaultCourtSlots: leagueRow.defaultCourtSlots,
      teamLinesPerMatch: leagueRow.teamLinesPerMatch,
    },
    season: avDetail.season,
    leagueDay: {
      ...avDetail.leagueDay,
      lineupStatus: dayRow.lineupStatus,
      lineupPublishedAt: dayRow.lineupPublishedAt,
      lineupUpdatedAt: dayRow.lineupUpdatedAt,
    },
    availability: {
      counts: avDetail.counts,
      groups: avDetail.groups,
      players: avDetail.players,
    },
    teamMatches: teamMatchesResult,
    teamByes: teamByesResult,
    poolMatches: poolMatchesResult,
    poolByes: poolByesResult,
    needsSubSlots,
    subCandidates,
  };
}

type DbTx = Parameters<Parameters<Db["transaction"]>[0]>[0];

function normalizeSidePlayerIds(
  ids: ReadonlyArray<string | null>,
  slotsPerSide: number,
): Array<string | null> {
  const result: Array<string | null> = [];
  for (let i = 0; i < slotsPerSide; i += 1) {
    result.push(ids[i] ?? null);
  }
  return result;
}

function upsertMatchSlotsTx(
  tx: DbTx,
  params: {
    matchId: string;
    leagueId: string;
    seasonId: string;
    leagueDayId: string;
    side: MatchSide;
    playerIds: Array<string | null>;
    existingSlots: ReadonlyMap<string, typeof matchSlot.$inferSelect>;
    now: Date;
  },
) {
  const { matchId, leagueId, seasonId, leagueDayId, side, playerIds, existingSlots, now } = params;
  for (let i = 0; i < playerIds.length; i += 1) {
    const pos = i + 1;
    const pid = playerIds[i] ?? null;
    const existing = existingSlots.get(`${matchId}:${side}:${pos}`);
    if (existing) {
      if (pid === null && existing.status === "needs_sub") {
        continue;
      }
      if (existing.playerId === pid && existing.status === (pid ? "assigned" : "empty")) {
        continue;
      }
      if (pid !== null) {
        tx.update(subInvite)
          .set({
            status: "cancelled",
            cancelReason: "slot_filled",
            cancelledAt: now,
            updatedAt: now,
          })
          .where(and(eq(subInvite.matchSlotId, existing.id), eq(subInvite.status, "pending")))
          .run();
      }
      tx.update(matchSlot)
        .set({
          playerId: pid,
          status: pid ? "assigned" : "empty",
          isSub: false,
          droppedOutPlayerId: null,
          droppedOutAt: null,
          updatedAt: now,
        })
        .where(eq(matchSlot.id, existing.id))
        .run();
    } else {
      tx.insert(matchSlot)
        .values({
          id: randomUUID(),
          matchId,
          leagueId,
          seasonId,
          leagueDayId,
          side,
          position: pos,
          playerId: pid,
          status: pid ? "assigned" : "empty",
          isSub: false,
          droppedOutPlayerId: null,
          droppedOutAt: null,
          createdAt: now,
          updatedAt: now,
        })
        .run();
    }
  }
}

export function applyLineupSaveTx(
  tx: DbTx,
  params: {
    leagueRow: typeof league.$inferSelect;
    seasonRow: typeof season.$inferSelect;
    dayRow: typeof leagueDay.$inferSelect;
    input: SaveDraftLineupInput;
    now: Date;
  },
) {
  const { leagueRow, seasonRow, dayRow, input, now } = params;
  const slotsPerSide = getSlotsPerSide(leagueRow.discipline);

  const existingMatches = tx
    .select()
    .from(match)
    .where(eq(match.leagueDayId, dayRow.id))
    .orderBy(asc(match.sortOrder), asc(match.createdAt))
    .all();

  const existingSlotsRows = tx
    .select()
    .from(matchSlot)
    .where(eq(matchSlot.leagueDayId, dayRow.id))
    .all();
  const existingSlotsByKey = new Map(
    existingSlotsRows.map((s) => [`${s.matchId}:${s.side}:${s.position}`, s]),
  );

  const assignedPlayers = new Set<string>();

  if (leagueRow.format === "team") {
    const teamLines = input.teamLines ?? [];
    const dayTeamMatches = tx
      .select()
      .from(teamMatch)
      .where(eq(teamMatch.leagueDayId, dayRow.id))
      .all();
    const teamMatchMap = new Map(dayTeamMatches.map((tm) => [tm.id, tm]));

    const maxLines = leagueRow.teamLinesPerMatch ?? 1;
    const memberRows = tx
      .select({
        playerId: teamMember.playerId,
        teamId: teamMember.teamId,
        playerName: player.name,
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
      .all();
    const playerTeamMap = new Map(
      memberRows.map((m) => [m.playerId, { teamId: m.teamId, name: m.playerName }]),
    );

    const seenTeamLine = new Set<string>();
    const matchByTeamLine = new Map<string, typeof match.$inferSelect>();
    for (const m of existingMatches) {
      if (m.teamMatchId && m.lineNumber !== null) {
        matchByTeamLine.set(`${m.teamMatchId}:${m.lineNumber}`, m);
      }
    }

    for (const line of teamLines) {
      const tm = teamMatchMap.get(line.teamMatchId);
      if (!tm) {
        throw new AppError("NOT_FOUND", "Team Match not found on this League Day.");
      }
      if (line.lineNumber < 1 || line.lineNumber > maxLines) {
        throw new AppError(
          "VALIDATION",
          `Line ${line.lineNumber} exceeds the League's ${maxLines} Lines per Team Match.`,
        );
      }
      const lineKey = `${line.teamMatchId}:${line.lineNumber}`;
      if (seenTeamLine.has(lineKey)) {
        throw new AppError("VALIDATION", `Duplicate entry for Line ${line.lineNumber}.`);
      }
      seenTeamLine.add(lineKey);

      const hasCourt = Boolean(line.court);
      const hasTime = Boolean(line.startTime);
      if (hasCourt !== hasTime) {
        throw new AppError(
          "VALIDATION",
          "Select both a court and start time when assigning a court slot to a Line.",
        );
      }

      const existingMatch = matchByTeamLine.get(lineKey);
      const sideA = normalizeSidePlayerIds(line.sideAPlayerIds, slotsPerSide);
      const sideB = normalizeSidePlayerIds(line.sideBPlayerIds, slotsPerSide);

      for (let i = 0; i < sideA.length; i += 1) {
        const pid = sideA[i];
        if (!pid) {
          continue;
        }
        const existingSlot = existingMatch
          ? existingSlotsByKey.get(`${existingMatch.id}:a:${i + 1}`)
          : undefined;
        const isExistingSubInSlot = Boolean(existingSlot?.isSub && existingSlot.playerId === pid);
        const member = playerTeamMap.get(pid);
        if (!isExistingSubInSlot && (!member || member.teamId !== tm.teamAId)) {
          throw new AppError(
            "VALIDATION",
            "Players on Side A must belong to the first Team in this Team Match.",
          );
        }
        if (assignedPlayers.has(pid)) {
          throw new AppError(
            "VALIDATION",
            `${member?.name ?? "This Player"} cannot be assigned to multiple Match slots on the same League Day.`,
          );
        }
        assignedPlayers.add(pid);
      }

      for (let i = 0; i < sideB.length; i += 1) {
        const pid = sideB[i];
        if (!pid) {
          continue;
        }
        const existingSlot = existingMatch
          ? existingSlotsByKey.get(`${existingMatch.id}:b:${i + 1}`)
          : undefined;
        const isExistingSubInSlot = Boolean(existingSlot?.isSub && existingSlot.playerId === pid);
        const member = playerTeamMap.get(pid);
        if (!isExistingSubInSlot && (!member || member.teamId !== tm.teamBId)) {
          throw new AppError(
            "VALIDATION",
            "Players on Side B must belong to the second Team in this Team Match.",
          );
        }
        if (assignedPlayers.has(pid)) {
          throw new AppError(
            "VALIDATION",
            `${member?.name ?? "This Player"} cannot be assigned to multiple Match slots on the same League Day.`,
          );
        }
        assignedPlayers.add(pid);
      }

      let matchId: string;
      const courtVal = line.court ?? null;
      const timeVal = line.startTime ?? null;

      if (existingMatch) {
        matchId = existingMatch.id;
        if (existingMatch.court !== courtVal || existingMatch.startTime !== timeVal) {
          tx.update(match)
            .set({ court: courtVal, startTime: timeVal, updatedAt: now })
            .where(eq(match.id, matchId))
            .run();
        }
      } else {
        matchId = randomUUID();
        tx.insert(match)
          .values({
            id: matchId,
            leagueId: leagueRow.id,
            seasonId: seasonRow.id,
            leagueDayId: dayRow.id,
            teamMatchId: tm.id,
            lineNumber: line.lineNumber,
            court: courtVal,
            startTime: timeVal,
            sortOrder: tm.sortOrder * 100 + line.lineNumber,
            createdAt: now,
            updatedAt: now,
          })
          .run();
      }

      upsertMatchSlotsTx(tx, {
        matchId,
        leagueId: leagueRow.id,
        seasonId: seasonRow.id,
        leagueDayId: dayRow.id,
        side: "a",
        playerIds: sideA,
        existingSlots: existingSlotsByKey,
        now,
      });
      upsertMatchSlotsTx(tx, {
        matchId,
        leagueId: leagueRow.id,
        seasonId: seasonRow.id,
        leagueDayId: dayRow.id,
        side: "b",
        playerIds: sideB,
        existingSlots: existingSlotsByKey,
        now,
      });
    }
  } else {
    const poolMatchesInput = input.poolMatches ?? [];
    const poolByeIds = Array.from(new Set(input.poolByePlayerIds ?? []));

    const poolMembers = tx
      .select({
        playerId: seasonPoolMember.playerId,
        name: player.name,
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
      .all();
    const poolMemberMap = new Map(poolMembers.map((p) => [p.playerId, p.name]));

    const existingPoolMatches = existingMatches.filter((m) => m.teamMatchId === null);
    const existingById = new Map(existingPoolMatches.map((m) => [m.id, m]));
    const claimedExistingIds = new Set<string>();

    const resolvedMatches: Array<{
      matchId: string;
      court: string;
      startTime: string;
      sortOrder: number;
      sideA: Array<string | null>;
      sideB: Array<string | null>;
    }> = [];

    for (let index = 0; index < poolMatchesInput.length; index += 1) {
      const mInput = poolMatchesInput[index];
      if (!mInput) {
        continue;
      }
      let matchedExisting: typeof match.$inferSelect | undefined;
      if (mInput.matchId && existingById.has(mInput.matchId)) {
        matchedExisting = existingById.get(mInput.matchId);
      } else {
        matchedExisting = existingPoolMatches.find(
          (m) => m.sortOrder === index && !claimedExistingIds.has(m.id),
        );
      }

      if (matchedExisting) {
        claimedExistingIds.add(matchedExisting.id);
      }

      const sideA = normalizeSidePlayerIds(mInput.sideAPlayerIds, slotsPerSide);
      const sideB = normalizeSidePlayerIds(mInput.sideBPlayerIds, slotsPerSide);

      for (const [sideKey, sideArr] of [["a", sideA] as const, ["b", sideB] as const]) {
        for (let i = 0; i < sideArr.length; i += 1) {
          const pid = sideArr[i];
          if (!pid) {
            continue;
          }
          const existingSlot = matchedExisting
            ? existingSlotsByKey.get(`${matchedExisting.id}:${sideKey}:${i + 1}`)
            : undefined;
          const isExistingSubInSlot = Boolean(existingSlot?.isSub && existingSlot.playerId === pid);
          const memberName = poolMemberMap.get(pid);
          if (!isExistingSubInSlot && !memberName) {
            throw new AppError(
              "VALIDATION",
              "All assigned Players must be active members of this Season's Player Pool.",
            );
          }
          if (assignedPlayers.has(pid)) {
            throw new AppError(
              "VALIDATION",
              `${memberName ?? "This Player"} cannot be assigned to multiple Match slots on the same League Day.`,
            );
          }
          assignedPlayers.add(pid);
        }
      }

      resolvedMatches.push({
        matchId: matchedExisting?.id ?? randomUUID(),
        court: mInput.court,
        startTime: mInput.startTime,
        sortOrder: index,
        sideA,
        sideB,
      });
    }

    for (const byePid of poolByeIds) {
      const memberName = poolMemberMap.get(byePid);
      if (!memberName) {
        throw new AppError(
          "VALIDATION",
          "All Bye Players must be active members of this Season's Player Pool.",
        );
      }
      if (assignedPlayers.has(byePid)) {
        throw new AppError(
          "VALIDATION",
          `${memberName} cannot be both scheduled in a Match and marked as Bye on the same League Day.`,
        );
      }
    }

    for (const existing of existingPoolMatches) {
      if (!claimedExistingIds.has(existing.id)) {
        tx.delete(match).where(eq(match.id, existing.id)).run();
      }
    }

    for (const rm of resolvedMatches) {
      if (existingById.has(rm.matchId)) {
        tx.update(match)
          .set({
            court: rm.court,
            startTime: rm.startTime,
            sortOrder: rm.sortOrder,
            updatedAt: now,
          })
          .where(eq(match.id, rm.matchId))
          .run();
      } else {
        tx.insert(match)
          .values({
            id: rm.matchId,
            leagueId: leagueRow.id,
            seasonId: seasonRow.id,
            leagueDayId: dayRow.id,
            teamMatchId: null,
            lineNumber: null,
            court: rm.court,
            startTime: rm.startTime,
            sortOrder: rm.sortOrder,
            createdAt: now,
            updatedAt: now,
          })
          .run();
      }

      upsertMatchSlotsTx(tx, {
        matchId: rm.matchId,
        leagueId: leagueRow.id,
        seasonId: seasonRow.id,
        leagueDayId: dayRow.id,
        side: "a",
        playerIds: rm.sideA,
        existingSlots: existingSlotsByKey,
        now,
      });
      upsertMatchSlotsTx(tx, {
        matchId: rm.matchId,
        leagueId: leagueRow.id,
        seasonId: seasonRow.id,
        leagueDayId: dayRow.id,
        side: "b",
        playerIds: rm.sideB,
        existingSlots: existingSlotsByKey,
        now,
      });
    }

    tx.delete(poolBye).where(eq(poolBye.leagueDayId, dayRow.id)).run();
    for (const byePid of poolByeIds) {
      tx.insert(poolBye)
        .values({
          id: randomUUID(),
          leagueId: leagueRow.id,
          seasonId: seasonRow.id,
          leagueDayId: dayRow.id,
          playerId: byePid,
          createdAt: now,
        })
        .run();
    }
  }

  tx.update(leagueDay)
    .set({ lineupUpdatedAt: now, updatedAt: now })
    .where(eq(leagueDay.id, dayRow.id))
    .run();
}

export async function saveDraftLineup(
  db: Db,
  clock: Clock,
  organizerId: string,
  leagueId: string,
  seasonId: string,
  leagueDayId: string,
  input: Omit<SaveDraftLineupInput, "leagueId" | "seasonId" | "leagueDayId">,
): Promise<LeagueDayLineupDetail> {
  const leagueRow = await requireLeagueAccess(db, organizerId, leagueId);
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
  if (dayRow.status === "cancelled") {
    throw new AppError("CONFLICT", "Cannot edit a Lineup for a cancelled League Day.");
  }
  if (dayRow.lineupStatus === "published") {
    throw new AppError(
      "CONFLICT",
      "This Lineup is already published. Save changes using the published Lineup update action.",
    );
  }

  const now = clock.now();
  db.transaction((tx) => {
    applyLineupSaveTx(tx, {
      leagueRow,
      seasonRow,
      dayRow,
      input: {
        leagueId,
        seasonId,
        leagueDayId,
        teamLines: input.teamLines,
        poolMatches: input.poolMatches,
        poolByePlayerIds: input.poolByePlayerIds,
      },
      now,
    });
  });

  return getLeagueDayLineup(db, organizerId, leagueId, seasonId, leagueDayId);
}

export async function autoSuggestDraftLineup(
  db: Db,
  clock: Clock,
  organizerId: string,
  leagueId: string,
  seasonId: string,
  leagueDayId: string,
  options?: { poolCourtSlots?: ReadonlyArray<CourtSlot> },
): Promise<LeagueDayLineupDetail> {
  const leagueRow = await requireLeagueAccess(db, organizerId, leagueId);
  const { seasonRow, dayRow } = requireLeagueSeasonDay(db, leagueId, seasonId, leagueDayId);

  if (dayRow.status === "cancelled") {
    throw new AppError("CONFLICT", "Cannot auto-suggest a Lineup for a cancelled League Day.");
  }
  if (dayRow.lineupStatus === "published") {
    throw new AppError(
      "CONFLICT",
      "This Lineup is already published. Auto-suggest is only available for draft Lineups.",
    );
  }

  const avDetail = await getLeagueDayAvailability(db, organizerId, leagueId, seasonId, leagueDayId);

  const priorPublishedDays = db
    .select({ id: leagueDay.id, date: leagueDay.date })
    .from(leagueDay)
    .where(
      and(
        eq(leagueDay.seasonId, seasonRow.id),
        ne(leagueDay.id, dayRow.id),
        ne(leagueDay.status, "cancelled"),
        eq(leagueDay.lineupStatus, "published"),
        lt(leagueDay.date, dayRow.date),
      ),
    )
    .orderBy(desc(leagueDay.date))
    .all();

  const priorDayIds = priorPublishedDays.map((d) => d.id);
  const priorDayDateById = new Map(priorPublishedDays.map((d) => [d.id, d.date]));
  const mostRecentPriorDayId = priorPublishedDays[0]?.id ?? null;

  const matchesPlayedByPlayer = new Map<string, number>();
  const totalByesByPlayer = new Map<string, number>();
  const lastByeDateByPlayer = new Map<string, string>();
  const hadByeOnPrevDaySet = new Set<string>();
  const partnerCounts = new Map<string, number>();
  const opponentCounts = new Map<string, number>();

  if (priorDayIds.length > 0) {
    const priorSlotRows = db
      .select({
        leagueDayId: matchSlot.leagueDayId,
        matchId: matchSlot.matchId,
        side: matchSlot.side,
        playerId: matchSlot.playerId,
        status: matchSlot.status,
      })
      .from(matchSlot)
      .where(inArray(matchSlot.leagueDayId, priorDayIds))
      .all();

    const slotsByPriorMatch = new Map<string, { sideA: Array<string>; sideB: Array<string> }>();
    for (const s of priorSlotRows) {
      if (s.playerId && s.status === "assigned") {
        matchesPlayedByPlayer.set(s.playerId, (matchesPlayedByPlayer.get(s.playerId) ?? 0) + 1);
        const entry = slotsByPriorMatch.get(s.matchId) ?? { sideA: [], sideB: [] };
        if (s.side === "a") {
          entry.sideA.push(s.playerId);
        } else {
          entry.sideB.push(s.playerId);
        }
        slotsByPriorMatch.set(s.matchId, entry);
      }
    }

    for (const entry of slotsByPriorMatch.values()) {
      for (let i = 0; i < entry.sideA.length; i += 1) {
        for (let j = i + 1; j < entry.sideA.length; j += 1) {
          const pk = makePlayerPairKey(entry.sideA[i], entry.sideA[j]);
          partnerCounts.set(pk, (partnerCounts.get(pk) ?? 0) + 1);
        }
      }
      for (let i = 0; i < entry.sideB.length; i += 1) {
        for (let j = i + 1; j < entry.sideB.length; j += 1) {
          const pk = makePlayerPairKey(entry.sideB[i], entry.sideB[j]);
          partnerCounts.set(pk, (partnerCounts.get(pk) ?? 0) + 1);
        }
      }
      for (const a of entry.sideA) {
        for (const b of entry.sideB) {
          const ok = makePlayerPairKey(a, b);
          opponentCounts.set(ok, (opponentCounts.get(ok) ?? 0) + 1);
        }
      }
    }

    const priorByeRows = db
      .select({
        leagueDayId: poolBye.leagueDayId,
        playerId: poolBye.playerId,
      })
      .from(poolBye)
      .where(inArray(poolBye.leagueDayId, priorDayIds))
      .all();

    for (const b of priorByeRows) {
      totalByesByPlayer.set(b.playerId, (totalByesByPlayer.get(b.playerId) ?? 0) + 1);
      const byeDate = priorDayDateById.get(b.leagueDayId) ?? null;
      const currentLast = lastByeDateByPlayer.get(b.playerId) ?? null;
      if (byeDate && (!currentLast || byeDate > currentLast)) {
        lastByeDateByPlayer.set(b.playerId, byeDate);
      }
      if (mostRecentPriorDayId && b.leagueDayId === mostRecentPriorDayId) {
        hadByeOnPrevDaySet.add(b.playerId);
      }
    }
  }

  const yesCandidates: Array<AutoSuggestCandidatePlayer> = avDetail.groups.yes.map((p) => ({
    playerId: p.playerId,
    name: p.name,
    skillLabel: p.skillLabel,
    teamId: p.teamId,
    gender: p.gender,
    matchesPlayed: matchesPlayedByPlayer.get(p.playerId) ?? 0,
    hadByeOnPreviousDay: hadByeOnPrevDaySet.has(p.playerId),
    totalByes: totalByesByPlayer.get(p.playerId) ?? 0,
    lastByeDate: lastByeDateByPlayer.get(p.playerId) ?? null,
  }));

  const now = clock.now();

  if (leagueRow.format === "pool") {
    const existingPoolMatches = db
      .select()
      .from(match)
      .where(eq(match.leagueDayId, dayRow.id))
      .orderBy(asc(match.sortOrder), asc(match.createdAt))
      .all()
      .filter((m) => m.teamMatchId === null);

    const effectiveCourtSlots: Array<CourtSlot> =
      options?.poolCourtSlots && options.poolCourtSlots.length > 0
        ? options.poolCourtSlots.map((slot) => ({ court: slot.court, startTime: slot.startTime }))
        : existingPoolMatches.length > 0
          ? existingPoolMatches.map((m, idx) => ({
              court: m.court ?? `Court ${idx + 1}`,
              startTime: m.startTime ?? dayRow.courtSlots[0]?.startTime ?? "18:30",
            }))
          : dayRow.courtSlots;

    const suggestion = generateAutoSuggestPoolLineup({
      discipline: leagueRow.discipline,
      genderCategory: leagueRow.genderCategory,
      courtSlots: effectiveCourtSlots,
      yesPlayers: yesCandidates,
      partnerCounts,
      opponentCounts,
    });

    db.transaction((tx) => {
      applyLineupSaveTx(tx, {
        leagueRow,
        seasonRow,
        dayRow,
        input: {
          leagueId,
          seasonId,
          leagueDayId,
          poolMatches: suggestion.poolMatches,
          poolByePlayerIds: suggestion.poolByePlayerIds,
        },
        now,
      });
    });
  } else {
    const tmRows = db
      .select()
      .from(teamMatch)
      .where(eq(teamMatch.leagueDayId, dayRow.id))
      .orderBy(asc(teamMatch.sortOrder), asc(teamMatch.createdAt))
      .all();

    const existingMatches = db.select().from(match).where(eq(match.leagueDayId, dayRow.id)).all();

    const linesByTeamMatch = new Map<
      string,
      Array<{ lineNumber: number; court: string | null; startTime: string | null }>
    >();
    for (const m of existingMatches) {
      if (m.teamMatchId && m.lineNumber !== null) {
        const list = linesByTeamMatch.get(m.teamMatchId) ?? [];
        list.push({ lineNumber: m.lineNumber, court: m.court, startTime: m.startTime });
        linesByTeamMatch.set(m.teamMatchId, list);
      }
    }

    const teamLines = generateAutoSuggestTeamLineup({
      discipline: leagueRow.discipline,
      genderCategory: leagueRow.genderCategory,
      linesPerMatch: leagueRow.teamLinesPerMatch ?? 1,
      teamMatches: tmRows.map((tm) => ({
        teamMatchId: tm.id,
        teamAId: tm.teamAId,
        teamBId: tm.teamBId,
        existingLines: linesByTeamMatch.get(tm.id) ?? [],
      })),
      yesPlayers: yesCandidates,
    });

    db.transaction((tx) => {
      applyLineupSaveTx(tx, {
        leagueRow,
        seasonRow,
        dayRow,
        input: {
          leagueId,
          seasonId,
          leagueDayId,
          teamLines,
        },
        now,
      });
    });
  }

  return getLeagueDayLineup(db, organizerId, leagueId, seasonId, leagueDayId);
}

export type LineupPublishResult = {
  leagueDayId: string;
  lineupStatus: LineupStatus;
  publishedAt: Date;
  scheduledRecipients: number;
  byeRecipients: number;
  sentCount: number;
  failedCount: number;
  optedOutCount: number;
};

export async function dispatchPlayerNotification(
  db: Db,
  clock: Clock,
  notifications: NotificationTransport,
  params: {
    leagueId: string;
    seasonId: string;
    leagueDayId: string;
    targetPlayer: typeof player.$inferSelect;
    type: NotificationType;
    subject: string;
    body: string;
    linkLabel?: string;
    linkUrl?: string | null;
    metadata?: Record<string, string>;
  },
): Promise<{ sent: number; failed: number; optedOut: number }> {
  const {
    leagueId,
    seasonId,
    leagueDayId,
    targetPlayer,
    type,
    subject,
    body,
    linkLabel,
    linkUrl,
    metadata,
  } = params;
  const now = clock.now();
  const channels = getPreferredChannels(targetPlayer.preferredChannel);

  let sent = 0;
  let failed = 0;
  let optedOut = 0;

  for (const channel of channels) {
    const recipient = channel === "sms" ? targetPlayer.phone : targetPlayer.email;
    if (!recipient) {
      continue;
    }

    const alreadyOptedOut =
      channel === "sms" ? targetPlayer.smsOptedOut : targetPlayer.emailOptedOut;

    if (alreadyOptedOut) {
      optedOut += 1;
      db.insert(notificationDelivery)
        .values({
          id: randomUUID(),
          leagueId,
          seasonId,
          leagueDayId,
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
      links: linkUrl ? [{ label: linkLabel ?? "Open Drawsheet", url: linkUrl }] : undefined,
      metadata: {
        leagueId,
        seasonId,
        leagueDayId,
        playerId: targetPlayer.id,
        ...metadata,
      },
    });

    db.insert(notificationDelivery)
      .values({
        id: randomUUID(),
        leagueId,
        seasonId,
        leagueDayId,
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
      optedOut += 1;
      db.update(player)
        .set(
          channel === "sms"
            ? { smsOptedOut: true, updatedAt: now }
            : { emailOptedOut: true, updatedAt: now },
        )
        .where(eq(player.id, targetPlayer.id))
        .run();
    } else if (result.status === "failed") {
      failed += 1;
    } else {
      sent += 1;
    }
  }

  return { sent, failed, optedOut };
}

export function formatMatchSlotScheduleSummary(
  leagueRow: typeof league.$inferSelect,
  dayRow: typeof leagueDay.$inferSelect,
  m: typeof match.$inferSelect,
): string {
  const tzAbbr = getTimezoneShortName(dayRow.date, leagueRow.timezone);
  if (m.court && m.startTime) {
    const timeStr = formatCourtTimeShort(dayRow.date, m.startTime, leagueRow.timezone);
    return `${m.court} at ${timeStr} ${tzAbbr}`;
  }
  if (dayRow.courtSlots.length > 0) {
    return dayRow.courtSlots
      .map(
        (slot) =>
          `${slot.court} at ${formatCourtTimeShort(dayRow.date, slot.startTime, leagueRow.timezone)} ${tzAbbr}`,
      )
      .join(" / ");
  }
  return dayRow.venue;
}

export function formatScheduledAssignmentBody(params: {
  leagueRow: typeof league.$inferSelect;
  dayRow: typeof leagueDay.$inferSelect;
  m: typeof match.$inferSelect;
  playerId: string;
  matchSlots: ReadonlyArray<typeof matchSlot.$inferSelect>;
  playerMap: ReadonlyMap<string, typeof player.$inferSelect>;
  teamMatchLabel: string | null;
  magicUrl: string | null;
  headline: string;
}): string {
  const {
    leagueRow,
    dayRow,
    m,
    playerId,
    matchSlots,
    playerMap,
    teamMatchLabel,
    magicUrl,
    headline,
  } = params;

  const formattedDate = formatLeagueDayDate(dayRow.date, leagueRow.timezone);
  const mySlot = matchSlots.find((s) => s.playerId === playerId);
  const mySide: MatchSide = mySlot?.side ?? "a";
  const oppSide: MatchSide = mySide === "a" ? "b" : "a";

  const partnerNames = matchSlots
    .filter((s) => s.side === mySide && s.playerId !== playerId)
    .map((s) => {
      if (s.status === "needs_sub") {
        return "Open (Needs Sub)";
      }
      return s.playerId ? (playerMap.get(s.playerId)?.name ?? "TBD") : "Open";
    });

  const opponentNames = matchSlots
    .filter((s) => s.side === oppSide)
    .map((s) => {
      if (s.status === "needs_sub") {
        return "Open (Needs Sub)";
      }
      return s.playerId ? (playerMap.get(s.playerId)?.name ?? "TBD") : "Open";
    });

  const whenWhere = formatMatchSlotScheduleSummary(leagueRow, dayRow, m);
  const lines: Array<string> = [
    headline,
    `Date: ${formattedDate}`,
    `Venue: ${dayRow.venue}`,
    `Court & Time: ${whenWhere}`,
  ];
  if (teamMatchLabel) {
    lines.push(`Match: ${teamMatchLabel}`);
  }
  if (leagueRow.discipline === "doubles" && partnerNames.length > 0) {
    lines.push(`Partner: ${partnerNames.join(" & ")}`);
  }
  lines.push(
    `${leagueRow.discipline === "doubles" ? "Opponents" : "Opponent"}: ${opponentNames.join(" & ")}`,
  );
  if (magicUrl) {
    lines.push(`View your Lineup: ${magicUrl}`);
  }
  return lines.join("\n");
}

export function requireLeagueSeasonDay(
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

export async function publishLeagueDayLineup(
  db: Db,
  clock: Clock,
  notifications: NotificationTransport,
  organizerId: string,
  leagueId: string,
  seasonId: string,
  leagueDayId: string,
  options?: { notifyByePlayers?: boolean; baseURL?: string },
): Promise<LineupPublishResult> {
  const leagueRow = await requireLeagueAccess(db, organizerId, leagueId);
  const { seasonRow, dayRow } = requireLeagueSeasonDay(db, leagueId, seasonId, leagueDayId);

  if (dayRow.status === "cancelled") {
    throw new AppError("CONFLICT", "Cannot publish a Lineup for a cancelled League Day.");
  }

  const matchRows = db
    .select()
    .from(match)
    .where(eq(match.leagueDayId, dayRow.id))
    .orderBy(asc(match.sortOrder), asc(match.lineNumber), asc(match.createdAt))
    .all();
  const slotRows = db
    .select()
    .from(matchSlot)
    .where(eq(matchSlot.leagueDayId, dayRow.id))
    .orderBy(asc(matchSlot.side), asc(matchSlot.position))
    .all();

  const assignedSlots = slotRows.filter((s) => s.playerId !== null);
  if (assignedSlots.length === 0) {
    throw new AppError("CONFLICT", "Assign at least one Player to a Match before publishing.");
  }

  const avRows = db
    .select()
    .from(availability)
    .where(eq(availability.leagueDayId, dayRow.id))
    .all();
  const avByPlayer = new Map(avRows.map((a) => [a.playerId, a.response]));

  const leaguePlayers = db.select().from(player).where(eq(player.leagueId, leagueRow.id)).all();
  const playerMap = new Map(leaguePlayers.map((p) => [p.id, p]));

  for (const slot of assignedSlots) {
    const pid = slot.playerId;
    if (!pid) {
      continue;
    }
    if (avByPlayer.get(pid) === "no") {
      const name = playerMap.get(pid)?.name ?? "A scheduled Player";
      throw new AppError(
        "CONFLICT",
        `${name} responded No for this League Day. Replace or remove them before publishing.`,
      );
    }
  }

  const now = clock.now();
  const publishedAt = dayRow.lineupPublishedAt ?? now;
  db.update(leagueDay)
    .set({
      lineupStatus: "published",
      lineupPublishedAt: publishedAt,
      lineupUpdatedAt: now,
      updatedAt: now,
    })
    .where(eq(leagueDay.id, dayRow.id))
    .run();

  const teamMatchLabelMap = new Map<string, string>();
  if (leagueRow.format === "team") {
    const tmRows = db.select().from(teamMatch).where(eq(teamMatch.leagueDayId, dayRow.id)).all();
    const teamRows = db
      .select({ id: team.id, name: team.name })
      .from(team)
      .where(eq(team.seasonId, seasonRow.id))
      .all();
    const teamNameMap = new Map(teamRows.map((t) => [t.id, t.name]));
    for (const tm of tmRows) {
      teamMatchLabelMap.set(
        tm.id,
        `${teamNameMap.get(tm.teamAId) ?? "Team A"} vs ${teamNameMap.get(tm.teamBId) ?? "Team B"}`,
      );
    }
  }

  const slotsByMatch = new Map<string, Array<typeof matchSlot.$inferSelect>>();
  for (const s of slotRows) {
    const list = slotsByMatch.get(s.matchId) ?? [];
    list.push(s);
    slotsByMatch.set(s.matchId, list);
  }

  const matchById = new Map(matchRows.map((m) => [m.id, m]));
  const baseURL = options?.baseURL ?? "http://localhost:3000";
  const formattedDate = formatLeagueDayDate(dayRow.date, leagueRow.timezone);

  let scheduledRecipients = 0;
  let byeRecipients = 0;
  let sentCount = 0;
  let failedCount = 0;
  let optedOutCount = 0;

  const notifiedPlayerIds = new Set<string>();

  for (const slot of assignedSlots) {
    const pid = slot.playerId;
    if (!pid || notifiedPlayerIds.has(pid)) {
      continue;
    }
    const targetPlayer = playerMap.get(pid);
    const m = matchById.get(slot.matchId);
    if (!targetPlayer || !m) {
      continue;
    }

    notifiedPlayerIds.add(pid);
    scheduledRecipients += 1;

    const magicUrl = buildPlayerMagicUrl(targetPlayer.magicToken, baseURL);
    const baseTmLabel = m.teamMatchId ? (teamMatchLabelMap.get(m.teamMatchId) ?? null) : null;
    const teamMatchLabel =
      baseTmLabel && m.lineNumber !== null
        ? `${baseTmLabel} · ${formatLineLabel(leagueRow.discipline, m.lineNumber)}`
        : baseTmLabel;

    const body = formatScheduledAssignmentBody({
      leagueRow,
      dayRow,
      m,
      playerId: pid,
      matchSlots: slotsByMatch.get(m.id) ?? [],
      playerMap,
      teamMatchLabel,
      magicUrl,
      headline: `Your ${leagueRow.name} Lineup for ${formattedDate} is published.`,
    });

    const stats = await dispatchPlayerNotification(db, clock, notifications, {
      leagueId: leagueRow.id,
      seasonId: seasonRow.id,
      leagueDayId: dayRow.id,
      targetPlayer,
      type: "lineup_published",
      subject: `[${leagueRow.name}] Lineup Published for ${formattedDate}`,
      body,
      linkLabel: "View Lineup",
      linkUrl: magicUrl,
      metadata: {
        matchId: m.id,
        role: "scheduled",
      },
    });
    sentCount += stats.sent;
    failedCount += stats.failed;
    optedOutCount += stats.optedOut;
  }

  if (options?.notifyByePlayers) {
    const byeTargets: Array<{ player: typeof player.$inferSelect; teamName: string | null }> = [];
    if (leagueRow.format === "pool") {
      const pbRows = db.select().from(poolBye).where(eq(poolBye.leagueDayId, dayRow.id)).all();
      for (const pb of pbRows) {
        const p = playerMap.get(pb.playerId);
        if (p && !notifiedPlayerIds.has(p.id)) {
          byeTargets.push({ player: p, teamName: null });
        }
      }
    } else {
      const tbRows = db.select().from(teamBye).where(eq(teamBye.leagueDayId, dayRow.id)).all();
      const byeTeamIds = tbRows.map((b) => b.teamId);
      if (byeTeamIds.length > 0) {
        const teamRows = db
          .select({ id: team.id, name: team.name })
          .from(team)
          .where(inArray(team.id, byeTeamIds))
          .all();
        const teamNameMap = new Map(teamRows.map((t) => [t.id, t.name]));
        const members = db
          .select({
            teamId: teamMember.teamId,
            playerId: teamMember.playerId,
          })
          .from(teamMember)
          .where(and(eq(teamMember.seasonId, seasonRow.id), inArray(teamMember.teamId, byeTeamIds)))
          .all();

        for (const mem of members) {
          const p = playerMap.get(mem.playerId);
          if (
            p &&
            p.active &&
            !p.isSubList &&
            avByPlayer.get(p.id) !== "no" &&
            !notifiedPlayerIds.has(p.id)
          ) {
            byeTargets.push({ player: p, teamName: teamNameMap.get(mem.teamId) ?? null });
          }
        }
      }
    }

    for (const target of byeTargets) {
      if (notifiedPlayerIds.has(target.player.id)) {
        continue;
      }
      notifiedPlayerIds.add(target.player.id);
      byeRecipients += 1;

      const magicUrl = buildPlayerMagicUrl(target.player.magicToken, baseURL);
      const byeDetail = target.teamName
        ? `${target.teamName} has a Bye on ${formattedDate}. You are not scheduled to play.`
        : `You are on a Bye for ${formattedDate} at ${dayRow.venue} and will receive Bye priority on the next League Day.`;
      const body = magicUrl ? `${byeDetail}\n\nView schedule: ${magicUrl}` : byeDetail;

      const stats = await dispatchPlayerNotification(db, clock, notifications, {
        leagueId: leagueRow.id,
        seasonId: seasonRow.id,
        leagueDayId: dayRow.id,
        targetPlayer: target.player,
        type: "lineup_published",
        subject: `[${leagueRow.name}] Bye Notice for ${formattedDate}`,
        body,
        linkLabel: "View Schedule",
        linkUrl: magicUrl,
        metadata: {
          role: "bye",
        },
      });
      sentCount += stats.sent;
      failedCount += stats.failed;
      optedOutCount += stats.optedOut;
    }
  }

  return {
    leagueDayId: dayRow.id,
    lineupStatus: "published",
    publishedAt,
    scheduledRecipients,
    byeRecipients,
    sentCount,
    failedCount,
    optedOutCount,
  };
}

export type LineupUpdateResult = {
  lineup: LeagueDayLineupDetail;
  notificationScope: NotificationScope;
  affectedMatchIds: Array<string>;
  notifiedRecipients: number;
  sentCount: number;
  failedCount: number;
  optedOutCount: number;
};

type MatchSnapshot = {
  matchId: string;
  teamMatchId: string | null;
  lineNumber: number | null;
  court: string | null;
  startTime: string | null;
  sideA: Array<string | null>;
  sideB: Array<string | null>;
};

function arraysEqual(a: ReadonlyArray<string | null>, b: ReadonlyArray<string | null>): boolean {
  if (a.length !== b.length) {
    return false;
  }
  for (let i = 0; i < a.length; i += 1) {
    if (a[i] !== b[i]) {
      return false;
    }
  }
  return true;
}

function loadMatchSnapshots(
  db: Db,
  leagueDayId: string,
  slotsPerSide: number,
): Map<string, MatchSnapshot> {
  const matchRows = db
    .select()
    .from(match)
    .where(eq(match.leagueDayId, leagueDayId))
    .orderBy(asc(match.sortOrder), asc(match.lineNumber), asc(match.createdAt))
    .all();
  const slotRows = db
    .select()
    .from(matchSlot)
    .where(eq(matchSlot.leagueDayId, leagueDayId))
    .orderBy(asc(matchSlot.side), asc(matchSlot.position))
    .all();

  const slotsByMatch = new Map<string, Array<typeof matchSlot.$inferSelect>>();
  for (const s of slotRows) {
    const list = slotsByMatch.get(s.matchId) ?? [];
    list.push(s);
    slotsByMatch.set(s.matchId, list);
  }

  const map = new Map<string, MatchSnapshot>();
  for (const m of matchRows) {
    const mSlots = slotsByMatch.get(m.id) ?? [];
    const sideA: Array<string | null> = Array.from({ length: slotsPerSide }, () => null);
    const sideB: Array<string | null> = Array.from({ length: slotsPerSide }, () => null);
    for (const s of mSlots) {
      if (s.position >= 1 && s.position <= slotsPerSide) {
        if (s.side === "a") {
          sideA[s.position - 1] = s.playerId;
        } else {
          sideB[s.position - 1] = s.playerId;
        }
      }
    }
    map.set(m.id, {
      matchId: m.id,
      teamMatchId: m.teamMatchId,
      lineNumber: m.lineNumber,
      court: m.court,
      startTime: m.startTime,
      sideA,
      sideB,
    });
  }
  return map;
}

export async function updatePublishedLineup(
  db: Db,
  clock: Clock,
  notifications: NotificationTransport,
  organizerId: string,
  leagueId: string,
  seasonId: string,
  leagueDayId: string,
  input: Omit<UpdatePublishedLineupInput, "leagueId" | "seasonId" | "leagueDayId">,
  baseURL = "http://localhost:3000",
): Promise<LineupUpdateResult> {
  const leagueRow = await requireLeagueAccess(db, organizerId, leagueId);
  const { seasonRow, dayRow } = requireLeagueSeasonDay(db, leagueId, seasonId, leagueDayId);

  if (dayRow.status === "cancelled") {
    throw new AppError("CONFLICT", "Cannot edit a Lineup for a cancelled League Day.");
  }
  if (dayRow.lineupStatus !== "published") {
    throw new AppError(
      "CONFLICT",
      "Publish this Lineup before sending Lineup Changed notifications.",
    );
  }

  const scope = input.notificationScope ?? "affected_matches";
  if (scope === "team" && leagueRow.format !== "team") {
    throw new AppError(
      "VALIDATION",
      "Whole-Team notification scope is only available in Team-format Leagues.",
    );
  }

  const slotsPerSide = getSlotsPerSide(leagueRow.discipline);
  const beforeSnapshots = loadMatchSnapshots(db, dayRow.id, slotsPerSide);

  // Prevent assigning a Player who responded No into a published Lineup.
  const avRows = db
    .select()
    .from(availability)
    .where(eq(availability.leagueDayId, dayRow.id))
    .all();
  const avByPlayer = new Map(avRows.map((a) => [a.playerId, a.response]));

  const incomingPlayerIds = new Set<string>();
  for (const line of input.teamLines ?? []) {
    for (const pid of [...line.sideAPlayerIds, ...line.sideBPlayerIds]) {
      if (pid) {
        incomingPlayerIds.add(pid);
      }
    }
  }
  for (const pm of input.poolMatches ?? []) {
    for (const pid of [...pm.sideAPlayerIds, ...pm.sideBPlayerIds]) {
      if (pid) {
        incomingPlayerIds.add(pid);
      }
    }
  }

  const leaguePlayers = db.select().from(player).where(eq(player.leagueId, leagueRow.id)).all();
  const playerMap = new Map(leaguePlayers.map((p) => [p.id, p]));

  for (const pid of incomingPlayerIds) {
    if (avByPlayer.get(pid) === "no") {
      const name = playerMap.get(pid)?.name ?? "A Player";
      throw new AppError(
        "CONFLICT",
        `${name} responded No for this League Day. Replace or remove them before saving.`,
      );
    }
  }

  const now = clock.now();
  db.transaction((tx) => {
    applyLineupSaveTx(tx, {
      leagueRow,
      seasonRow,
      dayRow,
      input: {
        leagueId,
        seasonId,
        leagueDayId,
        teamLines: input.teamLines,
        poolMatches: input.poolMatches,
        poolByePlayerIds: input.poolByePlayerIds,
      },
      now,
    });
  });

  const afterSnapshots = loadMatchSnapshots(db, dayRow.id, slotsPerSide);
  const allMatchIds = new Set([...beforeSnapshots.keys(), ...afterSnapshots.keys()]);

  const teamMatchRows =
    leagueRow.format === "team"
      ? db.select().from(teamMatch).where(eq(teamMatch.leagueDayId, dayRow.id)).all()
      : [];
  const teamMatchById = new Map(teamMatchRows.map((tm) => [tm.id, tm]));

  const affectedMatchIds: Array<string> = [];
  const affectedMatchPlayerIds = new Set<string>();
  const affectedTeamIds = new Set<string>();

  for (const mid of allMatchIds) {
    const before = beforeSnapshots.get(mid);
    const after = afterSnapshots.get(mid);

    const isDifferent =
      !before ||
      !after ||
      before.court !== after.court ||
      before.startTime !== after.startTime ||
      !arraysEqual(before.sideA, after.sideA) ||
      !arraysEqual(before.sideB, after.sideB);

    if (!isDifferent) {
      continue;
    }

    affectedMatchIds.push(mid);

    for (const pid of [
      ...(before?.sideA ?? []),
      ...(before?.sideB ?? []),
      ...(after?.sideA ?? []),
      ...(after?.sideB ?? []),
    ]) {
      if (pid) {
        affectedMatchPlayerIds.add(pid);
      }
    }

    const tmId = after?.teamMatchId ?? before?.teamMatchId ?? null;
    const tm = tmId ? teamMatchById.get(tmId) : undefined;
    if (tm) {
      const scheduleChanged =
        !before || !after || before.court !== after.court || before.startTime !== after.startTime;
      if (scheduleChanged) {
        affectedTeamIds.add(tm.teamAId);
        affectedTeamIds.add(tm.teamBId);
      } else {
        if (!arraysEqual(before.sideA, after.sideA)) {
          affectedTeamIds.add(tm.teamAId);
        }
        if (!arraysEqual(before.sideB, after.sideB)) {
          affectedTeamIds.add(tm.teamBId);
        }
      }
    }
  }

  const recipientIds = new Set<string>();
  if (affectedMatchIds.length > 0) {
    for (const pid of affectedMatchPlayerIds) {
      recipientIds.add(pid);
    }

    if (scope === "team" && affectedTeamIds.size > 0) {
      const teamMembers = db
        .select({ playerId: teamMember.playerId })
        .from(teamMember)
        .innerJoin(player, eq(teamMember.playerId, player.id))
        .where(
          and(
            eq(teamMember.seasonId, seasonRow.id),
            inArray(teamMember.teamId, Array.from(affectedTeamIds)),
            eq(player.active, true),
            eq(player.isSubList, false),
          ),
        )
        .all();
      for (const m of teamMembers) {
        recipientIds.add(m.playerId);
      }
    } else if (scope === "league") {
      if (leagueRow.format === "team") {
        const seasonMembers = db
          .select({ playerId: teamMember.playerId })
          .from(teamMember)
          .innerJoin(player, eq(teamMember.playerId, player.id))
          .where(
            and(
              eq(teamMember.seasonId, seasonRow.id),
              eq(player.active, true),
              eq(player.isSubList, false),
            ),
          )
          .all();
        for (const m of seasonMembers) {
          recipientIds.add(m.playerId);
        }
      } else {
        const poolMembers = db
          .select({ playerId: seasonPoolMember.playerId })
          .from(seasonPoolMember)
          .innerJoin(player, eq(seasonPoolMember.playerId, player.id))
          .where(
            and(
              eq(seasonPoolMember.seasonId, seasonRow.id),
              eq(player.active, true),
              eq(player.isSubList, false),
            ),
          )
          .all();
        for (const m of poolMembers) {
          recipientIds.add(m.playerId);
        }
      }
    }
  }

  const afterMatchRows = db.select().from(match).where(eq(match.leagueDayId, dayRow.id)).all();
  const afterMatchById = new Map(afterMatchRows.map((m) => [m.id, m]));
  const afterSlotRows = db
    .select()
    .from(matchSlot)
    .where(eq(matchSlot.leagueDayId, dayRow.id))
    .orderBy(asc(matchSlot.side), asc(matchSlot.position))
    .all();
  const afterSlotsByMatch = new Map<string, Array<typeof matchSlot.$inferSelect>>();
  const afterMatchByPlayer = new Map<string, typeof match.$inferSelect>();
  for (const s of afterSlotRows) {
    const list = afterSlotsByMatch.get(s.matchId) ?? [];
    list.push(s);
    afterSlotsByMatch.set(s.matchId, list);
    if (s.playerId) {
      const m = afterMatchById.get(s.matchId);
      if (m) {
        afterMatchByPlayer.set(s.playerId, m);
      }
    }
  }

  const poolByeIds = new Set(
    db
      .select({ playerId: poolBye.playerId })
      .from(poolBye)
      .where(eq(poolBye.leagueDayId, dayRow.id))
      .all()
      .map((b) => b.playerId),
  );

  const teamNameMap = new Map<string, string>();
  if (leagueRow.format === "team") {
    const teamRows = db
      .select({ id: team.id, name: team.name })
      .from(team)
      .where(eq(team.seasonId, seasonRow.id))
      .all();
    for (const t of teamRows) {
      teamNameMap.set(t.id, t.name);
    }
  }

  const formattedDate = formatLeagueDayDate(dayRow.date, leagueRow.timezone);
  let notifiedRecipients = 0;
  let sentCount = 0;
  let failedCount = 0;
  let optedOutCount = 0;

  for (const pid of recipientIds) {
    const targetPlayer = playerMap.get(pid);
    if (!targetPlayer) {
      continue;
    }

    notifiedRecipients += 1;
    const magicUrl = buildPlayerMagicUrl(targetPlayer.magicToken, baseURL);
    const assignedMatch = afterMatchByPlayer.get(pid);

    let body: string;
    if (assignedMatch) {
      const tm = assignedMatch.teamMatchId
        ? teamMatchById.get(assignedMatch.teamMatchId)
        : undefined;
      const baseTmLabel = tm
        ? `${teamNameMap.get(tm.teamAId) ?? "Team A"} vs ${teamNameMap.get(tm.teamBId) ?? "Team B"}`
        : null;
      const teamMatchLabel =
        baseTmLabel && assignedMatch.lineNumber !== null
          ? `${baseTmLabel} · ${formatLineLabel(leagueRow.discipline, assignedMatch.lineNumber)}`
          : baseTmLabel;

      body = formatScheduledAssignmentBody({
        leagueRow,
        dayRow,
        m: assignedMatch,
        playerId: pid,
        matchSlots: afterSlotsByMatch.get(assignedMatch.id) ?? [],
        playerMap,
        teamMatchLabel,
        magicUrl,
        headline: `Lineup Changed for ${leagueRow.name} on ${formattedDate}.`,
      });
    } else if (poolByeIds.has(pid)) {
      body = `Lineup Changed for ${leagueRow.name} on ${formattedDate}: you are now on a Bye at ${dayRow.venue}.${magicUrl ? `\n\nView your Lineup: ${magicUrl}` : ""}`;
    } else if (affectedMatchPlayerIds.has(pid)) {
      body = `Lineup Changed for ${leagueRow.name} on ${formattedDate}: you are no longer scheduled in your previous Match slot.${magicUrl ? `\n\nView your Lineup: ${magicUrl}` : ""}`;
    } else {
      body = `Lineup Changed for ${leagueRow.name} on ${formattedDate}. Open your personal link to view the updated Lineup.${magicUrl ? `\n\nView Lineup: ${magicUrl}` : ""}`;
    }

    const stats = await dispatchPlayerNotification(db, clock, notifications, {
      leagueId: leagueRow.id,
      seasonId: seasonRow.id,
      leagueDayId: dayRow.id,
      targetPlayer,
      type: "lineup_changed",
      subject: `[${leagueRow.name}] Lineup Changed for ${formattedDate}`,
      body,
      linkLabel: "View Lineup",
      linkUrl: magicUrl,
      metadata: {
        scope,
      },
    });
    sentCount += stats.sent;
    failedCount += stats.failed;
    optedOutCount += stats.optedOut;
  }

  const lineup = await getLeagueDayLineup(db, organizerId, leagueId, seasonId, leagueDayId);

  return {
    lineup,
    notificationScope: scope,
    affectedMatchIds,
    notifiedRecipients,
    sentCount,
    failedCount,
    optedOutCount,
  };
}

export type DroppedOutSlotContext = {
  slotId: string;
  matchId: string;
  matchLabel: string;
  whenWhere: string;
};

export function processPublishedDropoutTx(
  tx: DbTx,
  params: {
    leagueRow: typeof league.$inferSelect;
    dayRow: typeof leagueDay.$inferSelect;
    playerId: string;
    now: Date;
  },
): Array<DroppedOutSlotContext> {
  const { leagueRow, dayRow, playerId, now } = params;
  if (dayRow.lineupStatus !== "published") {
    return [];
  }

  const assignedSlots = tx
    .select()
    .from(matchSlot)
    .where(and(eq(matchSlot.leagueDayId, dayRow.id), eq(matchSlot.playerId, playerId)))
    .all();

  if (assignedSlots.length === 0) {
    return [];
  }

  const matchIds = Array.from(new Set(assignedSlots.map((s) => s.matchId)));
  const [scoredMatch] = tx
    .select({ matchId: matchResult.matchId })
    .from(matchResult)
    .where(inArray(matchResult.matchId, matchIds))
    .limit(1)
    .all();
  if (scoredMatch) {
    throw new AppError("CONFLICT", "You cannot drop out after a match result has been recorded.");
  }

  const matchRows = tx.select().from(match).where(inArray(match.id, matchIds)).all();
  const matchMap = new Map(matchRows.map((m) => [m.id, m]));

  const teamMatchLabelMap = new Map<string, string>();
  if (leagueRow.format === "team") {
    const tmIds = matchRows.map((m) => m.teamMatchId).filter((id): id is string => Boolean(id));
    if (tmIds.length > 0) {
      const tmRows = tx.select().from(teamMatch).where(inArray(teamMatch.id, tmIds)).all();
      const teamRows = tx
        .select({ id: team.id, name: team.name })
        .from(team)
        .where(eq(team.seasonId, dayRow.seasonId))
        .all();
      const teamNameMap = new Map(teamRows.map((t) => [t.id, t.name]));
      for (const tm of tmRows) {
        teamMatchLabelMap.set(
          tm.id,
          `${teamNameMap.get(tm.teamAId) ?? "Team A"} vs ${teamNameMap.get(tm.teamBId) ?? "Team B"}`,
        );
      }
    }
  }

  const contexts: Array<DroppedOutSlotContext> = [];
  for (const slot of assignedSlots) {
    tx.update(matchSlot)
      .set({
        playerId: null,
        status: "needs_sub",
        isSub: false,
        droppedOutPlayerId: playerId,
        droppedOutAt: now,
        updatedAt: now,
      })
      .where(eq(matchSlot.id, slot.id))
      .run();

    const m = matchMap.get(slot.matchId);
    const whenWhere = m ? formatMatchSlotScheduleSummary(leagueRow, dayRow, m) : dayRow.venue;
    let matchLabel = whenWhere;
    if (m && leagueRow.format === "team") {
      const lineLabel =
        m.lineNumber !== null ? formatLineLabel(leagueRow.discipline, m.lineNumber) : "Line";
      const tmLabel = m.teamMatchId ? teamMatchLabelMap.get(m.teamMatchId) : null;
      matchLabel = tmLabel ? `${tmLabel} · ${lineLabel}` : lineLabel;
    }

    contexts.push({
      slotId: slot.id,
      matchId: slot.matchId,
      matchLabel,
      whenWhere,
    });
  }

  tx.update(leagueDay)
    .set({ lineupUpdatedAt: now, updatedAt: now })
    .where(eq(leagueDay.id, dayRow.id))
    .run();

  return contexts;
}

export async function dispatchDropoutAlerts(
  db: Db,
  clock: Clock,
  notifications: NotificationTransport,
  params: {
    leagueRow: typeof league.$inferSelect;
    dayRow: typeof leagueDay.$inferSelect;
    droppedPlayer: typeof player.$inferSelect;
    droppedSlots: ReadonlyArray<DroppedOutSlotContext>;
    baseURL: string;
  },
): Promise<void> {
  const { leagueRow, dayRow, droppedPlayer, droppedSlots, baseURL } = params;
  if (droppedSlots.length === 0) {
    return;
  }

  const organizers = db
    .select({
      userId: user.id,
      name: user.name,
      email: user.email,
    })
    .from(leagueOrganizer)
    .innerJoin(user, eq(leagueOrganizer.userId, user.id))
    .where(eq(leagueOrganizer.leagueId, leagueRow.id))
    .orderBy(asc(leagueOrganizer.createdAt))
    .all();

  const formattedDate = formatLeagueDayDate(dayRow.date, leagueRow.timezone);
  const normalizedBase = baseURL.replace(/\/+$/, "");
  const workspaceUrl = `${normalizedBase}/leagues/${leagueRow.id}/seasons/${dayRow.seasonId}/days/${dayRow.id}`;
  const slotSummary = droppedSlots.map((s) => `${s.matchLabel} (${s.whenWhere})`).join("; ");
  const subject = `[${leagueRow.name}] Needs Sub: ${droppedPlayer.name} dropped out (${formattedDate})`;
  const body = [
    `${droppedPlayer.name} switched their Availability to No after the Lineup for ${formattedDate} was published.`,
    `Needs Sub: ${slotSummary}`,
    `Open Lineup Workspace: ${workspaceUrl}`,
  ].join("\n");

  const now = clock.now();
  for (const org of organizers) {
    const result = await notifications.send({
      to: org.email,
      channel: "email",
      type: "dropout_alert",
      subject,
      body,
      links: [{ label: "Open Lineup Workspace", url: workspaceUrl }],
      metadata: {
        leagueId: leagueRow.id,
        seasonId: dayRow.seasonId,
        leagueDayId: dayRow.id,
        organizerUserId: org.userId,
        droppedOutPlayerId: droppedPlayer.id,
      },
    });

    db.insert(notificationDelivery)
      .values({
        id: randomUUID(),
        leagueId: leagueRow.id,
        seasonId: dayRow.seasonId,
        leagueDayId: dayRow.id,
        playerId: null,
        organizerUserId: org.userId,
        notificationType: "dropout_alert",
        channel: "email",
        recipient: org.email,
        status: result.status,
        providerMessageId: result.providerMessageId ?? null,
        error: result.error ?? null,
        triggerSource: "manual",
        createdAt: now,
      })
      .run();
  }
}
