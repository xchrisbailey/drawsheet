import { afterEach, describe, expect, it } from "vite-plus/test";
import type { Fee } from "#/features/leagues/fees.ts";
import { NO_FEE } from "#/features/leagues/fees.ts";
import type { LeagueInput } from "#/features/leagues/leagues.schema.ts";
import type { TestHarness } from "#/server/test-harness.ts";
import { createTestHarness } from "#/server/test-harness.ts";

function fee(overrides: Partial<Fee>): Fee {
  return { ...NO_FEE, ...overrides };
}

async function signUpOrganizer(harness: TestHarness) {
  await harness.signUp({
    name: "Claire Vance",
    email: "claire@clubtennis.org",
    password: "topspin-lob-99",
  });
}

function teamLeagueInput(overrides: Partial<LeagueInput>): LeagueInput {
  return {
    name: "Wednesday Team Doubles",
    discipline: "doubles",
    format: "team",
    timezone: "America/New_York",
    defaultVenue: "Oakridge Tennis Center",
    defaultCourtSlots: [
      { court: "Court 1", startTime: "18:30" },
      { court: "Court 2", startTime: "19:45" },
    ],
    teamLinesPerMatch: 2,
    teamStandingsMode: "team_match_wins",
    defaultAskDaysBefore: 5,
    defaultReminderDaysBefore: 2,
    ...overrides,
  };
}

function toLeagueInput(leagueRow: LeagueInput & { id: string }): LeagueInput {
  const { id: _id, ...input } = leagueRow;
  return input;
}

describe("Player portal shows the Fee that applies to the Player", () => {
  let harness: TestHarness | undefined;

  afterEach(() => {
    harness?.close();
    harness = undefined;
  });

  it("shows a rostered Team Player the Season Fee and a Sub the Sub Per-Play Fee", async () => {
    harness = createTestHarness({ now: "2026-04-10T14:00:00.000Z" });
    await signUpOrganizer(harness);

    const paymentNote = "Venmo @chris by week 2";
    const league = await harness.createLeague(
      teamLeagueInput({
        fee: fee({
          kind: "season",
          amountCents: 12_000,
          subPerPlayCents: 1500,
          paymentNote,
        }),
      }),
    );
    const season = await harness.createSeason(league.id, {
      name: "Spring 2026",
      startDate: "2026-05-06",
      endDate: "2026-05-27",
    });
    const team = await harness.createTeam(league.id, season.season.id, "Alpha");
    const rostered = await harness.createPlayer(league.id, {
      name: "Riley Rostered",
      email: "riley@example.com",
      preferredChannel: "email",
    });
    await harness.assignPlayerToTeam(league.id, season.season.id, team.id, rostered.id);
    const sub = await harness.createPlayer(league.id, {
      name: "Sam Sub",
      email: "sam@example.com",
      preferredChannel: "email",
      isSubList: true,
    });

    const anon = harness.createVisitor();
    const rosteredPortal = await anon.getPlayerPortalByToken(rostered.magicToken!);
    const subPortal = await anon.getPlayerPortalByToken(sub.magicToken!);
    if (rosteredPortal.status !== "valid" || subPortal.status !== "valid") {
      throw new Error("Expected valid portals");
    }

    expect(rosteredPortal.seasons[0]?.fee).toEqual({
      amountCents: 12_000,
      amount: "$120",
      label: "per Season",
      paymentNote,
    });
    expect(subPortal.seasons[0]?.fee).toEqual({
      amountCents: 1500,
      amount: "$15",
      label: "per League Day played",
      paymentNote,
    });
  });

  it("shows a Sub no Fee when the Season Fee League sets no Sub Per-Play Fee", async () => {
    harness = createTestHarness({ now: "2026-04-10T14:00:00.000Z" });
    await signUpOrganizer(harness);

    const league = await harness.createLeague(
      teamLeagueInput({
        fee: fee({ kind: "season", amountCents: 9000, paymentNote: "Pay by week 2" }),
      }),
    );
    const season = await harness.createSeason(league.id, {
      name: "Spring 2026",
      startDate: "2026-05-06",
      endDate: "2026-05-27",
    });
    const team = await harness.createTeam(league.id, season.season.id, "Alpha");
    const rostered = await harness.createPlayer(league.id, {
      name: "Riley Rostered",
      email: "riley@example.com",
      preferredChannel: "email",
    });
    await harness.assignPlayerToTeam(league.id, season.season.id, team.id, rostered.id);
    const sub = await harness.createPlayer(league.id, {
      name: "Sam Sub",
      email: "sam@example.com",
      preferredChannel: "email",
      isSubList: true,
    });

    const anon = harness.createVisitor();
    const rosteredPortal = await anon.getPlayerPortalByToken(rostered.magicToken!);
    const subPortal = await anon.getPlayerPortalByToken(sub.magicToken!);
    if (rosteredPortal.status !== "valid" || subPortal.status !== "valid") {
      throw new Error("Expected valid portals");
    }

    expect(rosteredPortal.seasons[0]?.fee?.amount).toBe("$90");
    expect(rosteredPortal.seasons[0]?.fee?.label).toBe("per Season");
    expect(subPortal.seasons[0]?.fee).toBeNull();
  });

  it("shows everyone in a Per-Play Fee League the Per-Play Fee, rostered and Sub alike", async () => {
    harness = createTestHarness({ now: "2026-04-10T14:00:00.000Z" });
    await signUpOrganizer(harness);

    const league = await harness.createLeague({
      name: "Thursday Pool Singles",
      discipline: "singles",
      format: "pool",
      timezone: "America/New_York",
      defaultVenue: "Oakridge Tennis Center",
      defaultCourtSlots: [{ court: "Court 1", startTime: "18:30" }],
      defaultAskDaysBefore: 5,
      defaultReminderDaysBefore: 2,
      fee: fee({ kind: "per_play", amountCents: 1550, paymentNote: "Pay at the desk" }),
    });
    const season = await harness.createSeason(league.id, {
      name: "Spring 2026",
      startDate: "2026-05-07",
      endDate: "2026-05-28",
    });
    const rostered = await harness.createPlayer(league.id, {
      name: "Riley Rostered",
      email: "riley@example.com",
      preferredChannel: "email",
    });
    await harness.enrollPoolPlayers(league.id, season.season.id, [rostered.id]);
    const sub = await harness.createPlayer(league.id, {
      name: "Sam Sub",
      email: "sam@example.com",
      preferredChannel: "email",
      isSubList: true,
    });

    const anon = harness.createVisitor();
    const rosteredPortal = await anon.getPlayerPortalByToken(rostered.magicToken!);
    const subPortal = await anon.getPlayerPortalByToken(sub.magicToken!);
    if (rosteredPortal.status !== "valid" || subPortal.status !== "valid") {
      throw new Error("Expected valid portals");
    }

    const expectedFee = {
      amountCents: 1550,
      amount: "$15.50",
      label: "per League Day played",
      paymentNote: "Pay at the desk",
    };
    expect(rosteredPortal.seasons[0]?.fee).toEqual(expectedFee);
    expect(subPortal.seasons[0]?.fee).toEqual(expectedFee);
  });

  it("shows no Fee on a No Fee League", async () => {
    harness = createTestHarness({ now: "2026-04-10T14:00:00.000Z" });
    await signUpOrganizer(harness);

    const league = await harness.createLeague(teamLeagueInput({}));
    const season = await harness.createSeason(league.id, {
      name: "Spring 2026",
      startDate: "2026-05-06",
      endDate: "2026-05-27",
    });
    const team = await harness.createTeam(league.id, season.season.id, "Alpha");
    const rostered = await harness.createPlayer(league.id, {
      name: "Riley Rostered",
      email: "riley@example.com",
      preferredChannel: "email",
    });
    await harness.assignPlayerToTeam(league.id, season.season.id, team.id, rostered.id);

    const anon = harness.createVisitor();
    const portal = await anon.getPlayerPortalByToken(rostered.magicToken!);
    if (portal.status !== "valid") {
      throw new Error("Expected valid portal");
    }

    expect(portal.seasons[0]?.fee).toBeNull();
  });

  it("resolves the role per Season, so an unrostered Player is a Sub in another Season", async () => {
    harness = createTestHarness({ now: "2026-04-10T14:00:00.000Z" });
    await signUpOrganizer(harness);

    const league = await harness.createLeague(
      teamLeagueInput({
        fee: fee({ kind: "season", amountCents: 12_000, subPerPlayCents: 1500 }),
      }),
    );
    const spring = await harness.createSeason(league.id, {
      name: "Spring 2026",
      startDate: "2026-05-06",
      endDate: "2026-05-27",
    });
    const summer = await harness.createSeason(league.id, {
      name: "Summer 2026",
      startDate: "2026-06-03",
      endDate: "2026-06-24",
    });
    const team = await harness.createTeam(league.id, spring.season.id, "Alpha");
    const rostered = await harness.createPlayer(league.id, {
      name: "Riley Rostered",
      email: "riley@example.com",
      preferredChannel: "email",
    });
    await harness.assignPlayerToTeam(league.id, spring.season.id, team.id, rostered.id);

    const anon = harness.createVisitor();
    const portal = await anon.getPlayerPortalByToken(rostered.magicToken!);
    if (portal.status !== "valid") {
      throw new Error("Expected valid portal");
    }

    const springFee = portal.seasons.find((s) => s.id === spring.season.id)?.fee;
    const summerFee = portal.seasons.find((s) => s.id === summer.season.id)?.fee;
    expect(springFee).toEqual({
      amountCents: 12_000,
      amount: "$120",
      label: "per Season",
      paymentNote: null,
    });
    expect(summerFee).toEqual({
      amountCents: 1500,
      amount: "$15",
      label: "per League Day played",
      paymentNote: null,
    });
  });

  it("shows the League's latest Fee after the Organizer edits it", async () => {
    harness = createTestHarness({ now: "2026-04-10T14:00:00.000Z" });
    await signUpOrganizer(harness);

    const league = await harness.createLeague(
      teamLeagueInput({
        fee: fee({ kind: "season", amountCents: 9000, paymentNote: "Old price" }),
      }),
    );
    const season = await harness.createSeason(league.id, {
      name: "Spring 2026",
      startDate: "2026-05-06",
      endDate: "2026-05-27",
    });
    const team = await harness.createTeam(league.id, season.season.id, "Alpha");
    const rostered = await harness.createPlayer(league.id, {
      name: "Riley Rostered",
      email: "riley@example.com",
      preferredChannel: "email",
    });
    await harness.assignPlayerToTeam(league.id, season.season.id, team.id, rostered.id);

    await harness.updateLeague(league.id, {
      ...toLeagueInput(league),
      fee: fee({ kind: "season", amountCents: 10_500, paymentNote: "Updated price" }),
    });

    const anon = harness.createVisitor();
    const portal = await anon.getPlayerPortalByToken(rostered.magicToken!);
    if (portal.status !== "valid") {
      throw new Error("Expected valid portal");
    }

    expect(portal.seasons[0]?.fee).toEqual({
      amountCents: 10_500,
      amount: "$105",
      label: "per Season",
      paymentNote: "Updated price",
    });
  });
});

async function setupInviteScenario(
  harness: TestHarness,
  leagueFee: Fee,
  seasonFee?: Fee,
  options: { inviteRosteredPlayer?: boolean } = {},
) {
  await signUpOrganizer(harness);

  const league = await harness.createLeague(teamLeagueInput({ fee: leagueFee }));
  const season = await harness.createSeason(league.id, {
    name: "Spring 2026",
    startDate: "2026-05-06",
    endDate: "2026-05-27",
    scheduleGenerator: { weekdays: [3], intervalWeeks: 1 },
    fee: seasonFee,
  });
  const teamA = await harness.createTeam(league.id, season.season.id, "Alpha");
  const teamB = await harness.createTeam(league.id, season.season.id, "Beta");

  const playersA = [];
  for (const name of ["Alice Alpha", "Amy Alpha", "Aria Alpha", "Ava Alpha"]) {
    const p = await harness.createPlayer(league.id, {
      name,
      email: `${name.split(" ")[0]?.toLowerCase()}@example.com`,
      preferredChannel: "email",
    });
    await harness.assignPlayerToTeam(league.id, season.season.id, teamA.id, p.id);
    playersA.push(p);
  }
  const playersB = [];
  for (const name of ["Bob Beta", "Ben Beta", "Bea Beta", "Brie Beta"]) {
    const p = await harness.createPlayer(league.id, {
      name,
      email: `${name.split(" ")[0]?.toLowerCase()}-b@example.com`,
      preferredChannel: "email",
    });
    await harness.assignPlayerToTeam(league.id, season.season.id, teamB.id, p.id);
    playersB.push(p);
  }

  const sub = await harness.createPlayer(league.id, {
    name: "Eve Sub",
    email: "eve.sub@example.com",
    preferredChannel: "email",
    isSubList: true,
  });

  // An idle regular, on a Team but nowhere in the Lineup, so it can be invited as a Sub.
  const idleRegular = await harness.createPlayer(league.id, {
    name: "Rae Rostered",
    email: "rae.rostered@example.com",
    preferredChannel: "email",
  });
  await harness.assignPlayerToTeam(league.id, season.season.id, teamA.id, idleRegular.id);

  const day1 = season.leagueDays[0];
  if (!day1) {
    throw new Error("Expected a scheduled League Day");
  }
  const teamMatch = await harness.createTeamMatch(league.id, season.season.id, {
    leagueDayId: day1.id,
    teamAId: teamA.id,
    teamBId: teamB.id,
  });
  const teamMatchId = teamMatch.teamMatches[0]?.id;
  if (!teamMatchId) {
    throw new Error("Expected a Team Match");
  }

  await harness.saveDraftLineup(league.id, season.season.id, day1.id, {
    teamLines: [
      {
        teamMatchId,
        lineNumber: 1,
        court: "Court 1",
        startTime: "18:30",
        sideAPlayerIds: [playersA[0].id, playersA[1].id],
        sideBPlayerIds: [playersB[0].id, playersB[1].id],
      },
      {
        teamMatchId,
        lineNumber: 2,
        court: "Court 2",
        startTime: "19:45",
        sideAPlayerIds: [playersA[2].id, playersA[3].id],
        sideBPlayerIds: [playersB[2].id, playersB[3].id],
      },
    ],
  });
  await harness.publishLeagueDayLineup(league.id, season.season.id, day1.id);

  const droppingOut = playersA[2];
  if (!droppingOut?.magicToken) {
    throw new Error("Expected a Player magic token");
  }
  const anon = harness.createVisitor();
  await anon.submitPlayerAvailability(droppingOut.magicToken, day1.id, "no");

  const lineup = await harness.getLeagueDayLineup(league.id, season.season.id, day1.id);
  const slotId = lineup.needsSubSlots[0]?.slotId;
  if (!slotId) {
    throw new Error("Expected an open Sub slot");
  }

  const invite = await harness.sendSubInvite(league.id, season.season.id, day1.id, {
    slotTarget: { kind: "slot_id", slotId },
    subPlayerId: options.inviteRosteredPlayer ? idleRegular.id : sub.id,
  });

  return anon.getSubInviteByToken(invite.token);
}

describe("Sub invite page shows the Fee that applies to a Sub", () => {
  let harness: TestHarness | undefined;

  afterEach(() => {
    harness?.close();
    harness = undefined;
  });

  it("shows the Sub Per-Play Fee in a Season Fee League", async () => {
    harness = createTestHarness({ now: "2026-05-01T14:00:00.000Z" });
    const view = await setupInviteScenario(
      harness,
      fee({
        kind: "season",
        amountCents: 12_000,
        subPerPlayCents: 1500,
        paymentNote: "Venmo @chris by week 2",
      }),
    );

    if (view.status !== "pending") {
      throw new Error(`Expected pending invite, got ${view.status}`);
    }
    expect(view.summary.fee).toEqual({
      amountCents: 1500,
      amount: "$15",
      label: "per League Day played",
      paymentNote: "Venmo @chris by week 2",
    });
  });

  it("shows the Per-Play Fee in a Per-Play Fee League", async () => {
    harness = createTestHarness({ now: "2026-05-01T14:00:00.000Z" });
    const view = await setupInviteScenario(
      harness,
      fee({ kind: "per_play", amountCents: 2000, paymentNote: "Cash at the desk" }),
    );

    if (view.status !== "pending") {
      throw new Error(`Expected pending invite, got ${view.status}`);
    }
    expect(view.summary.fee).toEqual({
      amountCents: 2000,
      amount: "$20",
      label: "per League Day played",
      paymentNote: "Cash at the desk",
    });
  });

  it("shows nothing when no Fee applies", async () => {
    harness = createTestHarness({ now: "2026-05-01T14:00:00.000Z" });
    const noFeeView = await setupInviteScenario(harness, NO_FEE);
    if (noFeeView.status !== "pending") {
      throw new Error(`Expected pending invite, got ${noFeeView.status}`);
    }
    expect(noFeeView.summary.fee).toBeNull();
  });

  it("shows nothing for a Sub when the Season Fee League sets no Sub Per-Play Fee", async () => {
    harness = createTestHarness({ now: "2026-05-01T14:00:00.000Z" });
    const view = await setupInviteScenario(
      harness,
      fee({ kind: "season", amountCents: 12_000, paymentNote: "Pay by week 2" }),
    );
    if (view.status !== "pending") {
      throw new Error(`Expected pending invite, got ${view.status}`);
    }
    expect(view.summary.fee).toBeNull();
  });

  it("shows no Fee to a rostered Player invited as a Sub in a Season Fee League", async () => {
    harness = createTestHarness({ now: "2026-05-01T14:00:00.000Z" });
    const view = await setupInviteScenario(
      harness,
      fee({
        kind: "season",
        amountCents: 12_000,
        subPerPlayCents: 1500,
        paymentNote: "Venmo @chris by week 2",
      }),
      undefined,
      { inviteRosteredPlayer: true },
    );

    if (view.status !== "pending") {
      throw new Error(`Expected pending invite, got ${view.status}`);
    }
    expect(view.summary.candidateName).toBe("Rae Rostered");
    expect(view.summary.fee).toBeNull();
  });

  it("still shows the Per-Play Fee to a rostered Player invited as a Sub in a Per-Play Fee League", async () => {
    harness = createTestHarness({ now: "2026-05-01T14:00:00.000Z" });
    const view = await setupInviteScenario(
      harness,
      fee({ kind: "per_play", amountCents: 2000, paymentNote: "Cash at the desk" }),
      undefined,
      { inviteRosteredPlayer: true },
    );

    if (view.status !== "pending") {
      throw new Error(`Expected pending invite, got ${view.status}`);
    }
    expect(view.summary.fee).toEqual({
      amountCents: 2000,
      amount: "$20",
      label: "per League Day played",
      paymentNote: "Cash at the desk",
    });
  });
});

describe("A Season Fee override flows to the portal and Sub invite", () => {
  let harness: TestHarness | undefined;

  afterEach(() => {
    harness?.close();
    harness = undefined;
  });

  const seasonDates = { name: "Spring 2026", startDate: "2026-05-06", endDate: "2026-05-27" };

  it("applies the override on the Player portal and falls back when cleared", async () => {
    harness = createTestHarness({ now: "2026-04-10T14:00:00.000Z" });
    await signUpOrganizer(harness);

    const league = await harness.createLeague(
      teamLeagueInput({
        fee: fee({
          kind: "season",
          amountCents: 12_000,
          subPerPlayCents: 1500,
          paymentNote: "Venmo @chris by week 2",
        }),
      }),
    );
    const season = await harness.createSeason(league.id, {
      ...seasonDates,
      fee: fee({
        kind: "season",
        amountCents: 9000,
        subPerPlayCents: 750,
        paymentNote: "Season special: pay in cash",
      }),
    });
    const team = await harness.createTeam(league.id, season.season.id, "Alpha");
    const rostered = await harness.createPlayer(league.id, {
      name: "Riley Rostered",
      email: "riley@example.com",
      preferredChannel: "email",
    });
    await harness.assignPlayerToTeam(league.id, season.season.id, team.id, rostered.id);

    const anon = harness.createVisitor();
    const portal = await anon.getPlayerPortalByToken(rostered.magicToken!);
    if (portal.status !== "valid") {
      throw new Error("Expected valid portal");
    }
    expect(portal.seasons[0]?.fee).toEqual({
      amountCents: 9000,
      amount: "$90",
      label: "per Season",
      paymentNote: "Season special: pay in cash",
    });

    await harness.updateSeason(league.id, season.season.id, { ...seasonDates, fee: null });

    const cleared = await anon.getPlayerPortalByToken(rostered.magicToken!);
    if (cleared.status !== "valid") {
      throw new Error("Expected valid portal");
    }
    expect(cleared.seasons[0]?.fee).toEqual({
      amountCents: 12_000,
      amount: "$120",
      label: "per Season",
      paymentNote: "Venmo @chris by week 2",
    });
  });

  it("shows the override on the Sub invite for a Sub", async () => {
    harness = createTestHarness({ now: "2026-05-01T14:00:00.000Z" });
    const view = await setupInviteScenario(
      harness,
      fee({
        kind: "season",
        amountCents: 12_000,
        subPerPlayCents: 1500,
        paymentNote: "League note",
      }),
      fee({
        kind: "season",
        amountCents: 9000,
        subPerPlayCents: 750,
        paymentNote: "Season note",
      }),
    );

    if (view.status !== "pending") {
      throw new Error(`Expected pending invite, got ${view.status}`);
    }
    expect(view.summary.fee).toEqual({
      amountCents: 750,
      amount: "$7.50",
      label: "per League Day played",
      paymentNote: "Season note",
    });
  });
});
