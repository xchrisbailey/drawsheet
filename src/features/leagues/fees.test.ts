import { randomUUID } from "node:crypto";
import { afterEach, describe, expect, it } from "vite-plus/test";
import type { Fee } from "#/features/leagues/fees.ts";
import {
  formatCents,
  formatFee,
  formatSubPerPlayFee,
  NO_FEE,
  resolveEffectiveFee,
} from "#/features/leagues/fees.ts";
import type { LeagueInput } from "#/features/leagues/leagues.schema.ts";
import { toAppError } from "#/server/errors.ts";
import { league, leagueOrganizer } from "#/server/schema.ts";
import type { TestHarness } from "#/server/test-harness.ts";
import { createTestHarness } from "#/server/test-harness.ts";

function fee(overrides: Partial<Fee>): Fee {
  return { ...NO_FEE, ...overrides };
}

const baseLeague: LeagueInput = {
  name: "Tuesday Night Doubles",
  discipline: "doubles",
  format: "team",
  timezone: "America/New_York",
  defaultVenue: "Oakridge Tennis Center",
  defaultCourtSlots: [{ court: "Court 1", startTime: "18:30" }],
  teamLinesPerMatch: 3,
  teamStandingsMode: "team_match_wins",
  defaultAskDaysBefore: 5,
  defaultReminderDaysBefore: 2,
};

describe("League Fee application seam", () => {
  let harness: TestHarness | undefined;

  afterEach(() => {
    harness?.close();
    harness = undefined;
  });

  it("defaults to No Fee and round-trips each Fee kind through create, list and update", async () => {
    harness = createTestHarness({ now: "2026-04-10T14:00:00.000Z" });
    await harness.signUp({
      name: "Claire Vance",
      email: "claire@clubtennis.org",
      password: "topspin-lob-99",
    });

    const freeLeague = await harness.createLeague(baseLeague);
    expect(freeLeague.fee).toEqual(NO_FEE);

    const seasonLeague = await harness.createLeague({
      ...baseLeague,
      name: "Spring Season Fee League",
      fee: fee({
        kind: "season",
        amountCents: 12_000,
        subPerPlayCents: 1500,
        paymentNote: "Venmo @chris by week 2",
      }),
    });
    expect(seasonLeague.fee).toEqual({
      kind: "season",
      amountCents: 12_000,
      subPerPlayCents: 1500,
      paymentNote: "Venmo @chris by week 2",
    });

    const perPlayLeague = await harness.createLeague({
      ...baseLeague,
      name: "Per-Play Fee League",
      fee: fee({ kind: "per_play", amountCents: 1550, paymentNote: "Pay at the desk" }),
    });
    expect(perPlayLeague.fee).toEqual({
      kind: "per_play",
      amountCents: 1550,
      subPerPlayCents: null,
      paymentNote: "Pay at the desk",
    });

    const listed = await harness.listLeagues();
    expect(listed.find((leagueRow) => leagueRow.id === seasonLeague.id)?.fee).toEqual(
      seasonLeague.fee,
    );

    const updated = await harness.updateLeague(freeLeague.id, {
      ...baseLeague,
      name: freeLeague.name,
      fee: fee({ kind: "per_play", amountCents: 2000, paymentNote: "Cash each week" }),
    });
    expect(updated.fee).toEqual({
      kind: "per_play",
      amountCents: 2000,
      subPerPlayCents: null,
      paymentNote: "Cash each week",
    });
  });

  it("rejects invalid Fee combinations with field-specific errors", async () => {
    harness = createTestHarness({ now: "2026-04-10T14:00:00.000Z" });
    await harness.signUp({
      name: "Claire Vance",
      email: "claire@clubtennis.org",
      password: "topspin-lob-99",
    });

    const cases: Array<{ label: string; value: Fee; field: string }> = [
      {
        label: "a missing amount",
        value: fee({ kind: "season" }),
        field: "fee.amountCents",
      },
      {
        label: "a zero amount",
        value: fee({ kind: "season", amountCents: 0 }),
        field: "fee.amountCents",
      },
      {
        label: "a negative amount",
        value: fee({ kind: "per_play", amountCents: -500 }),
        field: "fee.amountCents",
      },
      {
        label: "fractional cents",
        value: fee({ kind: "season", amountCents: 1200.5 }),
        field: "fee.amountCents",
      },
      {
        label: "an amount over the cap",
        value: fee({ kind: "season", amountCents: 1_000_001 }),
        field: "fee.amountCents",
      },
      {
        label: "a Sub Per-Play Fee on a Per-Play Fee",
        value: fee({ kind: "per_play", amountCents: 1500, subPerPlayCents: 1000 }),
        field: "fee.subPerPlayCents",
      },
      {
        label: "a Sub Per-Play Fee on No Fee",
        value: fee({ kind: "none", subPerPlayCents: 1000 }),
        field: "fee.subPerPlayCents",
      },
      {
        label: "a payment note on No Fee",
        value: fee({ kind: "none", paymentNote: "Venmo @chris" }),
        field: "fee.paymentNote",
      },
      {
        label: "a payment note over 300 characters",
        value: fee({ kind: "season", amountCents: 1000, paymentNote: "x".repeat(301) }),
        field: "fee.paymentNote",
      },
    ];

    for (const testCase of cases) {
      await expect(
        harness.createLeague({ ...baseLeague, fee: testCase.value }),
        testCase.label,
      ).rejects.toSatisfy((err: unknown) => {
        const appError = toAppError(err);
        return appError.code === "VALIDATION" && appError.field === testCase.field;
      });
    }
  });

  it("clears amount, Sub Per-Play Fee and payment note when switched to No Fee", async () => {
    harness = createTestHarness({ now: "2026-04-10T14:00:00.000Z" });
    await harness.signUp({
      name: "Claire Vance",
      email: "claire@clubtennis.org",
      password: "topspin-lob-99",
    });

    const created = await harness.createLeague({
      ...baseLeague,
      fee: fee({
        kind: "season",
        amountCents: 9000,
        subPerPlayCents: 1200,
        paymentNote: "Pay by week 2",
      }),
    });

    const cleared = await harness.updateLeague(created.id, {
      ...baseLeague,
      fee: fee({ kind: "none" }),
    });
    expect(cleared.fee).toEqual(NO_FEE);

    const stored = await harness.getLeague(created.id);
    expect(stored.fee).toEqual(NO_FEE);
  });

  it("allows editing the Fee while a Season is running", async () => {
    harness = createTestHarness({ now: "2026-04-10T14:00:00.000Z" });
    await harness.signUp({
      name: "Claire Vance",
      email: "claire@clubtennis.org",
      password: "topspin-lob-99",
    });

    const created = await harness.createLeague({
      ...baseLeague,
      fee: fee({ kind: "season", amountCents: 9000 }),
    });
    await harness.createSeason(created.id, {
      name: "Spring 2026",
      startDate: "2026-04-07",
      endDate: "2026-05-26",
    });

    const updated = await harness.updateLeague(created.id, {
      ...baseLeague,
      fee: fee({ kind: "season", amountCents: 10_500, paymentNote: "Updated price" }),
    });
    expect(updated.fee).toEqual({
      kind: "season",
      amountCents: 10_500,
      subPerPlayCents: null,
      paymentNote: "Updated price",
    });
  });

  it("keeps the existing Fee when an update omits it", async () => {
    harness = createTestHarness({ now: "2026-04-10T14:00:00.000Z" });
    await harness.signUp({
      name: "Claire Vance",
      email: "claire@clubtennis.org",
      password: "topspin-lob-99",
    });

    const created = await harness.createLeague({
      ...baseLeague,
      fee: fee({ kind: "season", amountCents: 9000, paymentNote: "Pay by week 2" }),
    });

    const updated = await harness.updateLeague(created.id, {
      ...baseLeague,
      name: "Renamed Without Fee Change",
    });

    expect(updated.name).toBe("Renamed Without Fee Change");
    expect(updated.fee).toEqual(created.fee);
  });

  it("reads a League created before Fees existed as No Fee", async () => {
    harness = createTestHarness({ now: "2026-04-10T14:00:00.000Z" });
    const { organizer } = await harness.signUp({
      name: "Claire Vance",
      email: "claire@clubtennis.org",
      password: "topspin-lob-99",
    });

    const leagueId = randomUUID();
    const now = harness.clock.now();
    harness.db
      .insert(league)
      .values({
        id: leagueId,
        name: "Legacy League",
        discipline: "doubles",
        format: "team",
        timezone: "America/New_York",
        defaultVenue: "Oakridge Tennis Center",
        defaultCourtSlots: [{ court: "Court 1", startTime: "18:30" }],
        teamLinesPerMatch: 3,
        teamStandingsMode: "team_match_wins",
        defaultAskDaysBefore: 5,
        defaultReminderDaysBefore: 2,
        createdAt: now,
        updatedAt: now,
      })
      .run();
    harness.db
      .insert(leagueOrganizer)
      .values({ leagueId, userId: organizer.id, createdAt: now })
      .run();

    const detail = await harness.getLeague(leagueId);
    expect(detail.fee).toEqual(NO_FEE);
  });
});

describe("Fee display copy", () => {
  it("formats whole-dollar and cents amounts for each Fee kind", () => {
    expect(formatCents(1_000_000)).toBe("$10,000");
    expect(formatCents(1550)).toBe("$15.50");
    expect(formatCents(12_000)).toBe("$120");
    expect(formatFee(NO_FEE)).toBeNull();
    expect(formatFee(fee({ kind: "season", amountCents: 12_000 }))).toBe("$120 per Season");
    expect(formatFee(fee({ kind: "per_play", amountCents: 1550 }))).toBe(
      "$15.50 per League Day played",
    );
  });

  it("formats a Sub Per-Play Fee only for a Season Fee", () => {
    expect(
      formatSubPerPlayFee(fee({ kind: "season", amountCents: 12_000, subPerPlayCents: 1500 })),
    ).toBe("$15 per League Day for Subs");
    expect(formatSubPerPlayFee(fee({ kind: "season", amountCents: 12_000 }))).toBeNull();
    expect(
      formatSubPerPlayFee(fee({ kind: "per_play", amountCents: 1500, subPerPlayCents: 1000 })),
    ).toBeNull();
  });

  it("resolves a Season override over the League default", () => {
    const leagueFee = fee({ kind: "season", amountCents: 12_000 });
    const override = fee({ kind: "per_play", amountCents: 1500 });

    expect(resolveEffectiveFee(leagueFee, null)).toBe(leagueFee);
    expect(resolveEffectiveFee(leagueFee, override)).toBe(override);
  });
});
