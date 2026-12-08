import {
  index,
  integer,
  primaryKey,
  sqliteTable,
  text,
  uniqueIndex,
} from "drizzle-orm/sqlite-core";
import { user } from "./auth-schema.ts";

export type LeagueDiscipline = "singles" | "doubles";
export type LeagueFormat = "team" | "pool";
export type TeamStandingsMode = "team_match_wins" | "total_line_wins";
export type PlayerNotificationChannel = "sms" | "email" | "both";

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
    isSubList: integer("is_sub_list", { mode: "boolean" }).notNull().default(false),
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
