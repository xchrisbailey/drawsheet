import { sql } from "drizzle-orm";
import {
  index,
  integer,
  primaryKey,
  real,
  sqliteTable,
  text,
  uniqueIndex,
} from "drizzle-orm/sqlite-core";
import { user } from "./auth-schema.ts";

export type LeagueDiscipline = "singles" | "doubles";
export type LeagueFormat = "team" | "pool";
export const GENDER_CATEGORIES = ["open", "mens", "womens", "mixed"] as const;
export type GenderCategory = (typeof GENDER_CATEGORIES)[number];
export const PLAYER_GENDERS = ["man", "woman", "not_set"] as const;
export type PlayerGender = (typeof PLAYER_GENDERS)[number];
export const FEE_KINDS = ["none", "season", "per_play"] as const;
export type FeeKind = (typeof FEE_KINDS)[number];
export type TeamStandingsMode = "team_match_wins" | "total_line_wins";
export type PlayerNotificationChannel = "sms" | "email" | "both";
export type LeagueDayStatus = "scheduled" | "cancelled" | "rescheduled";
export type LineupStatus = "draft" | "published";
export type MatchSlotStatus = "empty" | "assigned" | "needs_sub";
export type MatchSide = "a" | "b";
export type AvailabilityResponse = "yes" | "no" | "maybe";
export type SubInviteStatus = "pending" | "accepted" | "declined" | "cancelled";
export type SubInviteCancelReason =
  | "superseded"
  | "slot_filled"
  | "organizer_cancelled"
  | "day_cancelled";
export type NotificationDeliveryLogStatus = "queued" | "sent" | "failed" | "opted_out";
export type NotificationTriggerSource = "manual" | "scheduler";
export type MatchOutcome = "completed" | "walkover" | "incomplete";
export type MatchResultActorType = "organizer" | "player";
export type MatchResultAuditAction = "submitted" | "edited" | "locked" | "unlocked" | "cleared";

export type MatchSetScore = {
  sideAGames: number;
  sideBGames: number;
};

export type CourtSlot = {
  court: string;
  /** 24-hour local time in "HH:MM" format. */
  startTime: string;
};

export const league = sqliteTable("league", {
  id: text("id").primaryKey(),
  name: text("name").notNull(),
  discipline: text("discipline", { enum: ["singles", "doubles"] }).notNull(),
  format: text("format", { enum: ["team", "pool"] }).notNull(),
  genderCategory: text("gender_category", { enum: GENDER_CATEGORIES }).notNull().default("open"),
  timezone: text("timezone").notNull(),
  defaultVenue: text("default_venue").notNull(),
  defaultCourtSlots: text("default_court_slots", { mode: "json" })
    .$type<Array<CourtSlot>>()
    .notNull(),
  teamLinesPerMatch: integer("team_lines_per_match"),
  teamStandingsMode: text("team_standings_mode", {
    enum: ["team_match_wins", "total_line_wins"],
  }),
  defaultAskDaysBefore: integer("default_ask_days_before").notNull(),
  defaultReminderDaysBefore: integer("default_reminder_days_before").notNull(),
  feeKind: text("fee_kind", { enum: FEE_KINDS }).notNull().default("none"),
  feeAmountCents: integer("fee_amount_cents"),
  feeSubPerPlayCents: integer("fee_sub_per_play_cents"),
  feePaymentNote: text("fee_payment_note"),
  createdAt: integer("created_at", { mode: "timestamp_ms" }).notNull(),
  updatedAt: integer("updated_at", { mode: "timestamp_ms" }).notNull(),
});

export const leagueOrganizer = sqliteTable(
  "league_organizer",
  {
    leagueId: text("league_id")
      .notNull()
      .references(() => league.id, { onDelete: "cascade" }),
    userId: text("user_id")
      .notNull()
      .references(() => user.id, { onDelete: "cascade" }),
    createdAt: integer("created_at", { mode: "timestamp_ms" }).notNull(),
  },
  (table) => [
    primaryKey({ columns: [table.leagueId, table.userId] }),
    index("league_organizer_userId_idx").on(table.userId),
  ],
);

export const leagueInvite = sqliteTable(
  "league_invite",
  {
    id: text("id").primaryKey(),
    leagueId: text("league_id")
      .notNull()
      .references(() => league.id, { onDelete: "cascade" }),
    createdByUserId: text("created_by_user_id")
      .notNull()
      .references(() => user.id, { onDelete: "cascade" }),
    tokenHash: text("token_hash").notNull().unique(),
    expiresAt: integer("expires_at", { mode: "timestamp_ms" }).notNull(),
    acceptedAt: integer("accepted_at", { mode: "timestamp_ms" }),
    acceptedByUserId: text("accepted_by_user_id").references(() => user.id, {
      onDelete: "set null",
    }),
    revokedAt: integer("revoked_at", { mode: "timestamp_ms" }),
    createdAt: integer("created_at", { mode: "timestamp_ms" }).notNull(),
  },
  (table) => [index("league_invite_leagueId_idx").on(table.leagueId)],
);

export const organizerInvite = sqliteTable(
  "organizer_invite",
  {
    id: text("id").primaryKey(),
    tokenHash: text("token_hash").notNull().unique(),
    email: text("email"),
    note: text("note"),
    expiresAt: integer("expires_at", { mode: "timestamp_ms" }).notNull(),
    usedAt: integer("used_at", { mode: "timestamp_ms" }),
    usedByUserId: text("used_by_user_id").references(() => user.id, {
      onDelete: "set null",
    }),
    createdAt: integer("created_at", { mode: "timestamp_ms" }).notNull(),
  },
  (table) => [
    index("organizer_invite_usedByUserId_idx").on(table.usedByUserId),
    index("organizer_invite_email_idx").on(table.email),
  ],
);

export const player = sqliteTable(
  "player",
  {
    id: text("id").primaryKey(),
    leagueId: text("league_id")
      .notNull()
      .references(() => league.id, { onDelete: "cascade" }),
    name: text("name").notNull(),
    email: text("email"),
    emailNormalized: text("email_normalized"),
    phone: text("phone"),
    phoneNormalized: text("phone_normalized"),
    preferredChannel: text("preferred_channel", { enum: ["sms", "email", "both"] })
      .notNull()
      .default("email"),
    skillLabel: text("skill_label"),
    gender: text("gender", { enum: PLAYER_GENDERS }).notNull().default("not_set"),
    isSubList: integer("is_sub_list", { mode: "boolean" }).notNull().default(false),
    isGuest: integer("is_guest", { mode: "boolean" }).notNull().default(false),
    active: integer("active", { mode: "boolean" }).notNull().default(true),
    smsOptedOut: integer("sms_opted_out", { mode: "boolean" }).notNull().default(false),
    emailOptedOut: integer("email_opted_out", { mode: "boolean" }).notNull().default(false),
    magicToken: text("magic_token"),
    magicTokenHash: text("magic_token_hash"),
    magicTokenIssuedAt: integer("magic_token_issued_at", { mode: "timestamp_ms" }),
    magicTokenRevokedAt: integer("magic_token_revoked_at", { mode: "timestamp_ms" }),
    createdAt: integer("created_at", { mode: "timestamp_ms" }).notNull(),
    updatedAt: integer("updated_at", { mode: "timestamp_ms" }).notNull(),
  },
  (table) => [
    index("player_leagueId_idx").on(table.leagueId),
    uniqueIndex("player_league_email_idx").on(table.leagueId, table.emailNormalized),
    uniqueIndex("player_league_phone_idx").on(table.leagueId, table.phoneNormalized),
    uniqueIndex("player_magic_token_hash_idx").on(table.magicTokenHash),
    uniqueIndex("player_magic_token_idx").on(table.magicToken),
  ],
);

export const season = sqliteTable(
  "season",
  {
    id: text("id").primaryKey(),
    leagueId: text("league_id")
      .notNull()
      .references(() => league.id, { onDelete: "cascade" }),
    name: text("name").notNull(),
    startDate: text("start_date").notNull(),
    endDate: text("end_date").notNull(),
    shareToken: text("share_token").notNull(),
    shareTokenHash: text("share_token_hash").notNull(),
    rolledOverFromSeasonId: text("rolled_over_from_season_id"),
    // A null Fee kind means "use the League default"; every fee column moves together.
    feeKind: text("fee_kind", { enum: FEE_KINDS }),
    feeAmountCents: integer("fee_amount_cents"),
    feeSubPerPlayCents: integer("fee_sub_per_play_cents"),
    feePaymentNote: text("fee_payment_note"),
    createdAt: integer("created_at", { mode: "timestamp_ms" }).notNull(),
    updatedAt: integer("updated_at", { mode: "timestamp_ms" }).notNull(),
  },
  (table) => [
    index("season_leagueId_idx").on(table.leagueId),
    uniqueIndex("season_share_token_idx").on(table.shareToken),
    uniqueIndex("season_share_token_hash_idx").on(table.shareTokenHash),
  ],
);

export const leagueDay = sqliteTable(
  "league_day",
  {
    id: text("id").primaryKey(),
    seasonId: text("season_id")
      .notNull()
      .references(() => season.id, { onDelete: "cascade" }),
    leagueId: text("league_id")
      .notNull()
      .references(() => league.id, { onDelete: "cascade" }),
    date: text("date").notNull(),
    venue: text("venue").notNull(),
    courtSlots: text("court_slots", { mode: "json" }).$type<Array<CourtSlot>>().notNull(),
    status: text("status", { enum: ["scheduled", "cancelled", "rescheduled"] })
      .notNull()
      .default("scheduled"),
    rescheduledFromDate: text("rescheduled_from_date"),
    lineupStatus: text("lineup_status", { enum: ["draft", "published"] })
      .notNull()
      .default("draft"),
    lineupPublishedAt: integer("lineup_published_at", { mode: "timestamp_ms" }),
    lineupUpdatedAt: integer("lineup_updated_at", { mode: "timestamp_ms" }),
    notes: text("notes"),
    askSentAt: integer("ask_sent_at", { mode: "timestamp_ms" }),
    reminderSentAt: integer("reminder_sent_at", { mode: "timestamp_ms" }),
    autoAskDispatchedAt: integer("auto_ask_dispatched_at", { mode: "timestamp_ms" }),
    autoReminderDispatchedAt: integer("auto_reminder_dispatched_at", { mode: "timestamp_ms" }),
    createdAt: integer("created_at", { mode: "timestamp_ms" }).notNull(),
    updatedAt: integer("updated_at", { mode: "timestamp_ms" }).notNull(),
  },
  (table) => [
    index("league_day_seasonId_idx").on(table.seasonId),
    index("league_day_leagueId_idx").on(table.leagueId),
    uniqueIndex("league_day_season_date_idx").on(table.seasonId, table.date),
  ],
);

export const team = sqliteTable(
  "team",
  {
    id: text("id").primaryKey(),
    seasonId: text("season_id")
      .notNull()
      .references(() => season.id, { onDelete: "cascade" }),
    leagueId: text("league_id")
      .notNull()
      .references(() => league.id, { onDelete: "cascade" }),
    name: text("name").notNull(),
    nameNormalized: text("name_normalized").notNull(),
    createdAt: integer("created_at", { mode: "timestamp_ms" }).notNull(),
    updatedAt: integer("updated_at", { mode: "timestamp_ms" }).notNull(),
  },
  (table) => [
    index("team_seasonId_idx").on(table.seasonId),
    index("team_leagueId_idx").on(table.leagueId),
    uniqueIndex("team_season_name_idx").on(table.seasonId, table.nameNormalized),
  ],
);

export const teamMember = sqliteTable(
  "team_member",
  {
    seasonId: text("season_id")
      .notNull()
      .references(() => season.id, { onDelete: "cascade" }),
    teamId: text("team_id")
      .notNull()
      .references(() => team.id, { onDelete: "cascade" }),
    playerId: text("player_id")
      .notNull()
      .references(() => player.id, { onDelete: "cascade" }),
    createdAt: integer("created_at", { mode: "timestamp_ms" }).notNull(),
  },
  (table) => [
    primaryKey({ columns: [table.seasonId, table.playerId] }),
    index("team_member_teamId_idx").on(table.teamId),
    index("team_member_playerId_idx").on(table.playerId),
  ],
);

export const seasonPoolMember = sqliteTable(
  "season_pool_member",
  {
    seasonId: text("season_id")
      .notNull()
      .references(() => season.id, { onDelete: "cascade" }),
    playerId: text("player_id")
      .notNull()
      .references(() => player.id, { onDelete: "cascade" }),
    createdAt: integer("created_at", { mode: "timestamp_ms" }).notNull(),
  },
  (table) => [
    primaryKey({ columns: [table.seasonId, table.playerId] }),
    index("season_pool_member_playerId_idx").on(table.playerId),
  ],
);

export const seasonSubMember = sqliteTable(
  "season_sub_member",
  {
    seasonId: text("season_id")
      .notNull()
      .references(() => season.id, { onDelete: "cascade" }),
    playerId: text("player_id")
      .notNull()
      .references(() => player.id, { onDelete: "cascade" }),
    createdAt: integer("created_at", { mode: "timestamp_ms" }).notNull(),
  },
  (table) => [
    primaryKey({ columns: [table.seasonId, table.playerId] }),
    index("season_sub_member_playerId_idx").on(table.playerId),
  ],
);

export const teamMatch = sqliteTable(
  "team_match",
  {
    id: text("id").primaryKey(),
    seasonId: text("season_id")
      .notNull()
      .references(() => season.id, { onDelete: "cascade" }),
    leagueId: text("league_id")
      .notNull()
      .references(() => league.id, { onDelete: "cascade" }),
    leagueDayId: text("league_day_id")
      .notNull()
      .references(() => leagueDay.id, { onDelete: "cascade" }),
    teamAId: text("team_a_id")
      .notNull()
      .references(() => team.id, { onDelete: "cascade" }),
    teamBId: text("team_b_id")
      .notNull()
      .references(() => team.id, { onDelete: "cascade" }),
    sortOrder: integer("sort_order").notNull().default(0),
    createdAt: integer("created_at", { mode: "timestamp_ms" }).notNull(),
    updatedAt: integer("updated_at", { mode: "timestamp_ms" }).notNull(),
  },
  (table) => [
    index("team_match_seasonId_idx").on(table.seasonId),
    index("team_match_leagueDayId_idx").on(table.leagueDayId),
    index("team_match_teamAId_idx").on(table.teamAId),
    index("team_match_teamBId_idx").on(table.teamBId),
  ],
);

export const teamBye = sqliteTable(
  "team_bye",
  {
    id: text("id").primaryKey(),
    seasonId: text("season_id")
      .notNull()
      .references(() => season.id, { onDelete: "cascade" }),
    leagueId: text("league_id")
      .notNull()
      .references(() => league.id, { onDelete: "cascade" }),
    leagueDayId: text("league_day_id")
      .notNull()
      .references(() => leagueDay.id, { onDelete: "cascade" }),
    teamId: text("team_id")
      .notNull()
      .references(() => team.id, { onDelete: "cascade" }),
    createdAt: integer("created_at", { mode: "timestamp_ms" }).notNull(),
  },
  (table) => [
    index("team_bye_seasonId_idx").on(table.seasonId),
    index("team_bye_leagueDayId_idx").on(table.leagueDayId),
    uniqueIndex("team_bye_day_team_idx").on(table.leagueDayId, table.teamId),
  ],
);

export const availability = sqliteTable(
  "availability",
  {
    id: text("id").primaryKey(),
    leagueDayId: text("league_day_id")
      .notNull()
      .references(() => leagueDay.id, { onDelete: "cascade" }),
    seasonId: text("season_id")
      .notNull()
      .references(() => season.id, { onDelete: "cascade" }),
    leagueId: text("league_id")
      .notNull()
      .references(() => league.id, { onDelete: "cascade" }),
    playerId: text("player_id")
      .notNull()
      .references(() => player.id, { onDelete: "cascade" }),
    response: text("response", { enum: ["yes", "no", "maybe"] }).notNull(),
    respondedAt: integer("responded_at", { mode: "timestamp_ms" }).notNull(),
    updatedAt: integer("updated_at", { mode: "timestamp_ms" }).notNull(),
  },
  (table) => [
    uniqueIndex("availability_league_day_player_idx").on(table.leagueDayId, table.playerId),
    index("availability_seasonId_idx").on(table.seasonId),
    index("availability_playerId_idx").on(table.playerId),
  ],
);

export const match = sqliteTable(
  "match",
  {
    id: text("id").primaryKey(),
    leagueId: text("league_id")
      .notNull()
      .references(() => league.id, { onDelete: "cascade" }),
    seasonId: text("season_id")
      .notNull()
      .references(() => season.id, { onDelete: "cascade" }),
    leagueDayId: text("league_day_id")
      .notNull()
      .references(() => leagueDay.id, { onDelete: "cascade" }),
    teamMatchId: text("team_match_id").references(() => teamMatch.id, { onDelete: "cascade" }),
    lineNumber: integer("line_number"),
    court: text("court"),
    startTime: text("start_time"),
    sortOrder: integer("sort_order").notNull().default(0),
    createdAt: integer("created_at", { mode: "timestamp_ms" }).notNull(),
    updatedAt: integer("updated_at", { mode: "timestamp_ms" }).notNull(),
  },
  (table) => [
    index("match_leagueDayId_idx").on(table.leagueDayId),
    index("match_teamMatchId_idx").on(table.teamMatchId),
    index("match_seasonId_idx").on(table.seasonId),
  ],
);

export const matchSlot = sqliteTable(
  "match_slot",
  {
    id: text("id").primaryKey(),
    matchId: text("match_id")
      .notNull()
      .references(() => match.id, { onDelete: "cascade" }),
    leagueId: text("league_id")
      .notNull()
      .references(() => league.id, { onDelete: "cascade" }),
    seasonId: text("season_id")
      .notNull()
      .references(() => season.id, { onDelete: "cascade" }),
    leagueDayId: text("league_day_id")
      .notNull()
      .references(() => leagueDay.id, { onDelete: "cascade" }),
    side: text("side", { enum: ["a", "b"] }).notNull(),
    position: integer("position").notNull(),
    playerId: text("player_id").references(() => player.id, { onDelete: "set null" }),
    status: text("status", { enum: ["empty", "assigned", "needs_sub"] })
      .notNull()
      .default("empty"),
    isSub: integer("is_sub", { mode: "boolean" }).notNull().default(false),
    droppedOutPlayerId: text("dropped_out_player_id").references(() => player.id, {
      onDelete: "set null",
    }),
    droppedOutAt: integer("dropped_out_at", { mode: "timestamp_ms" }),
    createdAt: integer("created_at", { mode: "timestamp_ms" }).notNull(),
    updatedAt: integer("updated_at", { mode: "timestamp_ms" }).notNull(),
  },
  (table) => [
    uniqueIndex("match_slot_match_side_pos_idx").on(table.matchId, table.side, table.position),
    index("match_slot_leagueDayId_idx").on(table.leagueDayId),
    index("match_slot_playerId_idx").on(table.playerId),
  ],
);

export const poolBye = sqliteTable(
  "pool_bye",
  {
    id: text("id").primaryKey(),
    leagueId: text("league_id")
      .notNull()
      .references(() => league.id, { onDelete: "cascade" }),
    seasonId: text("season_id")
      .notNull()
      .references(() => season.id, { onDelete: "cascade" }),
    leagueDayId: text("league_day_id")
      .notNull()
      .references(() => leagueDay.id, { onDelete: "cascade" }),
    playerId: text("player_id")
      .notNull()
      .references(() => player.id, { onDelete: "cascade" }),
    createdAt: integer("created_at", { mode: "timestamp_ms" }).notNull(),
  },
  (table) => [
    uniqueIndex("pool_bye_day_player_idx").on(table.leagueDayId, table.playerId),
    index("pool_bye_seasonId_idx").on(table.seasonId),
  ],
);

export const subInvite = sqliteTable(
  "sub_invite",
  {
    id: text("id").primaryKey(),
    leagueId: text("league_id")
      .notNull()
      .references(() => league.id, { onDelete: "cascade" }),
    seasonId: text("season_id")
      .notNull()
      .references(() => season.id, { onDelete: "cascade" }),
    leagueDayId: text("league_day_id")
      .notNull()
      .references(() => leagueDay.id, { onDelete: "cascade" }),
    matchId: text("match_id")
      .notNull()
      .references(() => match.id, { onDelete: "cascade" }),
    matchSlotId: text("match_slot_id")
      .notNull()
      .references(() => matchSlot.id, { onDelete: "cascade" }),
    candidatePlayerId: text("candidate_player_id")
      .notNull()
      .references(() => player.id, { onDelete: "cascade" }),
    invitedByUserId: text("invited_by_user_id")
      .notNull()
      .references(() => user.id, { onDelete: "cascade" }),
    tokenHash: text("token_hash").notNull().unique(),
    status: text("status", { enum: ["pending", "accepted", "declined", "cancelled"] })
      .notNull()
      .default("pending"),
    cancelReason: text("cancel_reason", {
      enum: ["superseded", "slot_filled", "organizer_cancelled", "day_cancelled"],
    }),
    notifyMatchPlayersOnAccept: integer("notify_match_players_on_accept", { mode: "boolean" })
      .notNull()
      .default(false),
    respondedAt: integer("responded_at", { mode: "timestamp_ms" }),
    cancelledAt: integer("cancelled_at", { mode: "timestamp_ms" }),
    createdAt: integer("created_at", { mode: "timestamp_ms" }).notNull(),
    updatedAt: integer("updated_at", { mode: "timestamp_ms" }).notNull(),
  },
  (table) => [
    index("sub_invite_leagueDayId_idx").on(table.leagueDayId),
    index("sub_invite_matchSlotId_idx").on(table.matchSlotId),
    index("sub_invite_candidatePlayerId_idx").on(table.candidatePlayerId),
    uniqueIndex("sub_invite_slot_pending_idx")
      .on(table.matchSlotId)
      .where(sql`${table.status} = 'pending'`),
  ],
);

export const notificationDelivery = sqliteTable(
  "notification_delivery",
  {
    id: text("id").primaryKey(),
    leagueId: text("league_id")
      .notNull()
      .references(() => league.id, { onDelete: "cascade" }),
    seasonId: text("season_id").references(() => season.id, { onDelete: "cascade" }),
    leagueDayId: text("league_day_id").references(() => leagueDay.id, { onDelete: "cascade" }),
    playerId: text("player_id").references(() => player.id, { onDelete: "cascade" }),
    organizerUserId: text("organizer_user_id").references(() => user.id, { onDelete: "cascade" }),
    notificationType: text("notification_type").notNull(),
    channel: text("channel", { enum: ["sms", "email"] }).notNull(),
    recipient: text("recipient").notNull(),
    status: text("status", { enum: ["queued", "sent", "failed", "opted_out"] }).notNull(),
    providerMessageId: text("provider_message_id"),
    error: text("error"),
    triggerSource: text("trigger_source", { enum: ["manual", "scheduler"] })
      .notNull()
      .default("manual"),
    createdAt: integer("created_at", { mode: "timestamp_ms" }).notNull(),
  },
  (table) => [
    index("notification_delivery_leagueDayId_idx").on(table.leagueDayId),
    index("notification_delivery_playerId_idx").on(table.playerId),
    index("notification_delivery_organizerUserId_idx").on(table.organizerUserId),
    index("notification_delivery_leagueId_idx").on(table.leagueId),
  ],
);

export const matchResult = sqliteTable(
  "match_result",
  {
    id: text("id").primaryKey(),
    matchId: text("match_id")
      .notNull()
      .unique()
      .references(() => match.id, { onDelete: "cascade" }),
    leagueId: text("league_id")
      .notNull()
      .references(() => league.id, { onDelete: "cascade" }),
    seasonId: text("season_id")
      .notNull()
      .references(() => season.id, { onDelete: "cascade" }),
    leagueDayId: text("league_day_id")
      .notNull()
      .references(() => leagueDay.id, { onDelete: "cascade" }),
    outcome: text("outcome", { enum: ["completed", "walkover", "incomplete"] }).notNull(),
    winnerSide: text("winner_side", { enum: ["a", "b"] }),
    sets: text("sets", { mode: "json" }).$type<Array<MatchSetScore>>().notNull(),
    notes: text("notes"),
    isLocked: integer("is_locked", { mode: "boolean" }).notNull().default(false),
    lockedByUserId: text("locked_by_user_id").references(() => user.id, { onDelete: "set null" }),
    lockedAt: integer("locked_at", { mode: "timestamp_ms" }),
    submittedByType: text("submitted_by_type", { enum: ["organizer", "player"] }).notNull(),
    submittedByUserId: text("submitted_by_user_id").references(() => user.id, {
      onDelete: "set null",
    }),
    submittedByPlayerId: text("submitted_by_player_id").references(() => player.id, {
      onDelete: "set null",
    }),
    submittedByName: text("submitted_by_name").notNull(),
    submittedAt: integer("submitted_at", { mode: "timestamp_ms" }).notNull(),
    updatedByType: text("updated_by_type", { enum: ["organizer", "player"] }).notNull(),
    updatedByUserId: text("updated_by_user_id").references(() => user.id, {
      onDelete: "set null",
    }),
    updatedByPlayerId: text("updated_by_player_id").references(() => player.id, {
      onDelete: "set null",
    }),
    updatedByName: text("updated_by_name").notNull(),
    updatedAt: integer("updated_at", { mode: "timestamp_ms" }).notNull(),
    createdAt: integer("created_at", { mode: "timestamp_ms" }).notNull(),
  },
  (table) => [
    index("match_result_seasonId_idx").on(table.seasonId),
    index("match_result_leagueDayId_idx").on(table.leagueDayId),
    index("match_result_leagueId_idx").on(table.leagueId),
  ],
);

export const matchResultAudit = sqliteTable(
  "match_result_audit",
  {
    id: text("id").primaryKey(),
    matchId: text("match_id")
      .notNull()
      .references(() => match.id, { onDelete: "cascade" }),
    seasonId: text("season_id")
      .notNull()
      .references(() => season.id, { onDelete: "cascade" }),
    action: text("action", {
      enum: ["submitted", "edited", "locked", "unlocked", "cleared"],
    }).notNull(),
    outcome: text("outcome", { enum: ["completed", "walkover", "incomplete"] }),
    winnerSide: text("winner_side", { enum: ["a", "b"] }),
    sets: text("sets", { mode: "json" }).$type<Array<MatchSetScore>>().notNull(),
    notes: text("notes"),
    actorType: text("actor_type", { enum: ["organizer", "player"] }).notNull(),
    actorUserId: text("actor_user_id").references(() => user.id, { onDelete: "set null" }),
    actorPlayerId: text("actor_player_id").references(() => player.id, { onDelete: "set null" }),
    actorName: text("actor_name").notNull(),
    createdAt: integer("created_at", { mode: "timestamp_ms" }).notNull(),
  },
  (table) => [
    index("match_result_audit_matchId_idx").on(table.matchId),
    index("match_result_audit_seasonId_idx").on(table.seasonId),
  ],
);

export const recruitment = sqliteTable("recruitment", {
  seasonId: text("season_id")
    .primaryKey()
    .references(() => season.id, { onDelete: "cascade" }),
  listed: integer("listed", { mode: "boolean" }).notNull().default(false),
  location: text("location").notNull(),
  schedule: text("schedule").notNull(),
  level: text("level").notNull(),
  capacity: integer("capacity").notNull(),
  subOpen: integer("sub_open", { mode: "boolean" }).notNull().default(false),
  entry: text("entry", { enum: ["instant", "approval"] })
    .notNull()
    .default("approval"),
});

const owner = () =>
  text("user_id")
    .notNull()
    .references(() => user.id, { onDelete: "cascade" });
const seasonRef = () =>
  text("season_id")
    .notNull()
    .references(() => season.id, { onDelete: "cascade" });
const playerRef = () =>
  text("player_id")
    .notNull()
    .references(() => player.id, { onDelete: "cascade" });
const stamp = (name: string) => integer(name, { mode: "timestamp_ms" }).notNull();
const flag = (name: string) => integer(name, { mode: "boolean" }).notNull().default(false);
export const playerProfile = sqliteTable("player_profile", {
  userId: owner().primaryKey(),
  displayName: text("display_name").notNull(),
  photo: text("photo"),
  location: text("location").notNull().default(""),
  radius: integer("radius"),
  timezone: text("timezone").notNull().default("UTC"),
  availability: text("availability").notNull().default(""),
  preferences: text("preferences", { mode: "json" }).$type<Array<string>>().notNull().default([]),
  ntrp: real("ntrp"),
  utr: real("utr"),
  regular: flag("regular"),
  sub: flag("sub"),
  discoverable: flag("discoverable"),
  paused: flag("paused"),
  unavailable: flag("unavailable"),
  notify: integer("notify", { mode: "boolean" }).notNull().default(true),
});
export const playerLink = sqliteTable(
  "player_link",
  {
    playerId: playerRef().primaryKey(),
    userId: owner(),
    leagueId: text("league_id")
      .notNull()
      .references(() => league.id, { onDelete: "cascade" }),
  },
  (t) => [
    uniqueIndex("player_link_account_league").on(t.userId, t.leagueId),
    index("player_link_leagueId_idx").on(t.leagueId),
  ],
);
export const playerClaim = sqliteTable("player_claim", {
  playerId: playerRef().primaryKey(),
  tokenHash: text("token_hash").notNull().unique(),
  expiresAt: stamp("expires_at"),
});
export const application = sqliteTable(
  "application",
  {
    seasonId: seasonRef(),
    userId: owner(),
    status: text("status", {
      enum: ["pending", "waitlisted", "joined", "rejected", "withdrawn"],
    }).notNull(),
    updatedAt: stamp("updated_at"),
  },
  (t) => [
    primaryKey({ columns: [t.seasonId, t.userId] }),
    index("application_userId_idx").on(t.userId),
  ],
);
export const subEnrollment = sqliteTable(
  "sub_enrollment",
  {
    seasonId: seasonRef(),
    playerId: playerRef(),
    userId: owner(),
    status: text("status", { enum: ["pending", "approved", "rejected", "withdrawn"] }).notNull(),
    updatedAt: stamp("updated_at"),
  },
  (t) => [
    primaryKey({ columns: [t.seasonId, t.playerId] }),
    index("sub_enrollment_userId_idx").on(t.userId),
  ],
);
export const recruitmentInvite = sqliteTable(
  "recruitment_invite",
  {
    id: text("id").primaryKey(),
    seasonId: seasonRef(),
    userId: owner(),
    kind: text("kind", { enum: ["regular", "sub"] }).notNull(),
    status: text("status", { enum: ["pending", "accepted", "declined", "expired", "revoked"] })
      .notNull()
      .default("pending"),
    expiresAt: stamp("expires_at"),
    createdAt: stamp("created_at"),
  },
  (t) => [
    uniqueIndex("one_pending_invite")
      .on(t.userId, t.seasonId, t.kind)
      .where(sql`${t.status} = 'pending'`),
    index("recruitment_invite_seasonId_idx").on(t.seasonId),
  ],
);
