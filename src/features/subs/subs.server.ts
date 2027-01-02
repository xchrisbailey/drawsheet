import { randomBytes, randomUUID } from "node:crypto";
import { and, asc, eq, inArray, or } from "drizzle-orm";
import { getLocalDateInTimezone } from "#/features/availability/availability.schema.ts";
import type { ApplicableFee } from "#/features/leagues/fees.ts";
import { effectiveFeeFor, feeForSubInvite } from "#/features/leagues/fees.ts";
import { requireLeagueAccess } from "#/features/leagues/leagues.server.ts";
import {
  dispatchPlayerNotification,
  formatLineLabel,
  formatMatchSlotScheduleSummary,
  formatScheduledAssignmentBody,
  getLeagueDayLineup,
  getSlotsPerSide,
  hasPlayerReachableContact,
  requireLeagueSeasonDay,
} from "#/features/lineups/lineups.server.ts";
import type { LeagueDayLineupDetail } from "#/features/lineups/lineups.server.ts";
import { normalizeEmail, normalizePhoneKey } from "#/features/players/players.schema.ts";
import type { OrganizerPlayer } from "#/features/players/players.server.ts";
import {
  assertNoDuplicateContact,
  generateMagicToken,
  toOrganizerPlayer,
} from "#/features/players/players.server.ts";
import { getSeasonFeeRole, isPlayerRosteredInSeason } from "#/features/seasons/seasons.server.ts";
import {
  formatCourtTimeShort,
  formatLeagueDayDate,
  getTimezoneShortName,
} from "#/features/seasons/seasons.schema.ts";
import type { Clock } from "#/server/clock.ts";
import { systemClock } from "#/server/clock.ts";
import type { Db } from "#/server/db.ts";
import { AppError } from "#/server/errors.ts";
import { buildPlayerMagicUrl, hashToken } from "#/server/tokens.ts";
import type { NotificationTransport } from "#/server/notifications.ts";
import type {
  GenderCategory,
  LeagueDiscipline,
  LeagueFormat,
  MatchSide,
  MatchSlotStatus,
  PlayerNotificationChannel,
  SubInviteCancelReason,
} from "#/server/schema.ts";
import {
  availability,
  league,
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
  teamMatch,
  teamMember,
  user,
} from "#/server/schema.ts";
import type {
  ParsedAssignSubToSlotInput,
  ParsedQuickAddGuestSubInput,
  ParsedSendSubInviteInput,
  RespondToSubInviteInput,
  SlotTarget,
  SubInviteDecision,
} from "./subs.schema.ts";

export type SubInviteDeliverySummary = {
  sent: number;
  failed: number;
  optedOut: number;
};

export type SendSubInviteResult = {
  lineup: LeagueDayLineupDetail;
  inviteId: string;
  token: string;
  invitePath: string;
  inviteUrl: string;
  delivery: SubInviteDeliverySummary;
};

export type SubInvitePublicParticipant = {
  status: MatchSlotStatus;
  isSub: boolean;
  name: string | null;
  skillLabel: string | null;
};

export type SubInviteMatchSummary = {
  leagueId: string;
  leagueName: string;
  discipline: LeagueDiscipline;
  format: LeagueFormat;
  genderCategory: GenderCategory;
  seasonName: string;
  leagueDayId: string;
  date: string;
  formattedDate: string;
  timezoneAbbr: string;
  venue: string;
  court: string | null;
  startTime: string | null;
  formattedTime: string | null;
  lineLabel: string | null;
  teamMatchLabel: string | null;
  side: MatchSide;
  position: number;
  candidateName: string;
  /** The Fee the Sub would pay for this League Day, or null when none applies. */
  fee: ApplicableFee | null;
  partners: Array<SubInvitePublicParticipant>;
  opponents: Array<SubInvitePublicParticipant>;
};

export type SubInviteExpiredReason =
  | SubInviteCancelReason
  | "player_inactive"
  | "already_scheduled"
  | "day_passed"
  | "match_scored"
  | "not_enrolled"
  | "cancelled";

export type SubInviteView =
  | { status: "invalid" }
  | { status: "pending"; summary: SubInviteMatchSummary }
  | { status: "accepted"; summary: SubInviteMatchSummary }
  | { status: "declined"; summary: SubInviteMatchSummary }
  | {
      status: "expired";
      reason: SubInviteExpiredReason;
      message: string;
      summary: SubInviteMatchSummary | null;
    };

export type RespondToSubInviteResult = {
  status: "accepted" | "declined";
  view: SubInviteView;
  organizerAlertsSent: number;
  matchPlayersNotified: number;
};

type DbTx = Parameters<Parameters<Db["transaction"]>[0]>[0];

function generateInviteToken() {
  const token = randomBytes(24).toString("base64url");
  return { token, tokenHash: hashToken(token) };
}

export function buildSubInvitePath(token: string): string {
  return `/sub/${encodeURIComponent(token)}`;
}

function deriveGuestPreferredChannel(
  input: ParsedQuickAddGuestSubInput,
): PlayerNotificationChannel {
  if (input.preferredChannel) {
    return input.preferredChannel;
  }
  if (input.email && input.phone) {
    return "both";
  }
  if (input.phone) {
    return "sms";
  }
  return "email";
}

function ensureSideSlotsTx(
  tx: DbTx,
  params: {
    matchId: string;
    leagueId: string;
    seasonId: string;
    leagueDayId: string;
    slotsPerSide: number;
    now: Date;
  },
) {
  const { matchId, leagueId, seasonId, leagueDayId, slotsPerSide, now } = params;
  const existing = tx.select().from(matchSlot).where(eq(matchSlot.matchId, matchId)).all();
  const byKey = new Map(existing.map((s) => [`${s.side}:${s.position}`, s]));

  for (const side of ["a", "b"] as const) {
    for (let pos = 1; pos <= slotsPerSide; pos += 1) {
      const key = `${side}:${pos}`;
      if (byKey.has(key)) {
        continue;
      }
      const [inserted] = tx
        .insert(matchSlot)
        .values({
          id: randomUUID(),
          matchId,
          leagueId,
          seasonId,
          leagueDayId,
          side,
          position: pos,
          playerId: null,
          status: "empty",
          isSub: false,
          droppedOutPlayerId: null,
          droppedOutAt: null,
          createdAt: now,
          updatedAt: now,
        })
        .returning()
        .all();
      if (inserted) {
        byKey.set(key, inserted);
      }
    }
  }
  return byKey;
}

type EnsuredSlotRow = {
  matchRow: typeof match.$inferSelect;
  slotRow: typeof matchSlot.$inferSelect;
};

function ensureSlotRowTx(
  tx: DbTx,
  params: {
    leagueRow: typeof league.$inferSelect;
    seasonRow: typeof season.$inferSelect;
    dayRow: typeof leagueDay.$inferSelect;
    target: SlotTarget;
    now: Date;
  },
): EnsuredSlotRow {
  const { leagueRow, seasonRow, dayRow, target, now } = params;
  const slotsPerSide = getSlotsPerSide(leagueRow.discipline);

  if (target.kind === "slot_id") {
    const [slotRow] = tx
      .select()
      .from(matchSlot)
      .where(
        and(
          eq(matchSlot.id, target.slotId),
          eq(matchSlot.leagueId, leagueRow.id),
          eq(matchSlot.seasonId, seasonRow.id),
          eq(matchSlot.leagueDayId, dayRow.id),
        ),
      )
      .limit(1)
      .all();
    if (!slotRow) {
      throw new AppError("NOT_FOUND", "Lineup slot not found.");
    }
    const [matchRow] = tx.select().from(match).where(eq(match.id, slotRow.matchId)).limit(1).all();
    if (!matchRow) {
      throw new AppError("NOT_FOUND", "Match not found for this Lineup slot.");
    }
    return { matchRow, slotRow };
  }

  if (target.kind === "team_line_slot") {
    if (leagueRow.format !== "team") {
      throw new AppError("VALIDATION", "Team Line targets are only valid for Team Leagues.");
    }
    const maxLines = leagueRow.teamLinesPerMatch ?? 1;
    if (target.lineNumber < 1 || target.lineNumber > maxLines) {
      throw new AppError(
        "VALIDATION",
        `Line ${target.lineNumber} exceeds the League's ${maxLines} Lines per Team Match.`,
      );
    }
    if (target.position < 1 || target.position > slotsPerSide) {
      throw new AppError("VALIDATION", "Invalid Lineup slot position for this discipline.");
    }

    const [tm] = tx
      .select()
      .from(teamMatch)
      .where(and(eq(teamMatch.id, target.teamMatchId), eq(teamMatch.leagueDayId, dayRow.id)))
      .limit(1)
      .all();
    if (!tm) {
      throw new AppError("NOT_FOUND", "Team Match not found on this League Day.");
    }

    let [matchRow] = tx
      .select()
      .from(match)
      .where(and(eq(match.teamMatchId, tm.id), eq(match.lineNumber, target.lineNumber)))
      .limit(1)
      .all();

    if (!matchRow) {
      const [inserted] = tx
        .insert(match)
        .values({
          id: randomUUID(),
          leagueId: leagueRow.id,
          seasonId: seasonRow.id,
          leagueDayId: dayRow.id,
          teamMatchId: tm.id,
          lineNumber: target.lineNumber,
          court: null,
          startTime: null,
          sortOrder: tm.sortOrder * 100 + target.lineNumber,
          createdAt: now,
          updatedAt: now,
        })
        .returning()
        .all();
      if (!inserted) {
        throw new AppError("INTERNAL", "Failed to initialize Match for Team Line.");
      }
      matchRow = inserted;
    }

    const slotMap = ensureSideSlotsTx(tx, {
      matchId: matchRow.id,
      leagueId: leagueRow.id,
      seasonId: seasonRow.id,
      leagueDayId: dayRow.id,
      slotsPerSide,
      now,
    });
    const slotRow = slotMap.get(`${target.side}:${target.position}`);
    if (!slotRow) {
      throw new AppError("INTERNAL", "Failed to initialize Lineup slot.");
    }
    return { matchRow, slotRow };
  }

  // pool_match_slot
  if (leagueRow.format !== "pool") {
    throw new AppError("VALIDATION", "Pool Match targets are only valid for Pool Leagues.");
  }
  if (target.position < 1 || target.position > slotsPerSide) {
    throw new AppError("VALIDATION", "Invalid Lineup slot position for this discipline.");
  }

  let matchRow: typeof match.$inferSelect | undefined;
  if (target.matchId) {
    [matchRow] = tx
      .select()
      .from(match)
      .where(and(eq(match.id, target.matchId), eq(match.leagueDayId, dayRow.id)))
      .limit(1)
      .all();
    if (!matchRow) {
      throw new AppError("NOT_FOUND", "Pool Match not found on this League Day.");
    }
  } else {
    const existingPoolMatches = tx
      .select()
      .from(match)
      .where(eq(match.leagueDayId, dayRow.id))
      .orderBy(asc(match.sortOrder), asc(match.createdAt))
      .all()
      .filter((m) => m.teamMatchId === null);

    if (existingPoolMatches.length === 0 && dayRow.courtSlots.length > 0) {
      dayRow.courtSlots.forEach((slot, idx) => {
        const [inserted] = tx
          .insert(match)
          .values({
            id: randomUUID(),
            leagueId: leagueRow.id,
            seasonId: seasonRow.id,
            leagueDayId: dayRow.id,
            teamMatchId: null,
            lineNumber: null,
            court: slot.court,
            startTime: slot.startTime,
            sortOrder: idx,
            createdAt: now,
            updatedAt: now,
          })
          .returning()
          .all();
        if (inserted) {
          ensureSideSlotsTx(tx, {
            matchId: inserted.id,
            leagueId: leagueRow.id,
            seasonId: seasonRow.id,
            leagueDayId: dayRow.id,
            slotsPerSide,
            now,
          });
          if (idx === target.sortOrder) {
            matchRow = inserted;
          }
        }
      });
    } else {
      matchRow = existingPoolMatches.find((m) => m.sortOrder === target.sortOrder);
    }

    if (!matchRow) {
      const [inserted] = tx
        .insert(match)
        .values({
          id: randomUUID(),
          leagueId: leagueRow.id,
          seasonId: seasonRow.id,
          leagueDayId: dayRow.id,
          teamMatchId: null,
          lineNumber: null,
          court: target.court,
          startTime: target.startTime,
          sortOrder: target.sortOrder,
          createdAt: now,
          updatedAt: now,
        })
        .returning()
        .all();
      if (!inserted) {
        throw new AppError("INTERNAL", "Failed to initialize Pool Match.");
      }
      matchRow = inserted;
    }
  }

  const slotMap = ensureSideSlotsTx(tx, {
    matchId: matchRow.id,
    leagueId: leagueRow.id,
    seasonId: seasonRow.id,
    leagueDayId: dayRow.id,
    slotsPerSide,
    now,
  });
  const slotRow = slotMap.get(`${target.side}:${target.position}`);
  if (!slotRow) {
    throw new AppError("INTERNAL", "Failed to initialize Pool Match slot.");
  }
  return { matchRow, slotRow };
}

type SubEnrollmentCheck =
  | { status: "none" }
  | { status: "approved"; userId: string }
  | { status: "blocked"; message: string };

function findSubEnrollment(
  db: Db | DbTx,
  seasonId: string,
  playerId: string,
): typeof subEnrollment.$inferSelect | undefined {
  return db
    .select()
    .from(subEnrollment)
    .where(and(eq(subEnrollment.seasonId, seasonId), eq(subEnrollment.playerId, playerId)))
    .limit(1)
    .all()[0];
}

function checkSubEnrollment(
  db: Db | DbTx,
  params: {
    leagueId: string;
    seasonId: string;
    playerId: string;
    playerName: string;
  },
): SubEnrollmentCheck {
  const enrollment = findSubEnrollment(db, params.seasonId, params.playerId);
  if (!enrollment) {
    return { status: "none" };
  }
  if (enrollment.status !== "approved") {
    return {
      status: "blocked",
      message: `${params.playerName} does not have approved Sub List eligibility for this Season.`,
    };
  }
  const [link] = db
    .select({ userId: playerLink.userId })
    .from(playerLink)
    .where(
      and(
        eq(playerLink.playerId, params.playerId),
        eq(playerLink.userId, enrollment.userId),
        eq(playerLink.leagueId, params.leagueId),
      ),
    )
    .limit(1)
    .all();
  if (!link) {
    return {
      status: "blocked",
      message: `${params.playerName}'s player account link is not active for this League.`,
    };
  }
  return { status: "approved", userId: link.userId };
}

function isInAppAlertsEnabled(db: Db | DbTx, userId: string): boolean {
  const profile = db
    .select({ notify: playerProfile.notify })
    .from(playerProfile)
    .where(eq(playerProfile.userId, userId))
    .limit(1)
    .all()[0];
  return profile?.notify ?? true;
}

function findLinkedSubAccountUserId(
  db: Db | DbTx,
  params: { leagueId: string; seasonId: string; playerId: string },
): string | null {
  const enrollment = findSubEnrollment(db, params.seasonId, params.playerId);
  const [link] = db
    .select({ userId: playerLink.userId })
    .from(playerLink)
    .where(
      enrollment
        ? and(
            eq(playerLink.playerId, params.playerId),
            eq(playerLink.userId, enrollment.userId),
            eq(playerLink.leagueId, params.leagueId),
          )
        : and(eq(playerLink.playerId, params.playerId), eq(playerLink.leagueId, params.leagueId)),
    )
    .limit(1)
    .all();
  return link?.userId ?? null;
}

function validateSubCandidateTx(
  tx: DbTx,
  params: {
    leagueRow: typeof league.$inferSelect;
    seasonRow: typeof season.$inferSelect;
    dayRow: typeof leagueDay.$inferSelect;
    subPlayerId: string;
  },
): typeof player.$inferSelect {
  const { leagueRow, seasonRow, dayRow, subPlayerId } = params;
  const [subPlayer] = tx
    .select()
    .from(player)
    .where(and(eq(player.id, subPlayerId), eq(player.leagueId, leagueRow.id)))
    .limit(1)
    .all();

  if (!subPlayer) {
    throw new AppError("NOT_FOUND", "Sub candidate not found in this League.");
  }
  if (!subPlayer.active) {
    throw new AppError("CONFLICT", `${subPlayer.name} is inactive and cannot be assigned.`);
  }

  const enrollment = checkSubEnrollment(tx, {
    leagueId: leagueRow.id,
    seasonId: seasonRow.id,
    playerId: subPlayer.id,
    playerName: subPlayer.name,
  });
  if (enrollment.status === "blocked") {
    throw new AppError("VALIDATION", enrollment.message);
  }

  const [alreadyScheduled] = tx
    .select({ id: matchSlot.id })
    .from(matchSlot)
    .where(and(eq(matchSlot.leagueDayId, dayRow.id), eq(matchSlot.playerId, subPlayer.id)))
    .limit(1)
    .all();
  if (alreadyScheduled) {
    throw new AppError(
      "CONFLICT",
      `${subPlayer.name} is already scheduled in a Match on this League Day.`,
    );
  }

  const [avRow] = tx
    .select({ response: availability.response })
    .from(availability)
    .where(and(eq(availability.leagueDayId, dayRow.id), eq(availability.playerId, subPlayer.id)))
    .limit(1)
    .all();
  if (avRow?.response === "no") {
    throw new AppError(
      "CONFLICT",
      `${subPlayer.name} responded No for this League Day and cannot fill a Sub spot.`,
    );
  }

  if (!subPlayer.isSubList && enrollment.status !== "approved") {
    if (leagueRow.format === "team") {
      const [enrolled] = tx
        .select({ playerId: teamMember.playerId })
        .from(teamMember)
        .where(and(eq(teamMember.seasonId, seasonRow.id), eq(teamMember.playerId, subPlayer.id)))
        .limit(1)
        .all();
      if (!enrolled) {
        throw new AppError(
          "VALIDATION",
          `${subPlayer.name} is not enrolled on a Team in this Season.`,
        );
      }
    } else {
      const [enrolled] = tx
        .select({ playerId: seasonPoolMember.playerId })
        .from(seasonPoolMember)
        .where(
          and(
            eq(seasonPoolMember.seasonId, seasonRow.id),
            eq(seasonPoolMember.playerId, subPlayer.id),
          ),
        )
        .limit(1)
        .all();
      if (!enrolled) {
        throw new AppError(
          "VALIDATION",
          `${subPlayer.name} is not enrolled in this Season's Player Pool.`,
        );
      }
    }
  }

  return subPlayer;
}

async function notifyAffectedMatchPlayers(
  db: Db,
  clock: Clock,
  notifications: NotificationTransport,
  params: {
    leagueRow: typeof league.$inferSelect;
    seasonRow: typeof season.$inferSelect;
    dayRow: typeof leagueDay.$inferSelect;
    matchRow: typeof match.$inferSelect;
    filledByPlayerId: string;
    includeFilledSub: boolean;
    baseURL: string;
  },
): Promise<number> {
  const { leagueRow, seasonRow, dayRow, matchRow, filledByPlayerId, includeFilledSub, baseURL } =
    params;

  if (dayRow.lineupStatus !== "published") {
    return 0;
  }

  const mSlots = db
    .select()
    .from(matchSlot)
    .where(eq(matchSlot.matchId, matchRow.id))
    .orderBy(asc(matchSlot.side), asc(matchSlot.position))
    .all();

  const pIds = Array.from(
    new Set(mSlots.map((s) => s.playerId).filter((id): id is string => Boolean(id))),
  );
  if (pIds.length === 0) {
    return 0;
  }

  const pRows = db.select().from(player).where(inArray(player.id, pIds)).all();
  const playerMap = new Map(pRows.map((p) => [p.id, p]));

  const teamMatchLabel = formatMatchTeamAndLineLabel(db, leagueRow, matchRow);

  const formattedDate = formatLeagueDayDate(dayRow.date, leagueRow.timezone);
  const subName = playerMap.get(filledByPlayerId)?.name ?? "A Sub";
  let notifiedCount = 0;

  for (const pid of pIds) {
    if (!includeFilledSub && pid === filledByPlayerId) {
      continue;
    }
    const targetPlayer = playerMap.get(pid);
    if (!targetPlayer) {
      continue;
    }
    const magicUrl = buildPlayerMagicUrl(targetPlayer.magicToken, baseURL);
    const isSubRecipient = pid === filledByPlayerId;
    const body = formatScheduledAssignmentBody({
      leagueRow,
      dayRow,
      m: matchRow,
      playerId: pid,
      matchSlots: mSlots,
      playerMap,
      teamMatchLabel,
      magicUrl,
      headline: isSubRecipient
        ? `You are confirmed as a Sub for ${leagueRow.name} on ${formattedDate}.`
        : `Lineup Changed for ${leagueRow.name} on ${formattedDate} (${subName} joined as Sub).`,
    });

    await dispatchPlayerNotification(db, clock, notifications, {
      leagueId: leagueRow.id,
      seasonId: seasonRow.id,
      leagueDayId: dayRow.id,
      targetPlayer,
      type: "lineup_changed",
      subject: isSubRecipient
        ? `[${leagueRow.name}] Sub Assignment Confirmed (${formattedDate})`
        : `[${leagueRow.name}] Lineup Changed for ${formattedDate}`,
      body,
      linkLabel: "View Lineup",
      linkUrl: magicUrl,
      metadata: {
        matchId: matchRow.id,
        subPlayerId: filledByPlayerId,
      },
    });
    notifiedCount += 1;
  }

  return notifiedCount;
}

export async function quickAddGuestSub(
  db: Db,
  clock: Clock,
  organizerId: string,
  leagueId: string,
  input: ParsedQuickAddGuestSubInput,
  baseURL = "http://localhost:3000",
): Promise<OrganizerPlayer> {
  await requireLeagueAccess(db, organizerId, leagueId);

  const now = clock.now();
  const id = randomUUID();
  const emailNormalized = normalizeEmail(input.email);
  const phoneNormalized = normalizePhoneKey(input.phone);
  const preferredChannel = deriveGuestPreferredChannel(input);
  const { token, tokenHash } = generateMagicToken();

  const created = db.transaction((tx) => {
    assertNoDuplicateContact(tx, leagueId, emailNormalized, phoneNormalized);

    const [inserted] = tx
      .insert(player)
      .values({
        id,
        leagueId,
        name: input.name,
        email: input.email ?? null,
        emailNormalized,
        phone: input.phone ?? null,
        phoneNormalized,
        preferredChannel,
        skillLabel: input.skillLabel ?? null,
        isSubList: true,
        isGuest: true,
        active: true,
        smsOptedOut: false,
        emailOptedOut: false,
        magicToken: token,
        magicTokenHash: tokenHash,
        magicTokenIssuedAt: now,
        magicTokenRevokedAt: null,
        createdAt: now,
        updatedAt: now,
      })
      .returning()
      .all();

    if (!inserted) {
      throw new AppError("INTERNAL", "Failed to create guest Sub.");
    }
    return inserted;
  });

  return toOrganizerPlayer(created, baseURL);
}

export async function assignSubToSlot(
  db: Db,
  clock: Clock,
  notifications: NotificationTransport,
  organizerId: string,
  leagueId: string,
  seasonId: string,
  leagueDayId: string,
  input: Omit<ParsedAssignSubToSlotInput, "leagueId" | "seasonId" | "leagueDayId">,
  baseURL = "http://localhost:3000",
): Promise<LeagueDayLineupDetail> {
  const leagueRow = await requireLeagueAccess(db, organizerId, leagueId);
  const { seasonRow, dayRow } = requireLeagueSeasonDay(db, leagueId, seasonId, leagueDayId);

  if (dayRow.status === "cancelled") {
    throw new AppError("CONFLICT", "Cannot assign a Sub on a cancelled League Day.");
  }

  const now = clock.now();
  const { matchRow, subPlayer } = db.transaction((tx) => {
    const { matchRow: ensuredMatch, slotRow } = ensureSlotRowTx(tx, {
      leagueRow,
      seasonRow,
      dayRow,
      target: input.slotTarget,
      now,
    });

    if (slotRow.status !== "empty" && slotRow.status !== "needs_sub") {
      throw new AppError("CONFLICT", "This Lineup slot is already filled.");
    }

    const candidate = validateSubCandidateTx(tx, {
      leagueRow,
      seasonRow,
      dayRow,
      subPlayerId: input.subPlayerId,
    });

    tx.update(subInvite)
      .set({
        status: "cancelled",
        cancelReason: "slot_filled",
        cancelledAt: now,
        updatedAt: now,
      })
      .where(and(eq(subInvite.matchSlotId, slotRow.id), eq(subInvite.status, "pending")))
      .run();

    if (leagueRow.format === "pool") {
      tx.delete(poolBye)
        .where(and(eq(poolBye.leagueDayId, dayRow.id), eq(poolBye.playerId, candidate.id)))
        .run();
    }

    tx.update(matchSlot)
      .set({
        playerId: candidate.id,
        status: "assigned",
        isSub: true,
        droppedOutPlayerId: null,
        droppedOutAt: null,
        updatedAt: now,
      })
      .where(eq(matchSlot.id, slotRow.id))
      .run();

    tx.update(leagueDay)
      .set({ lineupUpdatedAt: now, updatedAt: now })
      .where(eq(leagueDay.id, dayRow.id))
      .run();

    return { matchRow: ensuredMatch, subPlayer: candidate };
  });

  if (dayRow.lineupStatus === "published" && (input.notifyMatchPlayers || input.notifySub)) {
    if (input.notifyMatchPlayers) {
      await notifyAffectedMatchPlayers(db, clock, notifications, {
        leagueRow,
        seasonRow,
        dayRow,
        matchRow,
        filledByPlayerId: subPlayer.id,
        includeFilledSub: Boolean(input.notifySub),
        baseURL,
      });
    } else if (input.notifySub) {
      const magicUrl = buildPlayerMagicUrl(subPlayer.magicToken, baseURL);
      const formattedDate = formatLeagueDayDate(dayRow.date, leagueRow.timezone);
      const mSlots = db
        .select()
        .from(matchSlot)
        .where(eq(matchSlot.matchId, matchRow.id))
        .orderBy(asc(matchSlot.side), asc(matchSlot.position))
        .all();
      const pIds = mSlots.map((s) => s.playerId).filter((id): id is string => Boolean(id));
      const pRows =
        pIds.length > 0 ? db.select().from(player).where(inArray(player.id, pIds)).all() : [];
      const pMap = new Map(pRows.map((p) => [p.id, p]));
      const teamMatchLabel = formatMatchTeamAndLineLabel(db, leagueRow, matchRow);
      const body = formatScheduledAssignmentBody({
        leagueRow,
        dayRow,
        m: matchRow,
        playerId: subPlayer.id,
        matchSlots: mSlots,
        playerMap: pMap,
        teamMatchLabel,
        magicUrl,
        headline: `You are confirmed as a Sub for ${leagueRow.name} on ${formattedDate}.`,
      });
      await dispatchPlayerNotification(db, clock, notifications, {
        leagueId: leagueRow.id,
        seasonId: seasonRow.id,
        leagueDayId: dayRow.id,
        targetPlayer: subPlayer,
        type: "lineup_published",
        subject: `[${leagueRow.name}] Sub Assignment Confirmed (${formattedDate})`,
        body,
        linkLabel: "View Lineup",
        linkUrl: magicUrl,
        metadata: { matchId: matchRow.id, role: "sub" },
      });
    }
  }

  return getLeagueDayLineup(db, organizerId, leagueId, seasonId, leagueDayId);
}

function buildSubInviteUrl(token: string, baseURL: string): string {
  const normalizedBase = baseURL.replace(/\/+$/, "");
  return `${normalizedBase}${buildSubInvitePath(token)}`;
}

type TeamMatchLabelRef = {
  teamMatchLabel: string | null;
  lineLabel: string | null;
};

function formatMatchTeamAndLineLabel(
  db: Db,
  leagueRow: typeof league.$inferSelect,
  matchRow: typeof match.$inferSelect,
): string | null {
  const { teamMatchLabel, lineLabel } = resolveTeamMatchLabel(db, leagueRow, matchRow);
  if (!teamMatchLabel) {
    return null;
  }
  return lineLabel ? `${teamMatchLabel} · ${lineLabel}` : teamMatchLabel;
}

function resolveTeamMatchLabel(
  db: Db,
  leagueRow: typeof league.$inferSelect,
  matchRow: typeof match.$inferSelect,
): TeamMatchLabelRef {
  const lineLabel =
    matchRow.lineNumber !== null
      ? formatLineLabel(leagueRow.discipline, matchRow.lineNumber)
      : null;

  if (leagueRow.format !== "team" || !matchRow.teamMatchId) {
    return { teamMatchLabel: null, lineLabel };
  }
  const [tm] = db
    .select()
    .from(teamMatch)
    .where(eq(teamMatch.id, matchRow.teamMatchId))
    .limit(1)
    .all();
  if (!tm) {
    return { teamMatchLabel: null, lineLabel };
  }
  const tRows = db
    .select({ id: team.id, name: team.name })
    .from(team)
    .where(inArray(team.id, [tm.teamAId, tm.teamBId]))
    .all();
  const tMap = new Map(tRows.map((t) => [t.id, t.name]));
  return {
    teamMatchLabel: `${tMap.get(tm.teamAId) ?? "Team A"} vs ${tMap.get(tm.teamBId) ?? "Team B"}`,
    lineLabel,
  };
}

function getExpiredInviteMessage(reason: SubInviteExpiredReason): string {
  switch (reason) {
    case "superseded":
      return "This Sub invite was cancelled because another Sub was invited or assigned to this spot.";
    case "slot_filled":
      return "This open spot has already been filled.";
    case "organizer_cancelled":
      return "This Sub invite was cancelled by a League Organizer.";
    case "day_cancelled":
      return "This League Day has been cancelled.";
    case "player_inactive":
      return "Your Player profile in this League is currently inactive.";
    case "already_scheduled":
      return "You are already scheduled in another Match on this League Day.";
    case "day_passed":
      return "This League Day has already passed.";
    case "match_scored":
      return "This Match already has a recorded score.";
    case "not_enrolled":
      return "You are no longer enrolled in this Season's roster.";
    default:
      return "This Sub invite is no longer active.";
  }
}

async function dispatchOrganizerSubInviteAlerts(
  db: Db,
  clock: Clock,
  notifications: NotificationTransport,
  params: {
    leagueRow: typeof league.$inferSelect;
    dayRow: typeof leagueDay.$inferSelect;
    matchRow: typeof match.$inferSelect;
    candidatePlayer: typeof player.$inferSelect;
    decision: "accept" | "decline";
    baseURL: string;
  },
): Promise<number> {
  const { leagueRow, dayRow, matchRow, candidatePlayer, decision, baseURL } = params;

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

  if (organizers.length === 0) {
    return 0;
  }

  const formattedDate = formatLeagueDayDate(dayRow.date, leagueRow.timezone);
  const whenWhere = formatMatchSlotScheduleSummary(leagueRow, dayRow, matchRow);
  const { teamMatchLabel, lineLabel } = resolveTeamMatchLabel(db, leagueRow, matchRow);
  const matchContext = [teamMatchLabel, lineLabel, whenWhere].filter(Boolean).join(" · ");
  const normalizedBase = baseURL.replace(/\/+$/, "");
  const workspaceUrl = `${normalizedBase}/leagues/${leagueRow.id}/seasons/${dayRow.seasonId}/days/${dayRow.id}`;

  const notificationType = decision === "accept" ? "sub_invite_accepted" : "sub_invite_declined";
  const subject =
    decision === "accept"
      ? `[${leagueRow.name}] Sub Accepted: ${candidatePlayer.name} (${formattedDate})`
      : `[${leagueRow.name}] Sub Declined: ${candidatePlayer.name} (${formattedDate})`;
  const body =
    decision === "accept"
      ? [
          `${candidatePlayer.name} accepted your 1-to-1 Sub invite for ${formattedDate}.`,
          `Spot filled: ${matchContext}`,
          `Open Lineup Workspace: ${workspaceUrl}`,
        ].join("\n")
      : [
          `${candidatePlayer.name} declined your 1-to-1 Sub invite for ${formattedDate}.`,
          `The spot remains open: ${matchContext}`,
          `Invite another Sub in Lineup Workspace: ${workspaceUrl}`,
        ].join("\n");

  const now = clock.now();
  let sentCount = 0;

  for (const org of organizers) {
    const result = await notifications.send({
      to: org.email,
      channel: "email",
      type: notificationType,
      subject,
      body,
      links: [{ label: "Open Lineup Workspace", url: workspaceUrl }],
      metadata: {
        leagueId: leagueRow.id,
        seasonId: dayRow.seasonId,
        leagueDayId: dayRow.id,
        matchId: matchRow.id,
        subPlayerId: candidatePlayer.id,
        organizerUserId: org.userId,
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
        notificationType,
        channel: "email",
        recipient: org.email,
        status: result.status,
        providerMessageId: result.providerMessageId ?? null,
        error: result.error ?? null,
        triggerSource: "manual",
        createdAt: now,
      })
      .run();

    if (result.status === "sent") {
      sentCount += 1;
    }
  }

  return sentCount;
}

export async function sendSubInvite(
  db: Db,
  clock: Clock,
  notifications: NotificationTransport,
  organizerId: string,
  leagueId: string,
  seasonId: string,
  leagueDayId: string,
  input: Omit<ParsedSendSubInviteInput, "leagueId" | "seasonId" | "leagueDayId">,
  baseURL = "http://localhost:3000",
): Promise<SendSubInviteResult> {
  const leagueRow = await requireLeagueAccess(db, organizerId, leagueId);
  const { seasonRow, dayRow } = requireLeagueSeasonDay(db, leagueId, seasonId, leagueDayId);

  if (dayRow.status === "cancelled") {
    throw new AppError("CONFLICT", "Cannot send a Sub invite on a cancelled League Day.");
  }

  const now = clock.now();
  const inviteId = randomUUID();
  const { token, tokenHash } = generateInviteToken();

  const { matchRow, slotRow, candidate } = db.transaction((tx) => {
    const { matchRow: ensuredMatch, slotRow: ensuredSlot } = ensureSlotRowTx(tx, {
      leagueRow,
      seasonRow,
      dayRow,
      target: input.slotTarget,
      now,
    });

    if (ensuredSlot.status !== "empty" && ensuredSlot.status !== "needs_sub") {
      throw new AppError("CONFLICT", "This Lineup slot is already filled.");
    }

    const validCandidate = validateSubCandidateTx(tx, {
      leagueRow,
      seasonRow,
      dayRow,
      subPlayerId: input.subPlayerId,
    });

    const linkedUserId = findLinkedSubAccountUserId(tx, {
      leagueId: leagueRow.id,
      seasonId: seasonRow.id,
      playerId: validCandidate.id,
    });
    const inAppAllowed = linkedUserId ? isInAppAlertsEnabled(tx, linkedUserId) : false;
    if (!inAppAllowed && !hasPlayerReachableContact(validCandidate)) {
      throw new AppError(
        "VALIDATION",
        `${validCandidate.name} needs a phone number or email address to receive a 1-to-1 Sub invite.`,
      );
    }

    tx.update(subInvite)
      .set({
        status: "cancelled",
        cancelReason: "superseded",
        cancelledAt: now,
        updatedAt: now,
      })
      .where(and(eq(subInvite.matchSlotId, ensuredSlot.id), eq(subInvite.status, "pending")))
      .run();

    tx.insert(subInvite)
      .values({
        id: inviteId,
        leagueId: leagueRow.id,
        seasonId: seasonRow.id,
        leagueDayId: dayRow.id,
        matchId: ensuredMatch.id,
        matchSlotId: ensuredSlot.id,
        candidatePlayerId: validCandidate.id,
        invitedByUserId: organizerId,
        tokenHash,
        status: "pending",
        cancelReason: null,
        notifyMatchPlayersOnAccept: Boolean(input.notifyMatchPlayersOnAccept),
        respondedAt: null,
        cancelledAt: null,
        createdAt: now,
        updatedAt: now,
      })
      .run();

    return { matchRow: ensuredMatch, slotRow: ensuredSlot, candidate: validCandidate };
  });

  const invitePath = buildSubInvitePath(token);
  const inviteUrl = buildSubInviteUrl(token, baseURL);

  const mSlots = db
    .select()
    .from(matchSlot)
    .where(eq(matchSlot.matchId, matchRow.id))
    .orderBy(asc(matchSlot.side), asc(matchSlot.position))
    .all();

  const refIds = Array.from(
    new Set(mSlots.map((s) => s.playerId).filter((id): id is string => Boolean(id))),
  );
  const pRows =
    refIds.length > 0
      ? db
          .select({ id: player.id, name: player.name })
          .from(player)
          .where(inArray(player.id, refIds))
          .all()
      : [];
  const pNameMap = new Map(pRows.map((p) => [p.id, p.name]));

  const oppSide: MatchSide = slotRow.side === "a" ? "b" : "a";
  const partnerNames = mSlots
    .filter((s) => s.side === slotRow.side && s.id !== slotRow.id)
    .map((s) => (s.playerId ? (pNameMap.get(s.playerId) ?? "TBD") : "Open"));
  const opponentNames = mSlots
    .filter((s) => s.side === oppSide)
    .map((s) => (s.playerId ? (pNameMap.get(s.playerId) ?? "TBD") : "Open"));

  const formattedDate = formatLeagueDayDate(dayRow.date, leagueRow.timezone);
  const whenWhere = formatMatchSlotScheduleSummary(leagueRow, dayRow, matchRow);
  const { teamMatchLabel, lineLabel } = resolveTeamMatchLabel(db, leagueRow, matchRow);

  const bodyLines = [
    `Hi ${candidate.name}, you're invited to Sub for ${leagueRow.name}.`,
    `Date: ${formattedDate}`,
    `Venue: ${dayRow.venue}`,
    `Court & Time: ${whenWhere}`,
  ];
  if (teamMatchLabel || lineLabel) {
    bodyLines.push(`Match: ${[teamMatchLabel, lineLabel].filter(Boolean).join(" · ")}`);
  }
  if (leagueRow.discipline === "doubles" && partnerNames.length > 0) {
    bodyLines.push(`Partner: ${partnerNames.join(" & ")}`);
  }
  if (opponentNames.length > 0) {
    bodyLines.push(
      `${leagueRow.discipline === "doubles" ? "Opponents" : "Opponent"}: ${opponentNames.join(" & ")}`,
    );
  }
  bodyLines.push(`Tap to Accept or Decline: ${inviteUrl}`);

  const delivery = await dispatchPlayerNotification(db, clock, notifications, {
    leagueId: leagueRow.id,
    seasonId: seasonRow.id,
    leagueDayId: dayRow.id,
    targetPlayer: candidate,
    type: "sub_invite",
    subject: `[${leagueRow.name}] Sub Invite for ${formattedDate}`,
    body: bodyLines.join("\n"),
    linkLabel: "Accept or Decline Sub Invite",
    linkUrl: inviteUrl,
    metadata: {
      subInviteId: inviteId,
      matchId: matchRow.id,
      matchSlotId: slotRow.id,
    },
  });

  const lineup = await getLeagueDayLineup(db, organizerId, leagueId, seasonId, leagueDayId);

  return {
    lineup,
    inviteId,
    token,
    invitePath,
    inviteUrl,
    delivery,
  };
}

export async function cancelSubInvite(
  db: Db,
  clock: Clock,
  organizerId: string,
  leagueId: string,
  seasonId: string,
  leagueDayId: string,
  inviteId: string,
): Promise<LeagueDayLineupDetail> {
  await requireLeagueAccess(db, organizerId, leagueId);
  const { dayRow } = requireLeagueSeasonDay(db, leagueId, seasonId, leagueDayId);

  const now = clock.now();
  const [existing] = db
    .select()
    .from(subInvite)
    .where(and(eq(subInvite.id, inviteId), eq(subInvite.leagueDayId, dayRow.id)))
    .limit(1)
    .all();

  if (!existing) {
    throw new AppError("NOT_FOUND", "Sub invite not found.");
  }
  if (existing.status !== "pending") {
    throw new AppError("CONFLICT", "This Sub invite is no longer pending.");
  }

  db.update(subInvite)
    .set({
      status: "cancelled",
      cancelReason: "organizer_cancelled",
      cancelledAt: now,
      updatedAt: now,
    })
    .where(and(eq(subInvite.id, inviteId), eq(subInvite.status, "pending")))
    .run();

  return getLeagueDayLineup(db, organizerId, leagueId, seasonId, leagueDayId);
}

export async function getSubInviteByToken(
  db: Db,
  token: string,
  clock: Clock = systemClock,
): Promise<SubInviteView> {
  return getSubInviteByHash(db, hashToken(token), clock);
}

export async function getSubInviteByHash(
  db: Db,
  tokenHash: string,
  clock: Clock = systemClock,
): Promise<SubInviteView> {
  const [invite] = db
    .select()
    .from(subInvite)
    .where(eq(subInvite.tokenHash, tokenHash))
    .limit(1)
    .all();

  if (!invite) {
    return { status: "invalid" };
  }

  const [leagueRow] = db.select().from(league).where(eq(league.id, invite.leagueId)).limit(1).all();
  const [seasonRow] = db.select().from(season).where(eq(season.id, invite.seasonId)).limit(1).all();
  const [dayRow] = db
    .select()
    .from(leagueDay)
    .where(eq(leagueDay.id, invite.leagueDayId))
    .limit(1)
    .all();
  const [matchRow] = db.select().from(match).where(eq(match.id, invite.matchId)).limit(1).all();
  const [slotRow] = db
    .select()
    .from(matchSlot)
    .where(eq(matchSlot.id, invite.matchSlotId))
    .limit(1)
    .all();
  const [candidatePlayer] = db
    .select()
    .from(player)
    .where(eq(player.id, invite.candidatePlayerId))
    .limit(1)
    .all();

  if (!leagueRow || !seasonRow || !dayRow || !matchRow || !slotRow || !candidatePlayer) {
    return { status: "invalid" };
  }

  // Revoked/cancelled invites and deactivated candidates must never read live match participants.
  if (invite.status === "cancelled") {
    const reason: SubInviteExpiredReason = invite.cancelReason ?? "cancelled";
    return {
      status: "expired",
      reason,
      message: getExpiredInviteMessage(reason),
      summary: null,
    };
  }
  if (!candidatePlayer.active) {
    return {
      status: "expired",
      reason: "player_inactive",
      message: getExpiredInviteMessage("player_inactive"),
      summary: null,
    };
  }
  if (dayRow.status === "cancelled") {
    return {
      status: "expired",
      reason: "day_cancelled",
      message: getExpiredInviteMessage("day_cancelled"),
      summary: null,
    };
  }

  const enrollment = checkSubEnrollment(db, {
    leagueId: invite.leagueId,
    seasonId: invite.seasonId,
    playerId: candidatePlayer.id,
    playerName: candidatePlayer.name,
  });
  if (enrollment.status === "blocked") {
    return {
      status: "expired",
      reason: "not_enrolled",
      message: getExpiredInviteMessage("not_enrolled"),
      summary: null,
    };
  }

  const todayLocal = getLocalDateInTimezone(clock.now(), leagueRow.timezone);
  const [existingResult] = db
    .select({ matchId: matchResult.matchId })
    .from(matchResult)
    .where(eq(matchResult.matchId, matchRow.id))
    .limit(1)
    .all();

  const buildSummary = (): SubInviteMatchSummary => {
    const mSlots = db
      .select()
      .from(matchSlot)
      .where(eq(matchSlot.matchId, matchRow.id))
      .orderBy(asc(matchSlot.side), asc(matchSlot.position))
      .all();

    const refIds = Array.from(
      new Set(mSlots.map((s) => s.playerId).filter((id): id is string => Boolean(id))),
    );
    const publicPlayers =
      refIds.length > 0
        ? db
            .select({ id: player.id, name: player.name, skillLabel: player.skillLabel })
            .from(player)
            .where(inArray(player.id, refIds))
            .all()
        : [];
    const publicMap = new Map(publicPlayers.map((p) => [p.id, p]));

    const oppSide: MatchSide = slotRow.side === "a" ? "b" : "a";
    const toParticipant = (s: typeof matchSlot.$inferSelect): SubInvitePublicParticipant => {
      const p = s.playerId ? (publicMap.get(s.playerId) ?? null) : null;
      return {
        status: s.status,
        isSub: s.isSub,
        name: p?.name ?? null,
        skillLabel: p?.skillLabel ?? null,
      };
    };

    const partners = mSlots
      .filter((s) => s.side === slotRow.side && s.id !== slotRow.id)
      .map(toParticipant);
    const opponents = mSlots.filter((s) => s.side === oppSide).map(toParticipant);

    const tzAbbr = getTimezoneShortName(dayRow.date, leagueRow.timezone);
    const formattedTime = matchRow.startTime
      ? `${formatCourtTimeShort(dayRow.date, matchRow.startTime, leagueRow.timezone)} ${tzAbbr}`
      : null;
    const { teamMatchLabel, lineLabel } = resolveTeamMatchLabel(db, leagueRow, matchRow);

    return {
      leagueId: leagueRow.id,
      leagueName: leagueRow.name,
      discipline: leagueRow.discipline,
      format: leagueRow.format,
      genderCategory: leagueRow.genderCategory,
      seasonName: seasonRow.name,
      leagueDayId: dayRow.id,
      date: dayRow.date,
      formattedDate: formatLeagueDayDate(dayRow.date, leagueRow.timezone),
      timezoneAbbr: tzAbbr,
      venue: dayRow.venue,
      court: matchRow.court,
      startTime: matchRow.startTime,
      formattedTime,
      lineLabel,
      teamMatchLabel,
      side: slotRow.side,
      position: slotRow.position,
      candidateName: candidatePlayer.name,
      fee: feeForSubInvite(
        effectiveFeeFor(leagueRow, seasonRow),
        getSeasonFeeRole(db, leagueRow.format, seasonRow.id, candidatePlayer.id),
      ),
      partners,
      opponents,
    };
  };

  if (invite.status === "accepted") {
    return { status: "accepted", summary: buildSummary() };
  }
  if (invite.status === "declined") {
    return {
      status: "declined",
      summary: buildSummary(),
    };
  }
  if (dayRow.date < todayLocal) {
    return {
      status: "expired",
      reason: "day_passed",
      message: getExpiredInviteMessage("day_passed"),
      summary: dayRow.lineupStatus === "published" ? buildSummary() : null,
    };
  }
  if (existingResult) {
    return {
      status: "expired",
      reason: "match_scored",
      message: getExpiredInviteMessage("match_scored"),
      summary: dayRow.lineupStatus === "published" ? buildSummary() : null,
    };
  }
  if (
    enrollment.status !== "approved" &&
    !candidatePlayer.isSubList &&
    !isPlayerRosteredInSeason(db, leagueRow.format, seasonRow.id, candidatePlayer.id)
  ) {
    return {
      status: "expired",
      reason: "not_enrolled",
      message: getExpiredInviteMessage("not_enrolled"),
      summary: null,
    };
  }
  if (slotRow.status !== "empty" && slotRow.status !== "needs_sub") {
    return {
      status: "expired",
      reason: "slot_filled",
      message: getExpiredInviteMessage("slot_filled"),
      summary: dayRow.lineupStatus === "published" ? buildSummary() : null,
    };
  }

  const [scheduledElsewhere] = db
    .select({ id: matchSlot.id })
    .from(matchSlot)
    .where(and(eq(matchSlot.leagueDayId, dayRow.id), eq(matchSlot.playerId, candidatePlayer.id)))
    .limit(1)
    .all();
  if (scheduledElsewhere) {
    return {
      status: "expired",
      reason: "already_scheduled",
      message: getExpiredInviteMessage("already_scheduled"),
      summary: dayRow.lineupStatus === "published" ? buildSummary() : null,
    };
  }

  return { status: "pending", summary: buildSummary() };
}

export async function respondToSubInvite(
  db: Db,
  clock: Clock,
  notifications: NotificationTransport,
  input: RespondToSubInviteInput,
  baseURL = "http://localhost:3000",
): Promise<RespondToSubInviteResult> {
  return respondToSubInviteByHash(
    db,
    clock,
    notifications,
    { tokenHash: hashToken(input.token), decision: input.decision },
    baseURL,
  );
}

export async function respondToSubInviteByHash(
  db: Db,
  clock: Clock,
  notifications: NotificationTransport,
  input: { tokenHash: string; decision: SubInviteDecision },
  baseURL = "http://localhost:3000",
): Promise<RespondToSubInviteResult> {
  const tokenHash = input.tokenHash;
  const now = clock.now();

  const { inviteRow, leagueRow, seasonRow, dayRow, matchRow, candidatePlayer } = db.transaction(
    (tx) => {
      const [invite] = tx
        .select()
        .from(subInvite)
        .where(eq(subInvite.tokenHash, tokenHash))
        .limit(1)
        .all();

      if (!invite) {
        throw new AppError("NOT_FOUND", "This Sub invite link is invalid.");
      }
      if (invite.status === "accepted") {
        throw new AppError("CONFLICT", "You have already accepted this Sub invite.");
      }
      if (invite.status === "declined") {
        throw new AppError("CONFLICT", "You have already declined this Sub invite.");
      }
      if (invite.status === "cancelled") {
        throw new AppError("CONFLICT", getExpiredInviteMessage(invite.cancelReason ?? "cancelled"));
      }

      const [lRow] = tx.select().from(league).where(eq(league.id, invite.leagueId)).limit(1).all();
      const [sRow] = tx.select().from(season).where(eq(season.id, invite.seasonId)).limit(1).all();
      const [dRow] = tx
        .select()
        .from(leagueDay)
        .where(eq(leagueDay.id, invite.leagueDayId))
        .limit(1)
        .all();
      const [mRow] = tx.select().from(match).where(eq(match.id, invite.matchId)).limit(1).all();
      const [slRow] = tx
        .select()
        .from(matchSlot)
        .where(eq(matchSlot.id, invite.matchSlotId))
        .limit(1)
        .all();
      const [cand] = tx
        .select()
        .from(player)
        .where(eq(player.id, invite.candidatePlayerId))
        .limit(1)
        .all();

      if (!lRow || !sRow || !dRow || !mRow || !slRow || !cand) {
        throw new AppError("NOT_FOUND", "This Sub invite link is no longer valid.");
      }
      if (dRow.status === "cancelled") {
        throw new AppError("CONFLICT", getExpiredInviteMessage("day_cancelled"));
      }
      if (!cand.active) {
        throw new AppError("FORBIDDEN", getExpiredInviteMessage("player_inactive"));
      }
      const enrollment = checkSubEnrollment(tx, {
        leagueId: lRow.id,
        seasonId: sRow.id,
        playerId: cand.id,
        playerName: cand.name,
      });
      if (enrollment.status === "blocked") {
        throw new AppError("CONFLICT", getExpiredInviteMessage("not_enrolled"));
      }
      const todayLocal = getLocalDateInTimezone(now, lRow.timezone);
      if (dRow.date < todayLocal) {
        throw new AppError("CONFLICT", getExpiredInviteMessage("day_passed"));
      }
      const [scoredMatch] = tx
        .select({ matchId: matchResult.matchId })
        .from(matchResult)
        .where(eq(matchResult.matchId, mRow.id))
        .limit(1)
        .all();
      if (scoredMatch) {
        throw new AppError("CONFLICT", getExpiredInviteMessage("match_scored"));
      }
      if (
        enrollment.status !== "approved" &&
        !cand.isSubList &&
        !isPlayerRosteredInSeason(tx, lRow.format, sRow.id, cand.id)
      ) {
        throw new AppError("CONFLICT", getExpiredInviteMessage("not_enrolled"));
      }

      if (input.decision === "decline") {
        const [updatedInvite] = tx
          .update(subInvite)
          .set({
            status: "declined",
            respondedAt: now,
            updatedAt: now,
          })
          .where(and(eq(subInvite.id, invite.id), eq(subInvite.status, "pending")))
          .returning()
          .all();

        if (!updatedInvite) {
          throw new AppError("CONFLICT", "This Sub invite is no longer active.");
        }

        return {
          inviteRow: updatedInvite,
          leagueRow: lRow,
          seasonRow: sRow,
          dayRow: dRow,
          matchRow: mRow,
          candidatePlayer: cand,
        };
      }

      if (slRow.status !== "empty" && slRow.status !== "needs_sub") {
        throw new AppError("CONFLICT", getExpiredInviteMessage("slot_filled"));
      }

      const [alreadyScheduled] = tx
        .select({ id: matchSlot.id })
        .from(matchSlot)
        .where(and(eq(matchSlot.leagueDayId, dRow.id), eq(matchSlot.playerId, cand.id)))
        .limit(1)
        .all();
      if (alreadyScheduled) {
        throw new AppError("CONFLICT", getExpiredInviteMessage("already_scheduled"));
      }

      const [avRow] = tx
        .select({ response: availability.response })
        .from(availability)
        .where(and(eq(availability.leagueDayId, dRow.id), eq(availability.playerId, cand.id)))
        .limit(1)
        .all();
      if (avRow?.response === "no") {
        throw new AppError("CONFLICT", "You marked yourself unavailable (No) for this League Day.");
      }

      const [updatedInvite] = tx
        .update(subInvite)
        .set({
          status: "accepted",
          respondedAt: now,
          updatedAt: now,
        })
        .where(and(eq(subInvite.id, invite.id), eq(subInvite.status, "pending")))
        .returning()
        .all();

      if (!updatedInvite) {
        throw new AppError("CONFLICT", "This Sub invite is no longer active.");
      }

      const [updatedSlot] = tx
        .update(matchSlot)
        .set({
          playerId: cand.id,
          status: "assigned",
          isSub: true,
          droppedOutPlayerId: null,
          droppedOutAt: null,
          updatedAt: now,
        })
        .where(
          and(
            eq(matchSlot.id, slRow.id),
            or(eq(matchSlot.status, "empty"), eq(matchSlot.status, "needs_sub")),
          ),
        )
        .returning()
        .all();

      if (!updatedSlot) {
        throw new AppError("CONFLICT", getExpiredInviteMessage("slot_filled"));
      }

      if (lRow.format === "pool") {
        tx.delete(poolBye)
          .where(and(eq(poolBye.leagueDayId, dRow.id), eq(poolBye.playerId, cand.id)))
          .run();
      }

      tx.update(leagueDay)
        .set({ lineupUpdatedAt: now, updatedAt: now })
        .where(eq(leagueDay.id, dRow.id))
        .run();

      return {
        inviteRow: updatedInvite,
        leagueRow: lRow,
        seasonRow: sRow,
        dayRow: dRow,
        matchRow: mRow,
        candidatePlayer: cand,
      };
    },
  );

  const organizerAlertsSent = await dispatchOrganizerSubInviteAlerts(db, clock, notifications, {
    leagueRow,
    dayRow,
    matchRow,
    candidatePlayer,
    decision: input.decision,
    baseURL,
  });

  let matchPlayersNotified = 0;
  if (
    input.decision === "accept" &&
    inviteRow.notifyMatchPlayersOnAccept &&
    dayRow.lineupStatus === "published"
  ) {
    matchPlayersNotified = await notifyAffectedMatchPlayers(db, clock, notifications, {
      leagueRow,
      seasonRow,
      dayRow,
      matchRow,
      filledByPlayerId: candidatePlayer.id,
      includeFilledSub: false,
      baseURL,
    });
  }

  const view = await getSubInviteByHash(db, tokenHash, clock);

  return {
    status: input.decision === "accept" ? "accepted" : "declined",
    view,
    organizerAlertsSent,
    matchPlayersNotified,
  };
}
