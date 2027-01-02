import { countRegularRoster } from "./capacity.server.ts";
import { and, eq } from "drizzle-orm";
import type { Fee } from "#/features/leagues/fees.ts";
import { effectiveFeeFor } from "#/features/leagues/fees.ts";
import { requireLeagueAccess } from "#/features/leagues/leagues.server.ts";
import type { Db } from "#/server/db.ts";
import { AppError } from "#/server/errors.ts";
import type { LeagueDiscipline, LeagueFormat } from "#/server/schema.ts";
import { league, recruitment, season } from "#/server/schema.ts";
import type { RecruitmentEntryMode, UpdateRecruitmentSettingsInput } from "./recruitment.schema.ts";

type RecruitmentSettingsFields = Omit<UpdateRecruitmentSettingsInput, "leagueId" | "seasonId">;

export type RecruitmentListing = {
  seasonId: string;
  leagueId: string;
  leagueName: string;
  seasonName: string;
  location: string;
  schedule: string;
  level: string;
  capacity: number;
  subOpen: boolean;
  entry: RecruitmentEntryMode;
  remaining: number;
  format: LeagueFormat;
  discipline: LeagueDiscipline;
  /** The Season's effective Fee, shown to Players on the listing. */

  fee: Fee;
};

export type RecruitmentSettings = RecruitmentSettingsFields & {
  seasonId: string;
  leagueId: string;
  leagueName: string;
  seasonName: string;
  format: LeagueFormat;
  discipline: LeagueDiscipline;
  rosterCount: number;
  remaining: number;
  fee: Fee;
  /** False until an Organizer saves a recruitment row for this Season. */
  isConfigured: boolean;
};

type Tx = Parameters<Parameters<Db["transaction"]>[0]>[0];

function requireSeasonInLeague(
  db: Db | Tx,
  leagueId: string,
  seasonId: string,
): typeof season.$inferSelect {
  const found = db
    .select()
    .from(season)
    .where(and(eq(season.id, seasonId), eq(season.leagueId, leagueId)))
    .limit(1)
    .all()[0];

  if (!found) {
    throw new AppError("NOT_FOUND", "Season not found.");
  }
  return found;
}

// Only expose listing fields. Fee payment instructions can include private contact details.
export function getListing(db: Db, seasonId: string): RecruitmentListing | null {
  const row = db
    .select({ league, season, recruitment })
    .from(season)
    .innerJoin(league, eq(season.leagueId, league.id))
    .innerJoin(recruitment, eq(recruitment.seasonId, season.id))
    .where(and(eq(season.id, seasonId), eq(recruitment.listed, true)))
    .get();
  if (!row) {
    return null;
  }
  const { location, schedule, level, capacity, subOpen, entry } = row.recruitment;
  return {
    seasonId,
    leagueId: row.league.id,
    leagueName: row.league.name,
    seasonName: row.season.name,
    format: row.league.format,
    discipline: row.league.discipline,
    location,
    schedule,
    level,
    capacity,
    subOpen,
    entry,
    remaining: Math.max(0, capacity - countRegularRoster(db, seasonId)),
    fee: { ...effectiveFeeFor(row.league, row.season), paymentNote: null },
  };
}
export async function getRecruitmentSettings(
  db: Db,
  organizerId: string,
  leagueId: string,
  seasonId: string,
): Promise<RecruitmentSettings> {
  const leagueRow = await requireLeagueAccess(db, organizerId, leagueId);
  const seasonRow = requireSeasonInLeague(db, leagueId, seasonId);

  const row = db
    .select()
    .from(recruitment)
    .where(eq(recruitment.seasonId, seasonId))
    .limit(1)
    .all()[0];

  const rosterCount = countRegularRoster(db, seasonId);
  const fee = effectiveFeeFor(leagueRow, seasonRow);

  if (!row) {
    const capacity = Math.max(rosterCount, 8);
    return {
      seasonId,
      leagueId,
      leagueName: leagueRow.name,
      seasonName: seasonRow.name,
      format: leagueRow.format,
      discipline: leagueRow.discipline,
      listed: false,
      location: leagueRow.defaultVenue,
      schedule: "",
      level: "",
      capacity,
      subOpen: false,
      entry: "approval",
      rosterCount,
      remaining: Math.max(0, capacity - rosterCount),
      fee,
      isConfigured: false,
    };
  }

  const capacity = row.capacity;
  return {
    seasonId,
    leagueId,
    leagueName: leagueRow.name,
    seasonName: seasonRow.name,
    format: leagueRow.format,
    discipline: leagueRow.discipline,
    listed: row.listed,
    location: row.location,
    schedule: row.schedule,
    level: row.level,
    capacity,
    subOpen: row.subOpen,
    entry: row.entry,
    rosterCount,
    remaining: Math.max(0, capacity - rosterCount),
    fee,
    isConfigured: true,
  };
}

export async function updateRecruitmentSettings(
  db: Db,
  organizerId: string,
  leagueId: string,
  seasonId: string,
  input: RecruitmentSettingsFields,
): Promise<RecruitmentSettings> {
  const leagueRow = await requireLeagueAccess(db, organizerId, leagueId);

  return db.transaction(
    (tx) => {
      const seasonRow = requireSeasonInLeague(tx, leagueId, seasonId);
      const rosterCount = countRegularRoster(tx, seasonId);

      if (input.capacity < rosterCount) {
        throw new AppError(
          "VALIDATION",
          `Capacity cannot be less than the ${rosterCount} ${rosterCount === 1 ? "Player" : "Players"} already on the regular roster.`,
          "capacity",
        );
      }

      const values = {
        listed: input.listed,
        location: input.location.trim(),
        schedule: input.schedule.trim(),
        level: input.level.trim(),
        capacity: input.capacity,
        subOpen: input.subOpen,
        entry: input.entry,
      };

      tx.insert(recruitment)
        .values({
          seasonId,
          ...values,
        })
        .onConflictDoUpdate({
          target: recruitment.seasonId,
          set: values,
        })
        .run();

      return {
        seasonId,
        leagueId,
        leagueName: leagueRow.name,
        seasonName: seasonRow.name,
        format: leagueRow.format,
        discipline: leagueRow.discipline,
        ...values,
        rosterCount,
        remaining: Math.max(0, values.capacity - rosterCount),
        fee: effectiveFeeFor(leagueRow, seasonRow),
        isConfigured: true,
      };
    },
    { behavior: "immediate" },
  );
}

/**
 * Hides a Season's recruitment listing. Only the recruitment row changes;
 * existing Teams, Player Pools, and Sub List memberships are left untouched.
 */
export async function closeRecruitment(
  db: Db,
  organizerId: string,
  leagueId: string,
  seasonId: string,
): Promise<RecruitmentSettings> {
  await requireLeagueAccess(db, organizerId, leagueId);
  requireSeasonInLeague(db, leagueId, seasonId);

  db.update(recruitment)
    .set({ listed: false, subOpen: false })
    .where(eq(recruitment.seasonId, seasonId))
    .run();

  return getRecruitmentSettings(db, organizerId, leagueId, seasonId);
}
