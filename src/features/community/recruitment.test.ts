import { afterEach, describe, expect, it } from "vite-plus/test";
import type { Fee } from "#/features/leagues/fees.ts";
import { AppError, toAppError, zodValidator } from "#/server/errors.ts";
import type { TestHarness } from "#/server/test-harness.ts";
import { createTestHarness } from "#/server/test-harness.ts";
import type { UpdateRecruitmentSettingsInput } from "./recruitment.schema.ts";
import { updateRecruitmentSettingsSchema } from "./recruitment.schema.ts";
import {
  closeRecruitment,
  getListing,
  getRecruitmentSettings,
  updateRecruitmentSettings,
} from "./recruitment.server.ts";

const validateUpdate = zodValidator(updateRecruitmentSettingsSchema);

async function setupLeagueAndSeason(
  harness: TestHarness,
  options?: {
    format?: "team" | "pool";
    seasonFee?: Fee;
    leagueFee?: Fee;
  },
) {
  const { organizer } = await harness.signUp({
    name: "Claire Vance",
    email: "claire@clubtennis.org",
    password: "topspin-lob-99",
  });
  const format = options?.format ?? "team";
  const league = await harness.createLeague({
    name: "Thursday Night Doubles",
    discipline: "doubles",
    format,
    timezone: "America/New_York",
    defaultVenue: "Oakridge Tennis Center",
    defaultCourtSlots: [
      { court: "Court 1", startTime: "18:30" },
      { court: "Court 2", startTime: "19:45" },
    ],
    teamLinesPerMatch: format === "team" ? 2 : null,
    teamStandingsMode: format === "team" ? "team_match_wins" : null,
    defaultAskDaysBefore: 5,
    defaultReminderDaysBefore: 2,
    fee: options?.leagueFee,
  });
  const season = await harness.createSeason(league.id, {
    name: "Spring 2026",
    startDate: "2026-05-05",
    endDate: "2026-05-26",
    fee: options?.seasonFee,
  });
  return { organizer, league, seasonId: season.season.id, seasonDetail: season };
}

async function createPlayer(
  harness: TestHarness,
  leagueId: string,
  name: string,
  options?: { isSubList?: boolean },
) {
  return harness.createPlayer(leagueId, {
    name,
    email: `${name.toLowerCase().replaceAll(/\s+/g, ".")}@example.com`,
    preferredChannel: "email",
    skillLabel: "4.0",
    isSubList: options?.isSubList ?? false,
  });
}

async function saveRecruitment(
  harness: TestHarness,
  organizerId: string,
  input: UpdateRecruitmentSettingsInput,
) {
  const parsed = validateUpdate(input);
  const { leagueId, seasonId, ...fields } = parsed;
  return updateRecruitmentSettings(harness.db, organizerId, leagueId, seasonId, fields);
}

describe("recruitment configuration & listing visibility", () => {
  let harness: TestHarness | undefined;

  afterEach(() => {
    harness?.close();
    harness = undefined;
  });

  it("keeps existing Seasons unlisted by default, counts existing and live roster capacity, and closes recruitment without touching memberships", async () => {
    harness = createTestHarness({ now: "2026-04-10T14:00:00.000Z" });
    const { organizer, league, seasonId } = await setupLeagueAndSeason(harness);

    // Existing Season has no recruitment row and stays unlisted.
    expect(getListing(harness.db, seasonId)).toBeNull();
    const initialSettings = await getRecruitmentSettings(
      harness.db,
      organizer.id,
      league.id,
      seasonId,
    );
    expect(initialSettings).toMatchObject({
      listed: false,
      entry: "approval",
      subOpen: false,
      rosterCount: 0,
      remaining: 8,
      isConfigured: false,
      format: "team",
      discipline: "doubles",
    });

    // Another Organizer cannot read or change this Season's recruitment settings.
    const outsider = await harness.createVisitor().signUp({
      name: "Sam Outsider",
      email: "sam@otherclub.org",
      password: "slice-backhand-22",
    });
    await expect(
      getRecruitmentSettings(harness.db, outsider.organizer.id, league.id, seasonId),
    ).rejects.toSatisfy((err: unknown) => toAppError(err).code === "FORBIDDEN");
    await expect(
      updateRecruitmentSettings(harness.db, outsider.organizer.id, league.id, seasonId, {
        listed: true,
        location: "Hijacked Courts",
        schedule: "Mondays",
        level: "4.5",
        capacity: 8,
        subOpen: true,
        entry: "instant",
      }),
    ).rejects.toSatisfy((err: unknown) => toAppError(err).code === "FORBIDDEN");

    // Seed two regular Team Players and one Sub List Player; Sub List never uses capacity.
    const team = await harness.createTeam(league.id, seasonId, "Alpha");
    const aria = await createPlayer(harness, league.id, "Aria Alpha");
    const bea = await createPlayer(harness, league.id, "Bea Beta");
    await harness.assignPlayerToTeam(league.id, seasonId, team.id, aria.id);
    await harness.assignPlayerToTeam(league.id, seasonId, team.id, bea.id);
    const sub = await createPlayer(harness, league.id, "Sue Sub", { isSubList: true });
    await harness.enrollSeasonSubPlayers(league.id, seasonId, [sub.id]);

    // Capacity counts pre-existing regular roster Players, not Sub List Players.
    const published = await updateRecruitmentSettings(
      harness.db,
      organizer.id,
      league.id,
      seasonId,
      {
        listed: true,
        location: "Oakridge Tennis Center",
        schedule: "Tuesdays 6:30–8:30 PM",
        level: "3.5–4.5 NTRP (self-reported)",
        capacity: 4,
        subOpen: true,
        entry: "instant",
      },
    );
    expect(published).toMatchObject({
      listed: true,
      capacity: 4,
      rosterCount: 2,
      remaining: 2,
      subOpen: true,
      entry: "instant",
      isConfigured: true,
    });

    const listing = getListing(harness.db, seasonId);
    expect(listing).toMatchObject({
      seasonId,
      leagueId: league.id,
      leagueName: "Thursday Night Doubles",
      seasonName: "Spring 2026",
      location: "Oakridge Tennis Center",
      schedule: "Tuesdays 6:30–8:30 PM",
      level: "3.5–4.5 NTRP (self-reported)",
      capacity: 4,
      subOpen: true,
      entry: "instant",
      remaining: 2,
      format: "team",
      discipline: "doubles",
    });
    expect(listing?.fee).toEqual({
      kind: "none",
      amountCents: null,
      subPerPlayCents: null,
      paymentNote: null,
    });
    // Safe listing carries no roster PII.
    const serialized = JSON.stringify(listing);
    expect(serialized).not.toContain("Aria");
    expect(serialized).not.toContain("aria.alpha@example.com");
    expect(serialized).not.toContain("Sue Sub");

    // Remaining places follow live active regular roster membership.
    const cleo = await createPlayer(harness, league.id, "Cleo Gamma");
    await harness.assignPlayerToTeam(league.id, seasonId, team.id, cleo.id);
    expect(getListing(harness.db, seasonId)?.remaining).toBe(1);

    await harness.setPlayerActive(league.id, cleo.id, false);
    expect(getListing(harness.db, seasonId)?.remaining).toBe(2);

    // Capacity cannot be set below the existing regular roster.
    await expect(
      saveRecruitment(harness, organizer.id, {
        leagueId: league.id,
        seasonId,
        listed: true,
        location: "Oakridge Tennis Center",
        schedule: "Tuesdays 6:30–8:30 PM",
        level: "3.5–4.5 NTRP (self-reported)",
        capacity: 1,
        subOpen: true,
        entry: "instant",
      }),
    ).rejects.toSatisfy(
      (err: unknown) =>
        err instanceof AppError && err.code === "VALIDATION" && err.field === "capacity",
    );

    // Updating settings and switching to approval keeps a single upserted row.
    const updated = await saveRecruitment(harness, organizer.id, {
      leagueId: league.id,
      seasonId,
      listed: true,
      location: "Oakridge Indoor Courts",
      schedule: "Wednesdays 7:00–9:00 PM",
      level: "4.0–4.5 NTRP",
      capacity: 5,
      subOpen: false,
      entry: "approval",
    });
    expect(updated).toMatchObject({
      listed: true,
      location: "Oakridge Indoor Courts",
      schedule: "Wednesdays 7:00–9:00 PM",
      level: "4.0–4.5 NTRP",
      capacity: 5,
      subOpen: false,
      entry: "approval",
      rosterCount: 2,
      remaining: 3,
    });
    expect(getListing(harness.db, seasonId)).toMatchObject({
      location: "Oakridge Indoor Courts",
      entry: "approval",
      subOpen: false,
      remaining: 3,
    });

    // A brand-new Season in the same League remains unlisted by default.
    const secondSeason = await harness.createSeason(league.id, {
      name: "Fall 2026",
      startDate: "2026-09-01",
      endDate: "2026-09-29",
    });
    expect(getListing(harness.db, secondSeason.season.id)).toBeNull();

    // Closing recruitment hides the listing and leaves Teams, roster, and Sub List unchanged.
    const beforeClose = await harness.getSeasonDetail(league.id, seasonId);
    const closed = await closeRecruitment(harness.db, organizer.id, league.id, seasonId);
    expect(closed).toMatchObject({
      listed: false,
      isConfigured: true,
      location: "Oakridge Indoor Courts",
      capacity: 5,
      rosterCount: 2,
    });
    expect(getListing(harness.db, seasonId)).toBeNull();
    const afterClose = await harness.getSeasonDetail(league.id, seasonId);
    expect(
      afterClose.teams.map((t) => ({
        id: t.id,
        members: t.members.map((m) => m.id).toSorted(),
      })),
    ).toEqual(
      beforeClose.teams.map((t) => ({
        id: t.id,
        members: t.members.map((m) => m.id).toSorted(),
      })),
    );
    expect(afterClose.subListPlayers.map((p) => p.id)).toEqual(
      beforeClose.subListPlayers.map((p) => p.id),
    );
    await expect(
      getRecruitmentSettings(harness.db, organizer.id, league.id, seasonId),
    ).resolves.toMatchObject({
      listed: false,
    });
  });

  it("publishes Pool Seasons with effective Fees, approval/instant entry choice, and live roster capacity", async () => {
    harness = createTestHarness({ now: "2026-04-10T14:00:00.000Z" });
    const { organizer, league, seasonId } = await setupLeagueAndSeason(harness, {
      format: "pool",
      leagueFee: {
        kind: "season",
        amountCents: 15_000,
        subPerPlayCents: 2000,
        paymentNote: "Pay Organizer before week one",
      },
      seasonFee: {
        kind: "per_play",
        amountCents: 2500,
        subPerPlayCents: null,
        paymentNote: "Cash on court",
      },
    });

    const p1 = await createPlayer(harness, league.id, "Pia One");
    await harness.enrollPoolPlayers(league.id, seasonId, [p1.id]);
    const sub = await createPlayer(harness, league.id, "Parker Sub", { isSubList: true });
    await harness.enrollSeasonSubPlayers(league.id, seasonId, [sub.id]);

    const settings = await saveRecruitment(harness, organizer.id, {
      leagueId: league.id,
      seasonId,
      listed: true,
      location: "Riverside Courts",
      schedule: "Mondays 6:30 PM",
      level: "3.0–3.5 NTRP",
      capacity: 3,
      subOpen: false,
      entry: "approval",
    });
    expect(settings).toMatchObject({
      format: "pool",
      rosterCount: 1,
      remaining: 2,
      entry: "approval",
      subOpen: false,
    });

    const listing = getListing(harness.db, seasonId);
    expect(listing).toMatchObject({
      format: "pool",
      discipline: "doubles",
      capacity: 3,
      remaining: 2,
      entry: "approval",
      subOpen: false,
    });
    // Effective Fee honours the Season override over the League default.
    expect(listing?.fee).toEqual({
      kind: "per_play",
      amountCents: 2500,
      subPerPlayCents: null,
      paymentNote: null,
    });

    const p2 = await createPlayer(harness, league.id, "Pete Two");
    await harness.enrollPoolPlayers(league.id, seasonId, [p2.id]);
    expect(getListing(harness.db, seasonId)?.remaining).toBe(1);

    // Validation rejects blank listing copy and out-of-range capacity.
    expect(
      updateRecruitmentSettingsSchema.safeParse({
        leagueId: league.id,
        seasonId,
        listed: true,
        location: "  ",
        schedule: "Mondays",
        level: "3.5",
        capacity: 3,
        subOpen: false,
        entry: "approval",
      }).success,
    ).toBe(false);
    expect(
      updateRecruitmentSettingsSchema.safeParse({
        leagueId: league.id,
        seasonId,
        listed: true,
        location: "Riverside Courts",
        schedule: "Mondays",
        level: "3.5",
        capacity: 0,
        subOpen: false,
        entry: "approval",
      }).success,
    ).toBe(false);
  });
});
