import { and, eq } from "drizzle-orm";
import { afterEach, describe, expect, it } from "vite-plus/test";
import { toAppError } from "#/server/errors.ts";
import { leagueDay, match, matchSlot, seasonPoolMember, subEnrollment } from "#/server/schema.ts";
import type { TestHarness } from "#/server/test-harness.ts";
import { createTestHarness } from "#/server/test-harness.ts";
import { setPlayerAvailability } from "./availability.server.ts";
import { generateClaim, consumeClaim } from "./claims.server.ts";
import { getDashboard } from "./dashboard.server.ts";

const BASE_URL = "http://localhost:3000";

function tokenFromPath(claimPath: string): string {
  return new URLSearchParams(claimPath.split("#")[1]).get("claim") ?? "";
}

type SlotSeed = {
  playerId: string;
  isSub?: boolean;
};

async function seedDayMatch(
  harness: TestHarness,
  input: {
    leagueId: string;
    seasonId: string;
    dayId: string;
    matchId: string;
    date: string;
    venue?: string;
    dayStatus?: "scheduled" | "cancelled";
    lineupStatus?: "draft" | "published";
    sides: { a: Array<SlotSeed>; b: Array<SlotSeed> };
  },
) {
  const now = harness.clock.now();
  harness.db
    .insert(leagueDay)
    .values({
      id: input.dayId,
      seasonId: input.seasonId,
      leagueId: input.leagueId,
      date: input.date,
      venue: input.venue ?? "Oakridge Tennis Center",
      courtSlots: [{ court: "Court 1", startTime: "18:30" }],
      status: input.dayStatus ?? "scheduled",
      lineupStatus: input.lineupStatus ?? "published",
      createdAt: now,
      updatedAt: now,
    })
    .run();
  harness.db
    .insert(match)
    .values({
      id: input.matchId,
      leagueId: input.leagueId,
      seasonId: input.seasonId,
      leagueDayId: input.dayId,
      teamMatchId: null,
      lineNumber: null,
      court: "Court 1",
      startTime: "18:30",
      sortOrder: 0,
      createdAt: now,
      updatedAt: now,
    })
    .run();
  for (const side of ["a", "b"] as const) {
    input.sides[side].forEach((slot, position) => {
      harness.db
        .insert(matchSlot)
        .values({
          id: `${input.matchId}-${side}-${position}`,
          matchId: input.matchId,
          leagueId: input.leagueId,
          seasonId: input.seasonId,
          leagueDayId: input.dayId,
          side,
          position,
          playerId: slot.playerId,
          status: "assigned",
          isSub: slot.isSub ?? false,
          createdAt: now,
          updatedAt: now,
        })
        .run();
    });
  }
}

async function linkPlayer(
  harness: TestHarness,
  organizerId: string,
  leagueId: string,
  playerId: string,
  userId: string,
) {
  const claim = await generateClaim(harness.db, harness.clock, organizerId, leagueId, playerId);
  await consumeClaim(harness.db, harness.clock, userId, tokenFromPath(claim.claimPath));
}

async function createPoolLeague(harness: TestHarness, name: string, timezone: string) {
  const league = await harness.createLeague({
    name,
    discipline: "doubles",
    format: "pool",
    timezone,
    defaultVenue: "Oakridge Tennis Center",
    defaultCourtSlots: [{ court: "Court 1", startTime: "18:30" }],
    teamLinesPerMatch: null,
    teamStandingsMode: null,
    defaultAskDaysBefore: 5,
    defaultReminderDaysBefore: 2,
  });
  const season = await harness.createSeason(league.id, {
    name: "Spring 2026",
    startDate: "2026-05-01",
    endDate: "2026-06-30",
  });
  return { league, seasonId: season.season.id };
}

describe("player dashboard and account availability", () => {
  const harnesses: Array<TestHarness> = [];

  function makeHarness(now: string): TestHarness {
    const harness = createTestHarness({ now });
    harnesses.push(harness);
    return harness;
  }

  afterEach(() => {
    while (harnesses.length > 0) {
      harnesses.pop()?.close();
    }
  });

  it("returns empty discovery-ready data for a new player account", async () => {
    const harness = makeHarness("2026-05-05T02:30:00.000Z");
    const { account } = await harness.createVisitor().signUpPlayer({
      name: "New Player",
      email: "new.player@example.org",
      password: "topspin-lob-99",
      adultConfirmed: true,
    });

    const dashboard = await getDashboard(harness.db, harness.clock, account.id);
    expect(dashboard).toEqual({ memberships: [], matches: [], days: [] });
  });

  it("shows active memberships, timezone-correct published matches including subs and editable availability days without private tokens", async () => {
    // 2026-05-05T02:30Z is still 2026-05-04 in America/New_York and 2026-05-05 in Asia/Tokyo.
    const harness = makeHarness("2026-05-05T02:30:00.000Z");
    const { organizer } = await harness.signUp({
      name: "Claire Vance",
      email: "claire@clubtennis.org",
      password: "topspin-lob-99",
    });
    const first = await createPoolLeague(
      harness,
      "Riverside Long Name Tennis Association Wednesday Doubles",
      "America/New_York",
    );
    const second = await createPoolLeague(
      harness,
      "Tokyo Harbour Singles and Social Tennis Club",
      "Asia/Tokyo",
    );
    const { account } = await harness.createVisitor().signUpPlayer({
      name: "Riley Owner",
      email: "riley.owner@example.org",
      password: "baseline-volley-88",
      adultConfirmed: true,
    });
    const { account: otherAccount } = await harness.createVisitor().signUpPlayer({
      name: "Other Account",
      email: "other.account@example.org",
      password: "baseline-volley-88",
      adultConfirmed: true,
    });

    const owner = await harness.createPlayer(first.league.id, {
      name: "Riley Owner",
      email: "riley@example.org",
      phone: "555-201-0001",
      preferredChannel: "email",
    });
    const partner = await harness.createPlayer(first.league.id, {
      name: "Sam Partner",
      email: "sam@example.org",
      preferredChannel: "email",
    });
    const opponent = await harness.createPlayer(first.league.id, {
      name: "Alex Opponent",
      email: "alex@example.org",
      preferredChannel: "email",
    });
    const opponent2 = await harness.createPlayer(first.league.id, {
      name: "Jordan Opponent",
      email: "jordan@example.org",
      preferredChannel: "email",
    });
    await linkPlayer(harness, organizer.id, first.league.id, owner.id, account.id);
    const now = harness.clock.now();
    harness.db
      .insert(seasonPoolMember)
      .values({ seasonId: first.seasonId, playerId: owner.id, createdAt: now })
      .run();

    const subPlayer = await harness.createPlayer(second.league.id, {
      name: "Riley Sub",
      email: "riley.sub@example.org",
      preferredChannel: "email",
      isSubList: true,
    });
    await linkPlayer(harness, organizer.id, second.league.id, subPlayer.id, account.id);
    harness.db
      .insert(subEnrollment)
      .values({
        seasonId: second.seasonId,
        playerId: subPlayer.id,
        userId: account.id,
        status: "approved",
        updatedAt: now,
      })
      .run();

    await seedDayMatch(harness, {
      leagueId: first.league.id,
      seasonId: first.seasonId,
      dayId: "day-today",
      matchId: "match-today",
      date: "2026-05-04",
      sides: {
        a: [{ playerId: owner.id }, { playerId: partner.id }],
        b: [{ playerId: opponent.id }, { playerId: opponent2.id }],
      },
    });
    await seedDayMatch(harness, {
      leagueId: first.league.id,
      seasonId: first.seasonId,
      dayId: "day-future",
      matchId: "match-future",
      date: "2026-05-12",
      venue: "Northside Tennis Club",
      sides: {
        a: [{ playerId: owner.id }, { playerId: partner.id }],
        b: [{ playerId: opponent.id }, { playerId: opponent2.id }],
      },
    });
    await seedDayMatch(harness, {
      leagueId: first.league.id,
      seasonId: first.seasonId,
      dayId: "day-past",
      matchId: "match-past",
      date: "2026-05-03",
      sides: {
        a: [{ playerId: owner.id }],
        b: [{ playerId: opponent.id }],
      },
    });
    await seedDayMatch(harness, {
      leagueId: first.league.id,
      seasonId: first.seasonId,
      dayId: "day-cancelled",
      matchId: "match-cancelled",
      date: "2026-05-19",
      dayStatus: "cancelled",
      sides: {
        a: [{ playerId: owner.id }],
        b: [{ playerId: opponent.id }],
      },
    });
    await seedDayMatch(harness, {
      leagueId: first.league.id,
      seasonId: first.seasonId,
      dayId: "day-draft",
      matchId: "match-draft",
      date: "2026-05-13",
      lineupStatus: "draft",
      sides: {
        a: [{ playerId: owner.id }],
        b: [{ playerId: opponent.id }],
      },
    });
    const tokyoOpponent = await harness.createPlayer(second.league.id, {
      name: "Morgan Tokyo",
      email: "morgan.tokyo@example.org",
      preferredChannel: "email",
    });
    await seedDayMatch(harness, {
      leagueId: second.league.id,
      seasonId: second.seasonId,
      dayId: "day-tokyo",
      matchId: "match-tokyo",
      date: "2026-05-05",
      venue: "Tokyo Dome Courts",
      sides: {
        a: [{ playerId: subPlayer.id, isSub: true }],
        b: [{ playerId: tokyoOpponent.id }],
      },
    });

    const dashboard = await getDashboard(harness.db, harness.clock, account.id);
    expect(dashboard.memberships.map((row) => row.seasonId).sort()).toEqual(
      [first.seasonId, second.seasonId].sort(),
    );
    expect(dashboard.memberships.map((row) => row.leagueName)).toEqual(
      expect.arrayContaining([first.league.name, second.league.name]),
    );

    expect(dashboard.matches.map((row) => row.matchId)).toEqual([
      "match-today",
      "match-tokyo",
      "match-future",
    ]);
    const todayMatch = dashboard.matches[0];
    expect(todayMatch).toMatchObject({
      leagueName: first.league.name,
      seasonName: "Spring 2026",
      date: "2026-05-04",
      venue: "Oakridge Tennis Center",
      isSub: false,
    });
    expect(todayMatch?.details).toContain("Court 1 at 6:30 PM EDT");
    expect(todayMatch?.details).toContain("with Sam Partner");
    expect(todayMatch?.details).toContain("vs Alex Opponent & Jordan Opponent");
    expect(dashboard.matches[1]).toMatchObject({
      matchId: "match-tokyo",
      leagueName: second.league.name,
      date: "2026-05-05",
      venue: "Tokyo Dome Courts",
      isSub: true,
    });

    expect(dashboard.days).toEqual([
      {
        leagueDayId: "day-today",
        playerId: owner.id,
        leagueName: first.league.name,
        date: "2026-05-04",
        response: null,
      },
      {
        leagueDayId: "day-future",
        playerId: owner.id,
        leagueName: first.league.name,
        date: "2026-05-12",
        response: null,
      },
      {
        leagueDayId: "day-draft",
        playerId: owner.id,
        leagueName: first.league.name,
        date: "2026-05-13",
        response: null,
      },
    ]);

    const serialized = JSON.stringify(dashboard);
    for (const secret of [
      owner.magicToken ?? "",
      subPlayer.magicToken ?? "",
      organizer.email,
      "riley.owner@example.org",
      "riley@example.org",
      "555-201-0001",
      "shareToken",
      "magicToken",
    ]) {
      if (secret) {
        expect(serialized).not.toContain(secret);
      }
    }

    const saved = await setPlayerAvailability(
      harness.db,
      harness.clock,
      account.id,
      { playerId: owner.id, leagueDayId: "day-future", response: "yes" },
      { notifications: harness.notifications, baseURL: BASE_URL },
    );
    expect(saved.response).toBe("yes");
    const afterYes = await getDashboard(harness.db, harness.clock, account.id);
    expect(afterYes.days.find((day) => day.leagueDayId === "day-future")?.response).toBe("yes");

    const dropped = await setPlayerAvailability(
      harness.db,
      harness.clock,
      account.id,
      { playerId: owner.id, leagueDayId: "day-today", response: "no" },
      { notifications: harness.notifications, baseURL: BASE_URL },
    );
    expect(dropped.needsSubTriggered).toBe(true);
    expect(dropped.droppedOutSlotCount).toBe(1);
    expect(
      harness.notifications.messages.some(
        (message) => message.type === "dropout_alert" && message.to === organizer.email,
      ),
    ).toBe(true);
    const slotRow = harness.db
      .select()
      .from(matchSlot)
      .where(and(eq(matchSlot.matchId, "match-today"), eq(matchSlot.playerId, owner.id)))
      .get();
    expect(slotRow).toBeUndefined();
    const needsSub = harness.db
      .select()
      .from(matchSlot)
      .where(eq(matchSlot.id, "match-today-a-0"))
      .get();
    expect(needsSub?.status).toBe("needs_sub");

    const afterNo = await getDashboard(harness.db, harness.clock, account.id);
    expect(afterNo.days.find((day) => day.leagueDayId === "day-today")?.response).toBe("no");
    expect(afterNo.matches.map((row) => row.matchId)).toEqual(["match-tokyo", "match-future"]);

    await expect(
      setPlayerAvailability(harness.db, harness.clock, otherAccount.id, {
        playerId: owner.id,
        leagueDayId: "day-future",
        response: "yes",
      }),
    ).rejects.toSatisfy((error: unknown) => toAppError(error).code === "FORBIDDEN");

    await expect(
      setPlayerAvailability(harness.db, harness.clock, account.id, {
        playerId: subPlayer.id,
        leagueDayId: "day-tokyo",
        response: "yes",
      }),
    ).rejects.toSatisfy((error: unknown) => toAppError(error).code === "FORBIDDEN");

    await expect(
      setPlayerAvailability(harness.db, harness.clock, account.id, {
        playerId: owner.id,
        leagueDayId: "day-cancelled",
        response: "yes",
      }),
    ).rejects.toSatisfy((error: unknown) => toAppError(error).code === "CONFLICT");
  });
});
