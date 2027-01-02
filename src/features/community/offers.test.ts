import { randomUUID } from "node:crypto";
import { eq } from "drizzle-orm";
import { afterEach, describe, expect, it } from "vite-plus/test";
import { toAppError } from "#/server/errors.ts";
import { player, playerLink, playerProfile, subEnrollment } from "#/server/schema.ts";
import type { TestHarness } from "#/server/test-harness.ts";
import { createTestHarness } from "#/server/test-harness.ts";
import { listPlayerOffers, respondToPlayerOffer } from "./offers.server.ts";

function must<T>(value: T | null | undefined, label = "value"): T {
  if (value === null || value === undefined) {
    throw new Error(`Expected ${label} to be defined`);
  }
  return value;
}

async function setupScenario(harness: TestHarness) {
  await harness.signUp({
    name: "Claire Vance",
    email: "claire@clubtennis.org",
    password: "topspin-lob-99",
  });

  const league = await harness.createLeague({
    name: "Wednesday Team Doubles",
    discipline: "doubles",
    format: "team",
    timezone: "America/New_York",
    defaultVenue: "Oakridge Tennis Center",
    defaultCourtSlots: [{ court: "Court 1", startTime: "18:30" }],
    teamLinesPerMatch: 1,
    teamStandingsMode: "team_match_wins",
    defaultAskDaysBefore: 5,
    defaultReminderDaysBefore: 2,
  });

  const season = await harness.createSeason(league.id, {
    name: "Spring 2026",
    startDate: "2026-05-06",
    endDate: "2026-05-27",
    scheduleGenerator: { weekdays: [3], intervalWeeks: 1 },
  });

  const teamA = await harness.createTeam(league.id, season.season.id, "Alpha");
  const teamB = await harness.createTeam(league.id, season.season.id, "Beta");
  const teamC = await harness.createTeam(league.id, season.season.id, "Gamma");

  const a1 = await harness.createPlayer(league.id, {
    name: "Alice Alpha",
    email: "alice@example.com",
    preferredChannel: "email",
    skillLabel: "4.0",
  });
  const a2 = await harness.createPlayer(league.id, {
    name: "Aria Alpha",
    email: "aria@example.com",
    preferredChannel: "email",
    skillLabel: "4.0",
  });
  const b1 = await harness.createPlayer(league.id, {
    name: "Bob Beta",
    email: "bob@example.com",
    preferredChannel: "email",
    skillLabel: "4.0",
  });
  const b2 = await harness.createPlayer(league.id, {
    name: "Bea Beta",
    email: "bea@example.com",
    preferredChannel: "email",
    skillLabel: "4.0",
  });
  const graceBye = await harness.createPlayer(league.id, {
    name: "Grace Gamma",
    email: "grace@example.com",
    preferredChannel: "email",
    skillLabel: "4.0",
  });
  await harness.assignPlayerToTeam(league.id, season.season.id, teamA.id, a1.id);
  await harness.assignPlayerToTeam(league.id, season.season.id, teamA.id, a2.id);
  await harness.assignPlayerToTeam(league.id, season.season.id, teamB.id, b1.id);
  await harness.assignPlayerToTeam(league.id, season.season.id, teamB.id, b2.id);
  await harness.assignPlayerToTeam(league.id, season.season.id, teamC.id, graceBye.id);

  const day1 = must(season.leagueDays[0]);
  const dayDetail = await harness.createTeamMatch(league.id, season.season.id, {
    leagueDayId: day1.id,
    teamAId: teamA.id,
    teamBId: teamB.id,
  });
  await harness.setLeagueDayBye(league.id, season.season.id, {
    leagueDayId: day1.id,
    teamId: teamC.id,
  });
  const tmId = must(dayDetail.teamMatches.find((tm) => tm.leagueDayId === day1.id)?.id);

  await harness.saveDraftLineup(league.id, season.season.id, day1.id, {
    teamLines: [
      {
        teamMatchId: tmId,
        lineNumber: 1,
        court: "Court 1",
        startTime: "18:30",
        sideAPlayerIds: [a1.id, null],
        sideBPlayerIds: [b1.id, b2.id],
      },
    ],
  });
  const lineup = await harness.getLeagueDayLineup(league.id, season.season.id, day1.id);
  const openSlotId = must(lineup.teamMatches[0].lines[0].sideASlots[1].slotId);

  return {
    league,
    seasonId: season.season.id,
    day1,
    teamA,
    teamB,
    teamC,
    a1,
    a2,
    b1,
    b2,
    graceBye,
    openSlotId,
  };
}

async function createLinkedPlayer(
  harness: TestHarness,
  params: {
    userId: string;
    leagueId: string;
    seasonId: string;
    name: string;
    status: "pending" | "approved" | "rejected" | "withdrawn";
    isSubList?: boolean;
    email?: string | null;
    emailOptedOut?: boolean;
    linkUserId?: string;
  },
) {
  const id = randomUUID();
  const now = harness.clock.now();
  harness.db
    .insert(player)
    .values({
      id,
      leagueId: params.leagueId,
      name: params.name,
      email: params.email ?? null,
      emailNormalized: params.email?.toLowerCase() ?? null,
      preferredChannel: "email",
      isSubList: params.isSubList ?? false,
      active: true,
      emailOptedOut: params.emailOptedOut ?? false,
      createdAt: now,
      updatedAt: now,
    })
    .run();
  harness.db
    .insert(playerLink)
    .values({
      playerId: id,
      userId: params.linkUserId ?? params.userId,
      leagueId: params.leagueId,
    })
    .run();
  harness.db
    .insert(subEnrollment)
    .values({
      seasonId: params.seasonId,
      playerId: id,
      userId: params.userId,
      status: params.status,
      updatedAt: now,
    })
    .run();
  return id;
}

async function createPlayerAccount(harness: TestHarness, params: { name: string; email: string }) {
  const visitor = harness.createVisitor();
  const { account } = await visitor.signUpPlayer({
    name: params.name,
    email: params.email,
    password: "topspin-lob-99",
    adultConfirmed: true,
  });
  return account;
}

describe("self-service sub enrollment, match offers and in-app decisions", () => {
  let harness: TestHarness | undefined;

  afterEach(() => {
    harness?.close();
    harness = undefined;
  });

  it("includes approved volunteers even when not on the Sub List or roster, allows contact-free in-app offers, and preserves regular roster records when accepted", async () => {
    harness = createTestHarness({ now: "2026-05-01T14:00:00.000Z" });
    const setup = await setupScenario(harness);
    const user = await createPlayerAccount(harness, {
      name: "Vera Volunteer",
      email: "vera@example.com",
    });
    const volunteerId = await createLinkedPlayer(harness, {
      userId: user.id,
      leagueId: setup.league.id,
      seasonId: setup.seasonId,
      name: "Vera Volunteer",
      status: "approved",
    });

    // AC5: joining Sub List does not remove an existing regular assignment.
    await harness.assignPlayerToTeam(setup.league.id, setup.seasonId, setup.teamC.id, volunteerId);

    const lineup = await harness.getLeagueDayLineup(setup.league.id, setup.seasonId, setup.day1.id);
    const candidate = lineup.subCandidates.find((c) => c.playerId === volunteerId);
    expect(candidate).toMatchObject({
      source: "sub_list",
      hasReachableContact: false,
      hasInAppAccess: true,
    });

    // A linked player with no phone or email can still be offered an in-app Match offer.
    harness.notifications.clear();
    const invite = await harness.sendSubInvite(setup.league.id, setup.seasonId, setup.day1.id, {
      slotTarget: { kind: "slot_id", slotId: setup.openSlotId },
      subPlayerId: volunteerId,
    });
    expect(invite.delivery).toEqual({ sent: 0, failed: 0, optedOut: 0 });
    expect(harness.notifications.messages).toHaveLength(0);

    const offers = await listPlayerOffers(harness.db, user.id, harness.clock);
    expect(offers).toHaveLength(1);
    expect(offers[0]).toMatchObject({
      inviteId: invite.inviteId,
      summary: {
        leagueName: "Wednesday Team Doubles",
        venue: "Oakridge Tennis Center",
        candidateName: "Vera Volunteer",
      },
    });
    expect("tokenHash" in must(offers[0])).toBe(false);

    const accepted = await respondToPlayerOffer(
      harness.db,
      harness.clock,
      harness.notifications,
      user.id,
      { inviteId: invite.inviteId, decision: "accept" },
    );
    expect(accepted.status).toBe("accepted");

    const after = await harness.getLeagueDayLineup(setup.league.id, setup.seasonId, setup.day1.id);
    const slot = after.teamMatches[0].lines[0].sideASlots[1];
    expect(slot.status).toBe("assigned");
    expect(slot.isSub).toBe(true);
    expect(slot.player?.id).toBe(volunteerId);
    expect(await listPlayerOffers(harness.db, user.id, harness.clock)).toHaveLength(0);

    // The existing regular Team assignment survived enrollment and offer acceptance.
    const roster = await harness.getSeasonDetail(setup.league.id, setup.seasonId);
    const gamma = must(roster.teams.find((t) => t.id === setup.teamC.id));
    expect(gamma.members.some((p) => p.id === volunteerId)).toBe(true);
  });

  it("blocks pending, withdrawn, rejected and unlinked enrollments from receiving or accepting offers", async () => {
    harness = createTestHarness({ now: "2026-05-01T14:00:00.000Z" });
    const setup = await setupScenario(harness);

    for (const status of ["pending", "withdrawn", "rejected"] as const) {
      const user = await createPlayerAccount(harness, {
        name: `${status} Player`,
        email: `${status}@example.com`,
      });
      const blockedId = await createLinkedPlayer(harness, {
        userId: user.id,
        leagueId: setup.league.id,
        seasonId: setup.seasonId,
        name: `${status} Player`,
        status,
        isSubList: true,
        email: `${status}@example.com`,
      });

      const lineup = await harness.getLeagueDayLineup(
        setup.league.id,
        setup.seasonId,
        setup.day1.id,
      );
      expect(lineup.subCandidates.some((c) => c.playerId === blockedId)).toBe(false);
      await expect(
        harness.sendSubInvite(setup.league.id, setup.seasonId, setup.day1.id, {
          slotTarget: { kind: "slot_id", slotId: setup.openSlotId },
          subPlayerId: blockedId,
        }),
      ).rejects.toMatchObject({ name: "AppError" });
      await expect(
        harness.assignSubToSlot(setup.league.id, setup.seasonId, setup.day1.id, {
          slotTarget: { kind: "slot_id", slotId: setup.openSlotId },
          subPlayerId: blockedId,
        }),
      ).rejects.toMatchObject({ name: "AppError" });
    }

    // An approved enrollment whose active link belongs to a different account cannot receive.
    const mismatchUser = await createPlayerAccount(harness, {
      name: "Mismatch Owner",
      email: "mismatch-owner@example.com",
    });
    const otherUser = await createPlayerAccount(harness, {
      name: "Other Owner",
      email: "other-owner@example.com",
    });
    const mismatchedId = await createLinkedPlayer(harness, {
      userId: mismatchUser.id,
      linkUserId: otherUser.id,
      leagueId: setup.league.id,
      seasonId: setup.seasonId,
      name: "Mismatch Player",
      status: "approved",
      isSubList: true,
      email: "mismatch@example.com",
    });
    await expect(
      harness.sendSubInvite(setup.league.id, setup.seasonId, setup.day1.id, {
        slotTarget: { kind: "slot_id", slotId: setup.openSlotId },
        subPlayerId: mismatchedId,
      }),
    ).rejects.toMatchObject({ name: "AppError" });

    // A pending offer becomes unreadable/unacceptable once enrollment is withdrawn.
    const activeUser = await createPlayerAccount(harness, {
      name: "Wendy Withdraw",
      email: "wendy@example.com",
    });
    const activeId = await createLinkedPlayer(harness, {
      userId: activeUser.id,
      leagueId: setup.league.id,
      seasonId: setup.seasonId,
      name: "Wendy Withdraw",
      status: "approved",
      isSubList: true,
      email: "wendy@example.com",
    });
    const invite = await harness.sendSubInvite(setup.league.id, setup.seasonId, setup.day1.id, {
      slotTarget: { kind: "slot_id", slotId: setup.openSlotId },
      subPlayerId: activeId,
    });
    expect(await listPlayerOffers(harness.db, activeUser.id, harness.clock)).toHaveLength(1);

    harness.db
      .update(subEnrollment)
      .set({ status: "withdrawn", updatedAt: harness.clock.now() })
      .where(eq(subEnrollment.playerId, activeId))
      .run();

    const anon = harness.createVisitor();
    expect(await anon.getSubInviteByToken(invite.token)).toMatchObject({
      status: "expired",
      reason: "not_enrolled",
      summary: null,
    });
    expect(await listPlayerOffers(harness.db, activeUser.id, harness.clock)).toHaveLength(0);
    await expect(
      respondToPlayerOffer(harness.db, harness.clock, harness.notifications, activeUser.id, {
        inviteId: invite.inviteId,
        decision: "accept",
      }),
    ).rejects.toSatisfy((error: unknown) => toAppError(error).code === "CONFLICT");
    await expect(anon.respondToSubInvite(invite.token, "accept")).rejects.toSatisfy(
      (error: unknown) => toAppError(error).code === "CONFLICT",
    );
  });

  it("respects existing notification preferences while still exposing the pending in-app offer", async () => {
    harness = createTestHarness({ now: "2026-05-01T14:00:00.000Z" });
    const setup = await setupScenario(harness);
    const user = await createPlayerAccount(harness, {
      name: "Olive Optout",
      email: "olive@example.com",
    });
    const playerId = await createLinkedPlayer(harness, {
      userId: user.id,
      leagueId: setup.league.id,
      seasonId: setup.seasonId,
      name: "Olive Optout",
      status: "approved",
      isSubList: true,
      email: "olive@example.com",
      emailOptedOut: true,
    });

    const invite = await harness.sendSubInvite(setup.league.id, setup.seasonId, setup.day1.id, {
      slotTarget: { kind: "slot_id", slotId: setup.openSlotId },
      subPlayerId: playerId,
    });
    expect(invite.delivery).toEqual({ sent: 0, failed: 0, optedOut: 1 });
    expect(harness.notifications.messages.filter((m) => m.type === "sub_invite")).toHaveLength(0);
    expect(await listPlayerOffers(harness.db, user.id, harness.clock)).toHaveLength(1);

    const declined = await respondToPlayerOffer(
      harness.db,
      harness.clock,
      harness.notifications,
      user.id,
      { inviteId: invite.inviteId, decision: "decline" },
    );
    expect(declined.status).toBe("declined");
  });

  it("respects the in-app alert preference while keeping existing contact delivery", async () => {
    harness = createTestHarness({ now: "2026-05-01T14:00:00.000Z" });
    const setup = await setupScenario(harness);

    const withContact = await createPlayerAccount(harness, {
      name: "Nora Noalert",
      email: "nora@example.com",
    });
    const contactPlayerId = await createLinkedPlayer(harness, {
      userId: withContact.id,
      leagueId: setup.league.id,
      seasonId: setup.seasonId,
      name: "Nora Noalert",
      status: "approved",
      isSubList: true,
      email: "nora@example.com",
    });
    harness.db
      .insert(playerProfile)
      .values({ userId: withContact.id, displayName: "Nora Noalert", notify: false })
      .run();

    const contactInvite = await harness.sendSubInvite(
      setup.league.id,
      setup.seasonId,
      setup.day1.id,
      {
        slotTarget: { kind: "slot_id", slotId: setup.openSlotId },
        subPlayerId: contactPlayerId,
      },
    );
    expect(contactInvite.delivery).toEqual({ sent: 1, failed: 0, optedOut: 0 });
    expect(await listPlayerOffers(harness.db, withContact.id, harness.clock)).toHaveLength(1);
    await harness.cancelSubInvite(
      setup.league.id,
      setup.seasonId,
      setup.day1.id,
      contactInvite.inviteId,
    );

    const withoutContact = await createPlayerAccount(harness, {
      name: "Nate Noalert",
      email: "nate@example.com",
    });
    const contactFreePlayerId = await createLinkedPlayer(harness, {
      userId: withoutContact.id,
      leagueId: setup.league.id,
      seasonId: setup.seasonId,
      name: "Nate Noalert",
      status: "approved",
    });
    harness.db
      .insert(playerProfile)
      .values({ userId: withoutContact.id, displayName: "Nate Noalert", notify: false })
      .run();
    await expect(
      harness.sendSubInvite(setup.league.id, setup.seasonId, setup.day1.id, {
        slotTarget: { kind: "slot_id", slotId: setup.openSlotId },
        subPlayerId: contactFreePlayerId,
      }),
    ).rejects.toSatisfy((error: unknown) => toAppError(error).code === "VALIDATION");
  });

  it("does not offer an idle regular as a substitute while approval is pending", async () => {
    harness = createTestHarness({ now: "2026-05-01T14:00:00.000Z" });
    const setup = await setupScenario(harness);
    const account = await createPlayerAccount(harness, {
      name: "Grace",
      email: "grace-account@example.org",
    });
    const playerId = setup.graceBye.id;
    harness.db
      .insert(playerLink)
      .values({ playerId, userId: account.id, leagueId: setup.league.id })
      .run();
    harness.db
      .insert(subEnrollment)
      .values({
        seasonId: setup.seasonId,
        playerId,
        userId: account.id,
        status: "pending",
        updatedAt: harness.clock.now(),
      })
      .run();
    const lineup = await harness.getLeagueDayLineup(setup.league.id, setup.seasonId, setup.day1.id);
    expect(lineup.subCandidates.some((c) => c.playerId === playerId)).toBe(false);
  });
  it("preserves legacy accountless Sub List and idle regular invite behavior without an enrollment row", async () => {
    harness = createTestHarness({ now: "2026-05-01T14:00:00.000Z" });
    const setup = await setupScenario(harness);
    const legacySub = await harness.createPlayer(setup.league.id, {
      name: "Legacy Sub",
      email: "legacy.sub@example.com",
      preferredChannel: "email",
      skillLabel: "3.5",
      isSubList: true,
    });

    const lineup = await harness.getLeagueDayLineup(setup.league.id, setup.seasonId, setup.day1.id);
    expect(
      lineup.subCandidates.some((c) => c.playerId === legacySub.id && c.source === "sub_list"),
    ).toBe(true);
    expect(
      lineup.subCandidates.some(
        (c) => c.playerId === setup.graceBye.id && c.source === "idle_regular" && c.isOnBye,
      ),
    ).toBe(true);

    const invite = await harness.sendSubInvite(setup.league.id, setup.seasonId, setup.day1.id, {
      slotTarget: { kind: "slot_id", slotId: setup.openSlotId },
      subPlayerId: legacySub.id,
    });
    expect(invite.delivery.sent).toBe(1);
    const anon = harness.createVisitor();
    expect(await anon.getSubInviteByToken(invite.token)).toMatchObject({ status: "pending" });
    expect((await anon.respondToSubInvite(invite.token, "accept")).status).toBe("accepted");
  });
});
