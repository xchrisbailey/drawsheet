import { afterEach, describe, expect, it } from "vite-plus/test";
import { toAppError } from "#/server/errors.ts";
import type { TestHarness } from "#/server/test-harness.ts";
import { createTestHarness } from "#/server/test-harness.ts";

function must<T>(value: T | null | undefined, label = "value"): T {
  if (value === null || value === undefined) {
    throw new Error(`Expected ${label} to be defined`);
  }
  return value;
}

async function setupTeamScenario(
  harness: TestHarness,
  options: { genderCategory?: "open" | "mens" | "womens" | "mixed" } = {},
) {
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
    defaultCourtSlots: [
      { court: "Court 1", startTime: "18:30" },
      { court: "Court 2", startTime: "19:45" },
    ],
    teamLinesPerMatch: 2,
    teamStandingsMode: "team_match_wins",
    defaultAskDaysBefore: 5,
    defaultReminderDaysBefore: 2,
    genderCategory: options.genderCategory,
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

  const playersA = [];
  for (const spec of [
    { name: "Alice Alpha", email: "alice@example.com", skillLabel: "4.0" },
    { name: "Amy Alpha", email: "amy@example.com", skillLabel: "4.0" },
    { name: "Aria Alpha", email: "aria@example.com", skillLabel: "3.5" },
    { name: "Ava Alpha", email: "ava@example.com", skillLabel: "3.5" },
  ]) {
    const p = await harness.createPlayer(league.id, { ...spec, preferredChannel: "email" });
    await harness.assignPlayerToTeam(league.id, season.season.id, teamA.id, p.id);
    playersA.push(p);
  }

  const playersB = [];
  for (const spec of [
    { name: "Bob Beta", email: "bob@example.com", skillLabel: "4.0" },
    { name: "Ben Beta", email: "ben@example.com", skillLabel: "4.0" },
    { name: "Bea Beta", email: "bea@example.com", skillLabel: "3.5" },
    { name: "Brie Beta", email: "brie@example.com", skillLabel: "3.5" },
  ]) {
    const p = await harness.createPlayer(league.id, { ...spec, preferredChannel: "email" });
    await harness.assignPlayerToTeam(league.id, season.season.id, teamB.id, p.id);
    playersB.push(p);
  }

  const ginaBye = await harness.createPlayer(league.id, {
    name: "Gina Gamma",
    email: "gina@example.com",
    skillLabel: "4.0",
    preferredChannel: "email",
  });
  await harness.assignPlayerToTeam(league.id, season.season.id, teamC.id, ginaBye.id);

  const subListEve = await harness.createPlayer(league.id, {
    name: "Eve Sub",
    email: "eve.sub@example.com",
    skillLabel: "4.0",
    preferredChannel: "email",
    isSubList: true,
    gender: "woman",
  });

  const subListDan = await harness.createPlayer(league.id, {
    name: "Dan Sub",
    phone: "555-301-9988",
    skillLabel: "3.5",
    preferredChannel: "sms",
    isSubList: true,
    gender: "man",
  });

  const day1 = season.leagueDays[0];
  await harness.createTeamMatch(league.id, season.season.id, {
    leagueDayId: day1.id,
    teamAId: teamA.id,
    teamBId: teamB.id,
  });
  await harness.setLeagueDayBye(league.id, season.season.id, {
    leagueDayId: day1.id,
    teamId: teamC.id,
  });

  const anon = harness.createVisitor();
  for (const p of [...playersA, ...playersB, ginaBye]) {
    await anon.submitPlayerAvailability(must(p.magicToken), day1.id, "yes");
  }

  return {
    league,
    season,
    day1,
    teamA,
    teamB,
    teamC,
    playersA,
    playersB,
    ginaBye,
    subListEve,
    subListDan,
  };
}

async function setupPoolScenario(harness: TestHarness) {
  await harness.signUp({
    name: "Claire Vance",
    email: "claire@clubtennis.org",
    password: "topspin-lob-99",
  });

  const league = await harness.createLeague({
    name: "Thursday Pool Singles",
    discipline: "singles",
    format: "pool",
    timezone: "America/New_York",
    defaultVenue: "Oakridge Tennis Center",
    defaultCourtSlots: [{ court: "Court 1", startTime: "18:30" }],
    teamLinesPerMatch: null,
    teamStandingsMode: null,
    defaultAskDaysBefore: 5,
    defaultReminderDaysBefore: 2,
  });

  const season = await harness.createSeason(league.id, {
    name: "Spring 2026",
    startDate: "2026-05-07",
    endDate: "2026-05-28",
    scheduleGenerator: { weekdays: [4], intervalWeeks: 1 },
  });

  const p1 = await harness.createPlayer(league.id, {
    name: "Pool One",
    email: "p1@example.com",
    preferredChannel: "email",
  });
  const p2 = await harness.createPlayer(league.id, {
    name: "Pool Two",
    email: "p2@example.com",
    preferredChannel: "email",
  });
  const p3Bye = await harness.createPlayer(league.id, {
    name: "Pool Three Bye",
    email: "p3@example.com",
    preferredChannel: "email",
  });
  await harness.enrollPoolPlayers(league.id, season.season.id, [p1.id, p2.id, p3Bye.id]);

  const subListSam = await harness.createPlayer(league.id, {
    name: "Sam Sub",
    email: "sam@example.com",
    preferredChannel: "email",
    isSubList: true,
  });

  const day1 = season.leagueDays[0];
  const anon = harness.createVisitor();
  for (const p of [p1, p2, p3Bye]) {
    await anon.submitPlayerAvailability(must(p.magicToken), day1.id, "yes");
  }

  return { league, season, day1, p1, p2, p3Bye, subListSam };
}

describe("sub workflows: direct assignment, guest subs & 1-to-1 invites", () => {
  let harness: TestHarness | undefined;

  afterEach(() => {
    harness?.close();
    harness = undefined;
  });

  it("supports all three Sub sources (Sub List, idle regular on Bye, quick-add ad-hoc guest Sub) and direct assignment in Team & Pool formats", async () => {
    harness = createTestHarness({ now: "2026-05-01T14:00:00.000Z" });
    const setup = await setupTeamScenario(harness);

    // Save a draft with an open spot on Doubles 1 Side A position 2, and full Doubles 2.
    const initial = await harness.getLeagueDayLineup(
      setup.league.id,
      setup.season.season.id,
      setup.day1.id,
    );
    const tmId = initial.teamMatches[0].id;

    // Candidate list surfaces Sub List + idle regular (Gina on Bye + unscheduled team players).
    expect(
      initial.subCandidates.some(
        (c) => c.playerId === setup.subListEve.id && c.source === "sub_list",
      ),
    ).toBe(true);
    expect(
      initial.subCandidates.some(
        (c) => c.playerId === setup.ginaBye.id && c.source === "idle_regular" && c.isOnBye,
      ),
    ).toBe(true);

    const draft = await harness.saveDraftLineup(
      setup.league.id,
      setup.season.season.id,
      setup.day1.id,
      {
        teamLines: [
          {
            teamMatchId: tmId,
            lineNumber: 1,
            court: "Court 1",
            startTime: "18:30",
            sideAPlayerIds: [setup.playersA[0].id, null],
            sideBPlayerIds: [setup.playersB[0].id, setup.playersB[1].id],
          },
          {
            teamMatchId: tmId,
            lineNumber: 2,
            court: "Court 2",
            startTime: "19:45",
            sideAPlayerIds: [setup.playersA[2].id, setup.playersA[3].id],
            sideBPlayerIds: [setup.playersB[2].id, null],
          },
        ],
      },
    );

    const line1SlotA2 = must(draft.teamMatches[0].lines[0].sideASlots[1].slotId);

    // 1) Direct assign a Sub List player into an open Team Line slot (also works before publishing).
    const afterSubListAssign = await harness.assignSubToSlot(
      setup.league.id,
      setup.season.season.id,
      setup.day1.id,
      {
        slotTarget: { kind: "slot_id", slotId: line1SlotA2 },
        subPlayerId: setup.subListEve.id,
      },
    );

    const filledSlot1 = afterSubListAssign.teamMatches[0].lines[0].sideASlots[1];
    expect(filledSlot1.status).toBe("assigned");
    expect(filledSlot1.isSub).toBe(true);
    expect(filledSlot1.player?.id).toBe(setup.subListEve.id);
    // Eve is no longer eligible as an unscheduled sub candidate on the same day.
    expect(afterSubListAssign.subCandidates.some((c) => c.playerId === setup.subListEve.id)).toBe(
      false,
    );

    // 2) Quick-add an ad-hoc guest Sub inline and directly assign to an un-materialized or open slot.
    const guestSub = await harness.quickAddGuestSub(setup.league.id, {
      name: "Carlos Guest",
      phone: "555-777-1212",
      skillLabel: "4.0",
    });
    expect(guestSub.isSubList).toBe(true);

    const afterGuestAssign = await harness.assignSubToSlot(
      setup.league.id,
      setup.season.season.id,
      setup.day1.id,
      {
        slotTarget: {
          kind: "team_line_slot",
          teamMatchId: tmId,
          lineNumber: 2,
          side: "b",
          position: 2,
        },
        subPlayerId: guestSub.id,
      },
    );
    const filledSlot2 = afterGuestAssign.teamMatches[0].lines[1].sideBSlots[1];
    expect(filledSlot2.status).toBe("assigned");
    expect(filledSlot2.isSub).toBe(true);
    expect(filledSlot2.player?.id).toBe(guestSub.id);

    // Saving/publishing another Line later preserves existing sub-filled slots & isSub flags!
    await harness.publishLeagueDayLineup(setup.league.id, setup.season.season.id, setup.day1.id);

    // 3) Pool format: dropout -> Needs Sub -> directly assign idle regular Player on Bye (clears Pool Bye!).
    const poolHarness = createTestHarness({ now: "2026-05-01T14:00:00.000Z" });
    try {
      const pool = await setupPoolScenario(poolHarness);
      await poolHarness.saveDraftLineup(pool.league.id, pool.season.season.id, pool.day1.id, {
        poolMatches: [
          {
            court: "Court 1",
            startTime: "18:30",
            sideAPlayerIds: [pool.p1.id],
            sideBPlayerIds: [pool.p2.id],
          },
        ],
        poolByePlayerIds: [pool.p3Bye.id],
      });
      await poolHarness.publishLeagueDayLineup(pool.league.id, pool.season.season.id, pool.day1.id);

      const anon = poolHarness.createVisitor();
      await anon.submitPlayerAvailability(must(pool.p2.magicToken), pool.day1.id, "no");

      const needsSubView = await poolHarness.getLeagueDayLineup(
        pool.league.id,
        pool.season.season.id,
        pool.day1.id,
      );
      expect(needsSubView.needsSubSlots).toHaveLength(1);
      expect(
        needsSubView.subCandidates.some(
          (c) => c.playerId === pool.p3Bye.id && c.source === "idle_regular" && c.isOnBye,
        ),
      ).toBe(true);

      const poolSlotId = must(needsSubView.poolMatches[0].sideBSlots[0].slotId);
      poolHarness.notifications.clear();

      const afterIdleAssign = await poolHarness.assignSubToSlot(
        pool.league.id,
        pool.season.season.id,
        pool.day1.id,
        {
          slotTarget: { kind: "slot_id", slotId: poolSlotId },
          subPlayerId: pool.p3Bye.id,
          notifyMatchPlayers: true,
        },
      );

      expect(afterIdleAssign.needsSubSlots).toHaveLength(0);
      expect(afterIdleAssign.poolByes).toHaveLength(0);
      expect(afterIdleAssign.poolMatches[0].sideBSlots[0].status).toBe("assigned");
      expect(afterIdleAssign.poolMatches[0].sideBSlots[0].isSub).toBe(true);
      expect(afterIdleAssign.poolMatches[0].sideBSlots[0].player?.id).toBe(pool.p3Bye.id);

      // Lineup Changed sent to Pool One (other player in the Match), not to Pool Two (who dropped).
      const changedEmails = poolHarness.notifications.messages.filter(
        (m) => m.type === "lineup_changed",
      );
      expect(changedEmails.map((m) => m.to)).toEqual(["p1@example.com"]);

      // Subsequent published lineup update preserves Pool Three's sub assignment.
      await poolHarness.updatePublishedLineup(pool.league.id, pool.season.season.id, pool.day1.id, {
        poolMatches: [
          {
            matchId: afterIdleAssign.poolMatches[0].matchId,
            court: "Court 1",
            startTime: "18:30",
            sideAPlayerIds: [pool.p1.id],
            sideBPlayerIds: [pool.p3Bye.id],
          },
        ],
        poolByePlayerIds: [],
        notificationScope: "affected_matches",
      });
      const afterEdit = await poolHarness.getLeagueDayLineup(
        pool.league.id,
        pool.season.season.id,
        pool.day1.id,
      );
      expect(afterEdit.poolMatches[0].sideBSlots[0].isSub).toBe(true);

      // Reject double-booking an already-scheduled Sub on the same day.
      await expect(
        poolHarness.assignSubToSlot(pool.league.id, pool.season.season.id, pool.day1.id, {
          slotTarget: {
            kind: "pool_match_slot",
            court: "Court 2",
            startTime: "19:45",
            sortOrder: 1,
            side: "a",
            position: 1,
          },
          subPlayerId: pool.p3Bye.id,
        }),
      ).rejects.toMatchObject({ name: "AppError" });

      try {
        await poolHarness.assignSubToSlot(pool.league.id, pool.season.season.id, pool.day1.id, {
          slotTarget: {
            kind: "pool_match_slot",
            court: "Court 2",
            startTime: "19:45",
            sortOrder: 1,
            side: "a",
            position: 1,
          },
          subPlayerId: pool.p3Bye.id,
        });
      } catch (error) {
        expect(toAppError(error).code).toBe("CONFLICT");
      }
    } finally {
      poolHarness.close();
    }
  });

  it("shows the League's Gender Category on a Sub invite", async () => {
    harness = createTestHarness({ now: "2026-05-01T14:00:00.000Z" });
    const setup = await setupTeamScenario(harness, { genderCategory: "mixed" });
    const initial = await harness.getLeagueDayLineup(
      setup.league.id,
      setup.season.season.id,
      setup.day1.id,
    );
    const tmId = initial.teamMatches[0].id;

    await harness.saveDraftLineup(setup.league.id, setup.season.season.id, setup.day1.id, {
      teamLines: [
        {
          teamMatchId: tmId,
          lineNumber: 1,
          court: "Court 1",
          startTime: "18:30",
          sideAPlayerIds: [setup.playersA[0].id, setup.playersA[1].id],
          sideBPlayerIds: [setup.playersB[0].id, setup.playersB[1].id],
        },
        {
          teamMatchId: tmId,
          lineNumber: 2,
          court: "Court 2",
          startTime: "19:45",
          sideAPlayerIds: [setup.playersA[2].id, setup.playersA[3].id],
          sideBPlayerIds: [setup.playersB[2].id, setup.playersB[3].id],
        },
      ],
    });
    await harness.publishLeagueDayLineup(setup.league.id, setup.season.season.id, setup.day1.id);

    const anon = harness.createVisitor();
    await anon.submitPlayerAvailability(must(setup.playersA[2].magicToken), setup.day1.id, "no");

    const needsSub = await harness.getLeagueDayLineup(
      setup.league.id,
      setup.season.season.id,
      setup.day1.id,
    );
    const openSlotId = must(needsSub.needsSubSlots[0]?.slotId);
    const invite = await harness.sendSubInvite(
      setup.league.id,
      setup.season.season.id,
      setup.day1.id,
      {
        slotTarget: { kind: "slot_id", slotId: openSlotId },
        subPlayerId: setup.subListEve.id,
      },
    );

    const view = await anon.getSubInviteByToken(invite.token);
    if (view.status !== "pending") {
      throw new Error(`Expected a pending Sub invite, got ${view.status}`);
    }
    expect(view.summary?.genderCategory).toBe("mixed");
    // Organizer-side Sub candidates carry gender so the dialog can suggest a needed Sub...
    expect(needsSub.subCandidates.find((c) => c.playerId === setup.subListEve.id)?.gender).toBe(
      "woman",
    );
    expect(needsSub.subCandidates.find((c) => c.playerId === setup.subListDan.id)?.gender).toBe(
      "man",
    );
    // ...but Player gender stays out of the Sub invite and the Player portal.
    expect(JSON.stringify(view)).not.toContain('"gender":');
    const portal = await anon.getPlayerPortalByToken(must(setup.playersA[0].magicToken));
    expect(JSON.stringify(portal)).not.toContain('"gender":');
  });

  it("enforces one active pending 1-to-1 Sub invite per slot and atomically cancels superseded invites", async () => {
    harness = createTestHarness({ now: "2026-05-01T14:00:00.000Z" });
    const setup = await setupTeamScenario(harness);
    const initial = await harness.getLeagueDayLineup(
      setup.league.id,
      setup.season.season.id,
      setup.day1.id,
    );
    const tmId = initial.teamMatches[0].id;

    // Build and publish a Lineup, then have Aria drop out so Line 2 Side A Pos 1 is Needs Sub.
    await harness.saveDraftLineup(setup.league.id, setup.season.season.id, setup.day1.id, {
      teamLines: [
        {
          teamMatchId: tmId,
          lineNumber: 1,
          court: "Court 1",
          startTime: "18:30",
          sideAPlayerIds: [setup.playersA[0].id, setup.playersA[1].id],
          sideBPlayerIds: [setup.playersB[0].id, setup.playersB[1].id],
        },
        {
          teamMatchId: tmId,
          lineNumber: 2,
          court: "Court 2",
          startTime: "19:45",
          sideAPlayerIds: [setup.playersA[2].id, setup.playersA[3].id],
          sideBPlayerIds: [setup.playersB[2].id, setup.playersB[3].id],
        },
      ],
    });
    await harness.publishLeagueDayLineup(setup.league.id, setup.season.season.id, setup.day1.id);

    const anon = harness.createVisitor();
    await anon.submitPlayerAvailability(must(setup.playersA[2].magicToken), setup.day1.id, "no");

    const needsSub = await harness.getLeagueDayLineup(
      setup.league.id,
      setup.season.season.id,
      setup.day1.id,
    );
    const openSlotId = must(needsSub.needsSubSlots[0]?.slotId);
    harness.notifications.clear();

    // Send 1-to-1 invite #1 to Eve Sub (Email).
    const invite1 = await harness.sendSubInvite(
      setup.league.id,
      setup.season.season.id,
      setup.day1.id,
      {
        slotTarget: { kind: "slot_id", slotId: openSlotId },
        subPlayerId: setup.subListEve.id,
        notifyMatchPlayersOnAccept: true,
      },
    );

    expect(invite1.delivery.sent).toBe(1);
    expect(invite1.invitePath).toBe(`/sub/${encodeURIComponent(invite1.token)}`);
    const invite1Line = invite1.lineup.teamMatches[0].lines[1].sideASlots[0];
    expect(invite1Line.pendingInvite?.inviteId).toBe(invite1.inviteId);
    expect(invite1Line.pendingInvite?.candidateName).toBe("Eve Sub");

    const sentMsg1 = harness.notifications.messages.find((m) => m.type === "sub_invite");
    expect(sentMsg1?.to).toBe("eve.sub@example.com");
    expect(sentMsg1?.links?.[0]?.url).toBe(invite1.inviteUrl);
    // Invite body does not expose other players' email/phone.
    expect(sentMsg1?.body).not.toContain("ava@example.com");

    // Send 1-to-1 invite #2 to Dan Sub (SMS) for the SAME slot -> atomically cancels invite #1!
    const invite2 = await harness.sendSubInvite(
      setup.league.id,
      setup.season.season.id,
      setup.day1.id,
      {
        slotTarget: { kind: "slot_id", slotId: openSlotId },
        subPlayerId: setup.subListDan.id,
      },
    );

    expect(invite2.delivery.sent).toBe(1);
    const invite2Line = invite2.lineup.teamMatches[0].lines[1].sideASlots[0];
    expect(invite2Line.pendingInvite?.inviteId).toBe(invite2.inviteId);
    expect(invite2Line.pendingInvite?.candidatePlayerId).toBe(setup.subListDan.id);

    // Invite #1 is now expired (superseded) and cannot be accepted!
    const view1 = await anon.getSubInviteByToken(invite1.token);
    expect(view1.status).toBe("expired");
    if (view1.status === "expired") {
      expect(view1.reason).toBe("superseded");
    }
    await expect(anon.respondToSubInvite(invite1.token, "accept")).rejects.toMatchObject({
      name: "AppError",
    });

    // Organizer can explicitly cancel invite #2, then invite #3.
    const afterCancel = await harness.cancelSubInvite(
      setup.league.id,
      setup.season.season.id,
      setup.day1.id,
      invite2.inviteId,
    );
    expect(afterCancel.teamMatches[0].lines[1].sideASlots[0].pendingInvite).toBeNull();
    expect((await anon.getSubInviteByToken(invite2.token)).status).toBe("expired");

    // Send invite #3 to Gina (on Bye) -> then Direct Assign Eve -> atomically cancels invite #3.
    const invite3 = await harness.sendSubInvite(
      setup.league.id,
      setup.season.season.id,
      setup.day1.id,
      {
        slotTarget: { kind: "slot_id", slotId: openSlotId },
        subPlayerId: setup.ginaBye.id,
      },
    );
    await harness.assignSubToSlot(setup.league.id, setup.season.season.id, setup.day1.id, {
      slotTarget: { kind: "slot_id", slotId: openSlotId },
      subPlayerId: setup.subListEve.id,
    });
    const view3 = await anon.getSubInviteByToken(invite3.token);
    expect(view3.status).toBe("expired");
    if (view3.status === "expired") {
      expect(view3.reason).toBe("slot_filled");
    }
  });

  it("handles accountless /sub/$token Accept/Decline, Organizer alerts, optional Lineup Changed notices, and race/expired edge cases", async () => {
    harness = createTestHarness({ now: "2026-05-01T14:00:00.000Z" });
    const setup = await setupTeamScenario(harness);

    // Add a co-organizer so we verify all Organizers receive alerts.
    const coOrg = harness.createVisitor();
    await coOrg.signUp({
      name: "Co Organizer",
      email: "coorg@clubtennis.org",
      password: "topspin-lob-99",
    });
    const orgInvite = await harness.createCoOrganizerInvite(setup.league.id);
    await coOrg.acceptCoOrganizerInvite(orgInvite.token);

    const initial = await harness.getLeagueDayLineup(
      setup.league.id,
      setup.season.season.id,
      setup.day1.id,
    );
    const tmId = initial.teamMatches[0].id;

    await harness.saveDraftLineup(setup.league.id, setup.season.season.id, setup.day1.id, {
      teamLines: [
        {
          teamMatchId: tmId,
          lineNumber: 1,
          court: "Court 1",
          startTime: "18:30",
          sideAPlayerIds: [setup.playersA[0].id, setup.playersA[1].id],
          sideBPlayerIds: [setup.playersB[0].id, setup.playersB[1].id],
        },
        {
          teamMatchId: tmId,
          lineNumber: 2,
          court: "Court 2",
          startTime: "19:45",
          sideAPlayerIds: [setup.playersA[2].id, null],
          sideBPlayerIds: [setup.playersB[2].id, setup.playersB[3].id],
        },
      ],
    });
    await harness.publishLeagueDayLineup(setup.league.id, setup.season.season.id, setup.day1.id);

    const openSlotId = must(
      (await harness.getLeagueDayLineup(setup.league.id, setup.season.season.id, setup.day1.id))
        .teamMatches[0].lines[1].sideASlots[1].slotId,
    );
    const anon = harness.createVisitor();

    // Unknown token -> invalid.
    expect(await anon.getSubInviteByToken("non-existent-token")).toEqual({ status: "invalid" });

    // 1) Decline flow: keeps slot open and alerts Organizers.
    const inviteDeclined = await harness.sendSubInvite(
      setup.league.id,
      setup.season.season.id,
      setup.day1.id,
      {
        slotTarget: { kind: "slot_id", slotId: openSlotId },
        subPlayerId: setup.subListDan.id,
      },
    );

    const pendingView = await anon.getSubInviteByToken(inviteDeclined.token);
    expect(pendingView.status).toBe("pending");
    if (pendingView.status === "pending") {
      expect(pendingView.summary.court).toBe("Court 2");
      expect(pendingView.summary.lineLabel).toBe("Doubles 2");
      expect(pendingView.summary.partners.map((p) => p.name)).toEqual(["Aria Alpha"]);
      expect(pendingView.summary.opponents.map((o) => o.name)).toEqual(["Bea Beta", "Brie Beta"]);
    }

    harness.notifications.clear();
    const declineRes = await anon.respondToSubInvite(inviteDeclined.token, "decline");
    expect(declineRes.status).toBe("declined");
    expect(declineRes.organizerAlertsSent).toBe(2);
    expect(declineRes.matchPlayersNotified).toBe(0);

    const declineAlerts = harness.notifications.messages.filter(
      (m) => m.type === "sub_invite_declined",
    );
    expect(declineAlerts.map((m) => m.to).sort()).toEqual([
      "claire@clubtennis.org",
      "coorg@clubtennis.org",
    ]);

    // Slot remains open; cannot re-respond to declined invite.
    const afterDeclineLineup = await harness.getLeagueDayLineup(
      setup.league.id,
      setup.season.season.id,
      setup.day1.id,
    );
    expect(afterDeclineLineup.teamMatches[0].lines[1].sideASlots[1].status).toBe("empty");
    expect(afterDeclineLineup.teamMatches[0].lines[1].sideASlots[1].pendingInvite).toBeNull();
    await expect(anon.respondToSubInvite(inviteDeclined.token, "accept")).rejects.toMatchObject({
      name: "AppError",
    });

    // 2) Accept flow with notifyMatchPlayersOnAccept = true: fills slot, alerts Organizers + affected Match players!
    const guestSub = await harness.quickAddGuestSub(setup.league.id, {
      name: "Guest Grace",
      email: "grace.guest@example.com",
      skillLabel: "3.5",
    });
    const inviteAccepted = await harness.sendSubInvite(
      setup.league.id,
      setup.season.season.id,
      setup.day1.id,
      {
        slotTarget: { kind: "slot_id", slotId: openSlotId },
        subPlayerId: guestSub.id,
        notifyMatchPlayersOnAccept: true,
      },
    );

    harness.notifications.clear();
    const acceptRes = await anon.respondToSubInvite(inviteAccepted.token, "accept");
    expect(acceptRes.status).toBe("accepted");
    expect(acceptRes.organizerAlertsSent).toBe(2);
    expect(acceptRes.matchPlayersNotified).toBe(3); // Aria, Bea, Brie (not Line 1 players!)

    const acceptAlerts = harness.notifications.messages.filter(
      (m) => m.type === "sub_invite_accepted",
    );
    expect(acceptAlerts.map((m) => m.to).sort()).toEqual([
      "claire@clubtennis.org",
      "coorg@clubtennis.org",
    ]);

    const lineupChangedNotices = harness.notifications.messages.filter(
      (m) => m.type === "lineup_changed",
    );
    expect(lineupChangedNotices.map((m) => m.to).sort()).toEqual([
      "aria@example.com",
      "bea@example.com",
      "brie@example.com",
    ]);

    const afterAcceptLineup = await harness.getLeagueDayLineup(
      setup.league.id,
      setup.season.season.id,
      setup.day1.id,
    );
    const filled = afterAcceptLineup.teamMatches[0].lines[1].sideASlots[1];
    expect(filled.status).toBe("assigned");
    expect(filled.isSub).toBe(true);
    expect(filled.player?.id).toBe(guestSub.id);
    expect(filled.pendingInvite).toBeNull();

    // Cannot accept again after already accepted.
    await expect(anon.respondToSubInvite(inviteAccepted.token, "accept")).rejects.toMatchObject({
      name: "AppError",
    });
  });

  it("includes the Team Match and Line label in a directly-assigned Sub's notification when notifySub is true and notifyMatchPlayers is false", async () => {
    harness = createTestHarness({ now: "2026-05-01T14:00:00.000Z" });
    const setup = await setupTeamScenario(harness);

    const initial = await harness.getLeagueDayLineup(
      setup.league.id,
      setup.season.season.id,
      setup.day1.id,
    );
    const tmId = initial.teamMatches[0].id;

    await harness.saveDraftLineup(setup.league.id, setup.season.season.id, setup.day1.id, {
      teamLines: [
        {
          teamMatchId: tmId,
          lineNumber: 1,
          court: "Court 1",
          startTime: "18:30",
          sideAPlayerIds: [setup.playersA[0].id, setup.playersA[1].id],
          sideBPlayerIds: [setup.playersB[0].id, setup.playersB[1].id],
        },
        {
          teamMatchId: tmId,
          lineNumber: 2,
          court: "Court 2",
          startTime: "19:45",
          sideAPlayerIds: [setup.playersA[2].id, null],
          sideBPlayerIds: [setup.playersB[2].id, setup.playersB[3].id],
        },
      ],
    });
    await harness.publishLeagueDayLineup(setup.league.id, setup.season.season.id, setup.day1.id);

    const openSlotId = must(
      (await harness.getLeagueDayLineup(setup.league.id, setup.season.season.id, setup.day1.id))
        .teamMatches[0].lines[1].sideASlots[1].slotId,
    );

    harness.notifications.clear();
    await harness.assignSubToSlot(setup.league.id, setup.season.season.id, setup.day1.id, {
      slotTarget: { kind: "slot_id", slotId: openSlotId },
      subPlayerId: setup.subListEve.id,
      notifySub: true,
      notifyMatchPlayers: false,
    });

    const subMessages = harness.notifications.messages.filter(
      (m) => m.to === setup.subListEve.email,
    );
    expect(subMessages).toHaveLength(1);
    expect(subMessages[0]?.body).toContain("Match: Alpha vs Beta · Doubles 2");
  });

  it("enforces /sub/$token lifecycle bounds (no draft leak when cancelled/inactive, cancels on day rainout, blocks past-day, scored-match, and unenrolled regular players)", async () => {
    harness = createTestHarness({ now: "2026-05-01T14:00:00.000Z" });
    const setup = await setupTeamScenario(harness);

    const initial = await harness.getLeagueDayLineup(
      setup.league.id,
      setup.season.season.id,
      setup.day1.id,
    );
    const tmId = initial.teamMatches[0].id;

    // Keep lineup unpublished ("draft") with assigned players on Line 2.
    await harness.saveDraftLineup(setup.league.id, setup.season.season.id, setup.day1.id, {
      teamLines: [
        {
          teamMatchId: tmId,
          lineNumber: 1,
          court: "Court 1",
          startTime: "18:30",
          sideAPlayerIds: [setup.playersA[0].id, setup.playersA[1].id],
          sideBPlayerIds: [setup.playersB[0].id, setup.playersB[1].id],
        },
        {
          teamMatchId: tmId,
          lineNumber: 2,
          court: "Court 2",
          startTime: "19:45",
          sideAPlayerIds: [setup.playersA[2].id, null],
          sideBPlayerIds: [setup.playersB[2].id, setup.playersB[3].id],
        },
      ],
    });
    const draftLineup = await harness.getLeagueDayLineup(
      setup.league.id,
      setup.season.season.id,
      setup.day1.id,
    );
    const openSlotId = must(draftLineup.teamMatches[0].lines[1].sideASlots[1].slotId);
    const line2MatchId = must(draftLineup.teamMatches[0].lines[1].matchId);

    const anon = harness.createVisitor();

    // 1) Cancelled invite redacts summary (does not disclose unpublished draft participants).
    const cancelledInvite = await harness.sendSubInvite(
      setup.league.id,
      setup.season.season.id,
      setup.day1.id,
      {
        slotTarget: { kind: "slot_id", slotId: openSlotId },
        subPlayerId: setup.subListEve.id,
      },
    );
    await harness.cancelSubInvite(
      setup.league.id,
      setup.season.season.id,
      setup.day1.id,
      cancelledInvite.inviteId,
    );
    const cancelledView = await anon.getSubInviteByToken(cancelledInvite.token);
    expect(cancelledView).toMatchObject({
      status: "expired",
      reason: "organizer_cancelled",
      summary: null,
    });

    // 2) Removing an idle regular player from Season Team invalidates their pending Sub invite.
    const gammaPlayer = setup.ginaBye;
    const idleInvite = await harness.sendSubInvite(
      setup.league.id,
      setup.season.season.id,
      setup.day1.id,
      {
        slotTarget: { kind: "slot_id", slotId: openSlotId },
        subPlayerId: gammaPlayer.id,
      },
    );
    await harness.removePlayerFromTeam(
      setup.league.id,
      setup.season.season.id,
      setup.teamC.id,
      gammaPlayer.id,
    );
    const unenrolledView = await anon.getSubInviteByToken(idleInvite.token);
    expect(unenrolledView).toMatchObject({
      status: "expired",
      reason: "not_enrolled",
      summary: null,
    });
    await expect(anon.respondToSubInvite(idleInvite.token, "accept")).rejects.toSatisfy(
      (err: unknown) => toAppError(err).code === "CONFLICT",
    );

    // 3) Invite for a scored match cannot be accepted.
    const inviteForScored = await harness.sendSubInvite(
      setup.league.id,
      setup.season.season.id,
      setup.day1.id,
      {
        slotTarget: { kind: "slot_id", slotId: openSlotId },
        subPlayerId: setup.subListDan.id,
      },
    );
    await harness.publishLeagueDayLineup(setup.league.id, setup.season.season.id, setup.day1.id);
    await harness.submitOrganizerMatchResult(
      setup.league.id,
      setup.season.season.id,
      line2MatchId,
      {
        outcome: "walkover",
        winnerSide: "b",
      },
    );
    expect(await anon.getSubInviteByToken(inviteForScored.token)).toMatchObject({
      status: "expired",
      reason: "match_scored",
    });
    await expect(anon.respondToSubInvite(inviteForScored.token, "accept")).rejects.toSatisfy(
      (err: unknown) => toAppError(err).code === "CONFLICT",
    );

    // 4) Cancelling a League Day permanently cancels pending Sub invites even if later rescheduled.
    const day2 = must(setup.season.leagueDays[1]);
    const day2Season = await harness.createTeamMatch(setup.league.id, setup.season.season.id, {
      leagueDayId: day2.id,
      teamAId: setup.teamA.id,
      teamBId: setup.teamB.id,
    });
    const day2TmId = must(day2Season.teamMatches.find((tm) => tm.leagueDayId === day2.id)?.id);
    const day2Invite = await harness.sendSubInvite(
      setup.league.id,
      setup.season.season.id,
      day2.id,
      {
        slotTarget: {
          kind: "team_line_slot",
          teamMatchId: day2TmId,
          lineNumber: 1,
          side: "a",
          position: 1,
        },
        subPlayerId: setup.subListEve.id,
      },
    );
    await harness.cancelLeagueDay(setup.league.id, setup.season.season.id, day2.id, {
      notes: "Rainout",
    });
    await harness.rescheduleLeagueDay(setup.league.id, setup.season.season.id, day2.id, {
      date: "2026-05-14",
    });
    expect(await anon.getSubInviteByToken(day2Invite.token)).toMatchObject({
      status: "expired",
      reason: "day_cancelled",
      summary: null,
    });
    await expect(anon.respondToSubInvite(day2Invite.token, "accept")).rejects.toSatisfy(
      (err: unknown) => toAppError(err).code === "CONFLICT",
    );

    // 5) Past-day invite cannot be accepted once League Day local date has passed.
    const day3 = must(setup.season.leagueDays[2]);
    const day3Season = await harness.createTeamMatch(setup.league.id, setup.season.season.id, {
      leagueDayId: day3.id,
      teamAId: setup.teamA.id,
      teamBId: setup.teamB.id,
    });
    const day3TmId = must(day3Season.teamMatches.find((tm) => tm.leagueDayId === day3.id)?.id);
    const day3Invite = await harness.sendSubInvite(
      setup.league.id,
      setup.season.season.id,
      day3.id,
      {
        slotTarget: {
          kind: "team_line_slot",
          teamMatchId: day3TmId,
          lineNumber: 1,
          side: "a",
          position: 1,
        },
        subPlayerId: setup.subListEve.id,
      },
    );
    // Advance clock well past day3 (2026-05-20).
    harness.clock.setNow("2026-05-25T14:00:00.000Z");
    expect(await anon.getSubInviteByToken(day3Invite.token)).toMatchObject({
      status: "expired",
      reason: "day_passed",
    });
    await expect(anon.respondToSubInvite(day3Invite.token, "accept")).rejects.toSatisfy(
      (err: unknown) => toAppError(err).code === "CONFLICT",
    );
  });
});
