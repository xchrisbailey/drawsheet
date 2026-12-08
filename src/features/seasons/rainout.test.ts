import { afterEach, describe, expect, it } from "vite-plus/test";
import { toAppError } from "#/server/errors.ts";
import { notificationDelivery } from "#/server/schema.ts";
import { eq } from "drizzle-orm";
import type { TestHarness } from "#/server/test-harness.ts";
import { createTestHarness } from "#/server/test-harness.ts";

async function setupRainoutLeague(
  harness: TestHarness,
  options?: {
    format?: "team" | "pool";
    discipline?: "singles" | "doubles";
    timezone?: string;
    defaultVenue?: string;
    defaultCourtSlots?: Array<{ court: string; startTime: string }>;
  },
) {
  await harness.signUp({
    name: "Claire Vance",
    email: "claire@clubtennis.org",
    password: "topspin-lob-99",
  });

  const format = options?.format ?? "pool";
  return harness.createLeague({
    name: format === "team" ? "Tuesday Team Doubles" : "Thursday Pool Singles",
    discipline: options?.discipline ?? (format === "team" ? "doubles" : "singles"),
    format,
    timezone: options?.timezone ?? "America/New_York",
    defaultVenue: options?.defaultVenue ?? "Oakridge Tennis Center",
    defaultCourtSlots: options?.defaultCourtSlots ?? [
      { court: "Court 1", startTime: "18:30" },
      { court: "Court 2", startTime: "19:45" },
    ],
    teamLinesPerMatch: format === "team" ? 1 : null,
    teamStandingsMode: format === "team" ? "team_match_wins" : null,
    defaultAskDaysBefore: 5,
    defaultReminderDaysBefore: 2,
  });
}

describe("rainout cancel & reschedule League Day application seam", () => {
  let harness: TestHarness | undefined;

  afterEach(() => {
    harness?.close();
    harness = undefined;
  });

  it("cancels an unpublished League Day, notifies enrolled active Players with persisted delivery status, skips scheduler ticks, and disables magic-link submissions", async () => {
    harness = createTestHarness({ now: "2026-05-01T14:00:00.000Z" });

    // Unauthenticated caller cannot cancel a League Day.
    await expect(
      harness.cancelLeagueDay("missing-league", "missing-season", "missing-day"),
    ).rejects.toSatisfy((err: unknown) => toAppError(err).code === "UNAUTHORIZED");

    const league = await setupRainoutLeague(harness, { format: "pool" });

    const alice = await harness.createPlayer(league.id, {
      name: "Alice Sent",
      email: "alice@example.com",
      preferredChannel: "email",
    });
    const bob = await harness.createPlayer(league.id, {
      name: "Bob FailedSms",
      phone: "555-700-0002",
      preferredChannel: "sms",
    });
    const cara = await harness.createPlayer(league.id, {
      name: "Cara OptedOutSms",
      email: "cara@example.com",
      phone: "555-700-0003",
      preferredChannel: "both",
    });
    const inactivePlayer = await harness.createPlayer(league.id, {
      name: "Dan Inactive",
      email: "dan@example.com",
      preferredChannel: "email",
    });
    const subEve = await harness.createPlayer(league.id, {
      name: "Eve Sub",
      email: "eve.sub@example.com",
      preferredChannel: "email",
      isSubList: true,
    });
    const unenrolled = await harness.createPlayer(league.id, {
      name: "Frank Unenrolled",
      email: "frank@example.com",
      preferredChannel: "email",
    });

    const season = await harness.createSeason(league.id, {
      name: "Spring Pool",
      startDate: "2026-05-05",
      endDate: "2026-05-19",
      initialDates: ["2026-05-05", "2026-05-12"],
    });
    await harness.enrollPoolPlayers(league.id, season.season.id, [
      alice.id,
      bob.id,
      cara.id,
      inactivePlayer.id,
    ]);
    await harness.setPlayerActive(league.id, inactivePlayer.id, false);
    await harness.enrollSeasonSubPlayers(league.id, season.season.id, [subEve.id]);

    const day1 = season.leagueDays[0];
    const day2 = season.leagueDays[1];

    // Outsider Organizer cannot cancel a League Day.
    const outsider = harness.createVisitor();
    await outsider.signUp({
      name: "Sam Outsider",
      email: "sam@otherclub.org",
      password: "slice-backhand-22",
    });
    await expect(
      outsider.cancelLeagueDay(league.id, season.season.id, day1.id, {
        notes: "Rainout",
      }),
    ).rejects.toSatisfy((err: unknown) => toAppError(err).code === "FORBIDDEN");

    // Simulate transport failure and STOP opt-out.
    harness.notifications.clear();
    harness.notifications.failFor("555-700-0002");
    harness.notifications.optOut("555-700-0003");

    const result = await harness.cancelLeagueDay(league.id, season.season.id, day1.id, {
      notes: "Heavy rain — courts flooded",
    });

    expect(result.recipientScope).toBe("enrolled_active_players");
    expect(result.targetedPlayers).toBe(3); // Alice, Bob, Cara (excludes inactive, subEve, unenrolled)
    expect(result.sentCount).toBe(2); // Alice email + Cara email
    expect(result.failedCount).toBe(1); // Bob sms
    expect(result.optedOutCount).toBe(1); // Cara sms
    expect(result.leagueDay.status).toBe("cancelled");
    expect(result.leagueDay.notes).toBe("Heavy rain — courts flooded");

    // Verify notification transport payloads and targeting.
    const recipients = harness.notifications.messages.map((m) => m.to);
    expect(recipients).toContain("alice@example.com");
    expect(recipients).toContain("555-700-0002");
    expect(recipients).toContain("cara@example.com");
    expect(recipients).toContain("555-700-0003");
    expect(recipients).not.toContain("dan@example.com");
    expect(recipients).not.toContain("eve.sub@example.com");
    expect(recipients).not.toContain(unenrolled.email);
    expect(harness.notifications.messages.every((m) => m.type === "league_day_cancelled")).toBe(
      true,
    );
    const aliceMsg = harness.notifications.messages.find((m) => m.to === "alice@example.com");
    expect(aliceMsg?.body).toContain("Tue, May 5, 2026");
    expect(aliceMsg?.body).toContain("Heavy rain — courts flooded");
    expect(aliceMsg?.links?.[0]?.url).toContain(`/p/${encodeURIComponent(alice.magicToken!)}`);

    // Persisted delivery status is visible on League Day availability & notification_delivery table.
    const dbDeliveries = harness.db
      .select()
      .from(notificationDelivery)
      .where(eq(notificationDelivery.leagueDayId, day1.id))
      .all();
    expect(dbDeliveries).toHaveLength(4);
    expect(dbDeliveries.every((d) => d.notificationType === "league_day_cancelled")).toBe(true);

    const avDetail = await harness.getLeagueDayAvailability(league.id, season.season.id, day1.id);
    expect(avDetail.leagueDay.status).toBe("cancelled");
    expect(avDetail.players.find((p) => p.playerId === alice.id)?.deliveryStatus).toBe("sent");
    expect(avDetail.players.find((p) => p.playerId === bob.id)?.deliveryStatus).toBe("failed");
    const caraRow = avDetail.players.find((p) => p.playerId === cara.id);
    expect(caraRow?.smsOptedOut).toBe(true);
    expect(caraRow?.channelDeliveries).toEqual(
      expect.arrayContaining([
        expect.objectContaining({ channel: "sms", status: "opted_out" }),
        expect.objectContaining({ channel: "email", status: "sent" }),
      ]),
    );

    // Double-cancelling the same day fails with CONFLICT.
    await expect(harness.cancelLeagueDay(league.id, season.season.id, day1.id)).rejects.toSatisfy(
      (err: unknown) => toAppError(err).code === "CONFLICT",
    );

    // Automated scheduler skips cancelled day1 while still evaluating scheduled day2.
    harness.notifications.clear();
    harness.clock.setNow("2026-05-03T14:00:00.000Z"); // 2 days before day1, 9 days before day2
    const tick1 = await harness.runSchedulerTick({ leagueId: league.id });
    expect(tick1.asksSent).toBe(0);
    expect(harness.notifications.messages).toHaveLength(0);

    harness.clock.setNow("2026-05-07T14:00:00.000Z"); // 5 days before day2
    const tick2 = await harness.runSchedulerTick({ leagueId: league.id });
    expect(tick2.asksSent).toBe(1);
    expect(tick2.dispatchedDays[0]?.leagueDayId).toBe(day2.id);

    // Reset clock to May 3 to verify Player Magic Link & Read-only Season views.
    harness.clock.setNow("2026-05-03T14:00:00.000Z");
    const anon = harness.createVisitor();
    const portal = await anon.getPlayerPortalByToken(alice.magicToken!);
    expect(portal.status).toBe("valid");
    if (portal.status !== "valid") {
      throw new Error("Expected valid portal");
    }
    // nextLeagueDay skips cancelled day1 and promotes day2.
    expect(portal.nextLeagueDay?.id).toBe(day2.id);
    const cancelledInLookahead = portal.futureLeagueDays.find((d) => d.id === day1.id);
    expect(cancelledInLookahead?.status).toBe("cancelled");

    await expect(
      anon.submitPlayerAvailability(alice.magicToken!, day1.id, "yes"),
    ).rejects.toSatisfy((err: unknown) => toAppError(err).code === "CONFLICT");

    const publicSeason = await anon.getPublicSeasonByToken(season.season.shareToken);
    expect(publicSeason.status).toBe("valid");
    if (publicSeason.status !== "valid") {
      throw new Error("Expected valid public season");
    }
    const publicDay1 = publicSeason.leagueDays.find((d) => d.id === day1.id);
    expect(publicDay1?.status).toBe("cancelled");
    expect(publicDay1?.notes).toBe("Heavy rain — courts flooded");
  });

  it("cancels a published Team League Day and notifies ONLY scheduled Players on the published Lineup (excluding Bye and unscheduled Players)", async () => {
    harness = createTestHarness({ now: "2026-05-01T14:00:00.000Z" });
    const league = await setupRainoutLeague(harness, {
      format: "team",
      discipline: "doubles",
      timezone: "America/New_York",
    });

    const pA1 = await harness.createPlayer(league.id, {
      name: "Alice A1",
      email: "a1@example.com",
      preferredChannel: "email",
    });
    const pA2 = await harness.createPlayer(league.id, {
      name: "Amy A2",
      email: "a2@example.com",
      preferredChannel: "email",
    });
    const pABench = await harness.createPlayer(league.id, {
      name: "Arlo Bench",
      email: "abench@example.com",
      preferredChannel: "email",
    });
    const pB1 = await harness.createPlayer(league.id, {
      name: "Bob B1",
      email: "b1@example.com",
      preferredChannel: "email",
    });
    const pB2 = await harness.createPlayer(league.id, {
      name: "Ben B2",
      email: "b2@example.com",
      preferredChannel: "email",
    });
    const pCBye = await harness.createPlayer(league.id, {
      name: "Cara ByeTeam",
      email: "cbye@example.com",
      preferredChannel: "email",
    });

    const season = await harness.createSeason(league.id, {
      name: "Spring Teams",
      startDate: "2026-05-05",
      endDate: "2026-05-19",
      initialDates: ["2026-05-05", "2026-05-12"],
    });
    const teamA = await harness.createTeam(league.id, season.season.id, "Alpha");
    const teamB = await harness.createTeam(league.id, season.season.id, "Beta");
    const teamC = await harness.createTeam(league.id, season.season.id, "Gamma");

    await harness.assignPlayerToTeam(league.id, season.season.id, teamA.id, pA1.id);
    await harness.assignPlayerToTeam(league.id, season.season.id, teamA.id, pA2.id);
    await harness.assignPlayerToTeam(league.id, season.season.id, teamA.id, pABench.id);
    await harness.assignPlayerToTeam(league.id, season.season.id, teamB.id, pB1.id);
    await harness.assignPlayerToTeam(league.id, season.season.id, teamB.id, pB2.id);
    await harness.assignPlayerToTeam(league.id, season.season.id, teamC.id, pCBye.id);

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

    const lineupDetail = await harness.getLeagueDayLineup(league.id, season.season.id, day1.id);
    const tmId = lineupDetail.teamMatches[0].id;

    await harness.saveDraftLineup(league.id, season.season.id, day1.id, {
      teamLines: [
        {
          teamMatchId: tmId,
          lineNumber: 1,
          court: "Court 1",
          startTime: "18:30",
          sideAPlayerIds: [pA1.id, pA2.id],
          sideBPlayerIds: [pB1.id, pB2.id],
        },
      ],
    });
    await harness.publishLeagueDayLineup(league.id, season.season.id, day1.id);

    harness.notifications.clear();
    const cancelResult = await harness.cancelLeagueDay(league.id, season.season.id, day1.id, {
      notes: "Lightning delay cancelled play",
    });

    expect(cancelResult.recipientScope).toBe("scheduled_players");
    expect(cancelResult.targetedPlayers).toBe(4);
    expect(cancelResult.sentCount).toBe(4);

    const notifiedEmails = harness.notifications.messages.map((m) => m.to);
    expect(notifiedEmails.toSorted()).toEqual([
      "a1@example.com",
      "a2@example.com",
      "b1@example.com",
      "b2@example.com",
    ]);
    expect(notifiedEmails).not.toContain("abench@example.com");
    expect(notifiedEmails).not.toContain("cbye@example.com");
    expect(harness.notifications.messages.every((m) => m.type === "league_day_cancelled")).toBe(
      true,
    );

    const afterLineup = await harness.getLeagueDayLineup(league.id, season.season.id, day1.id);
    expect(afterLineup.leagueDay.status).toBe("cancelled");
    expect(afterLineup.leagueDay.notes).toBe("Lightning delay cancelled play");

    await expect(
      harness.saveDraftLineup(league.id, season.season.id, day1.id, { teamLines: [] }),
    ).rejects.toSatisfy((err: unknown) => toAppError(err).code === "CONFLICT");
  });

  it("reschedules an unpublished League Day (including reopening a cancelled day), prevents duplicate dates, notifies enrolled active Players in League Timezone, and updates scheduler timing", async () => {
    harness = createTestHarness({ now: "2026-03-01T14:00:00.000Z" });
    const league = await setupRainoutLeague(harness, {
      format: "pool",
      discipline: "singles",
      timezone: "America/New_York",
      defaultVenue: "Oakridge Tennis Center",
      defaultCourtSlots: [{ court: "Court 1", startTime: "18:30" }],
    });

    const alice = await harness.createPlayer(league.id, {
      name: "Alice Mercer",
      email: "alice@example.com",
      preferredChannel: "email",
    });
    const bob = await harness.createPlayer(league.id, {
      name: "Bob Grant",
      phone: "555-800-0002",
      preferredChannel: "sms",
    });
    const subEve = await harness.createPlayer(league.id, {
      name: "Eve Sub",
      email: "eve.sub@example.com",
      preferredChannel: "email",
      isSubList: true,
    });

    const season = await harness.createSeason(league.id, {
      name: "Early Spring",
      startDate: "2026-03-07",
      endDate: "2026-03-21",
      // 2026-03-07 is EST (UTC-5); 2026-03-14 is EDT (UTC-4) after US DST spring-forward!
      initialDates: ["2026-03-07", "2026-03-21"],
    });
    await harness.enrollPoolPlayers(league.id, season.season.id, [alice.id, bob.id]);
    await harness.enrollSeasonSubPlayers(league.id, season.season.id, [subEve.id]);

    const day1 = season.leagueDays[0];

    // Cannot reschedule onto an existing League Day's date in the same Season.
    await expect(
      harness.rescheduleLeagueDay(league.id, season.season.id, day1.id, {
        date: "2026-03-21",
      }),
    ).rejects.toSatisfy(
      (err: unknown) => toAppError(err).code === "CONFLICT" && toAppError(err).field === "date",
    );

    // First cancel day1 (e.g. storm warning), then reschedule it onto 2026-03-14 with indoor courts & later time.
    await harness.cancelLeagueDay(league.id, season.season.id, day1.id, {
      notes: "Outdoor rainout",
    });
    harness.notifications.clear();

    const res = await harness.rescheduleLeagueDay(league.id, season.season.id, day1.id, {
      date: "2026-03-14",
      venue: "Oakridge Indoor Bubble",
      courtSlots: [{ court: "Indoor 1", startTime: "19:30" }],
      notes: "Moved indoors after rainout",
    });

    expect(res.recipientScope).toBe("enrolled_active_players");
    expect(res.targetedPlayers).toBe(2);
    expect(res.sentCount).toBe(2);
    expect(res.leagueDay).toMatchObject({
      id: day1.id,
      date: "2026-03-14",
      status: "rescheduled",
      rescheduledFromDate: "2026-03-07",
      venue: "Oakridge Indoor Bubble",
      courtSlots: [{ court: "Indoor 1", startTime: "19:30" }],
      notes: "Moved indoors after rainout",
      isVenueOverridden: true,
      isCourtSlotsOverridden: true,
    });

    // Verify notification payload includes EDT timezone abbreviation and new date/time.
    expect(harness.notifications.messages.every((m) => m.type === "league_day_rescheduled")).toBe(
      true,
    );
    const aliceNotice = harness.notifications.messages.find((m) => m.to === "alice@example.com");
    expect(aliceNotice?.body).toContain("Sat, Mar 14, 2026");
    expect(aliceNotice?.body).toContain("Oakridge Indoor Bubble");
    expect(aliceNotice?.body).toContain("7:30 PM EDT");

    // Verify persisted delivery log has league_day_rescheduled.
    const deliveries = harness.db
      .select()
      .from(notificationDelivery)
      .where(eq(notificationDelivery.leagueDayId, day1.id))
      .all();
    expect(
      deliveries.some(
        (d) => d.notificationType === "league_day_rescheduled" && d.status === "sent",
      ),
    ).toBe(true);

    // Scheduler now evaluates the reopened rescheduled day against its NEW date (2026-03-14).
    harness.notifications.clear();
    harness.clock.setNow("2026-03-05T15:00:00.000Z"); // 9 days before 2026-03-14 (> defaultAskDaysBefore 5)
    const earlyTick = await harness.runSchedulerTick({ leagueId: league.id });
    expect(earlyTick.asksSent).toBe(0);

    harness.clock.setNow("2026-03-09T15:00:00.000Z"); // 5 days before 2026-03-14
    const askTick = await harness.runSchedulerTick({ leagueId: league.id });
    expect(askTick.asksSent).toBe(1);
    expect(askTick.dispatchedDays[0]?.leagueDayId).toBe(day1.id);

    // Player magic link can now submit Availability for the rescheduled day and sees EDT times.
    const anon = harness.createVisitor();
    const portal = await anon.getPlayerPortalByToken(alice.magicToken!);
    expect(portal.status).toBe("valid");
    if (portal.status !== "valid") {
      throw new Error("Expected valid portal");
    }
    expect(portal.nextLeagueDay?.id).toBe(day1.id);
    expect(portal.nextLeagueDay?.status).toBe("rescheduled");
    expect(portal.nextLeagueDay?.rescheduledFromDate).toBe("2026-03-07");
    expect(portal.nextLeagueDay?.formattedRescheduledFromDate).toBe("Sat, Mar 7, 2026");
    expect(portal.nextLeagueDay?.formattedDate).toBe("Sat, Mar 14, 2026");
    expect(portal.nextLeagueDay?.timezoneAbbr).toBe("EDT");
    expect(portal.nextLeagueDay?.courtSlots[0]?.formattedTime).toBe("7:30 PM EDT");

    const submitted = await anon.submitPlayerAvailability(alice.magicToken!, day1.id, "yes");
    expect(submitted.response).toBe("yes");
  });

  it("reschedules a published Pool League Day, notifies ONLY scheduled Players, updates Match slots, and reflects new date/time in League Timezone across organizer, magic-link, and read-only Season views", async () => {
    harness = createTestHarness({ now: "2026-05-01T14:00:00.000Z" });
    const league = await setupRainoutLeague(harness, {
      format: "pool",
      discipline: "singles",
      timezone: "America/Los_Angeles",
      defaultVenue: "Pacific Park Courts",
      defaultCourtSlots: [{ court: "Court 1", startTime: "18:00" }],
    });

    const p1 = await harness.createPlayer(league.id, {
      name: "Player One",
      email: "p1@example.com",
      preferredChannel: "email",
    });
    const p2 = await harness.createPlayer(league.id, {
      name: "Player Two",
      email: "p2@example.com",
      preferredChannel: "email",
    });
    const pBye = await harness.createPlayer(league.id, {
      name: "Player Bye",
      email: "pbye@example.com",
      preferredChannel: "email",
    });
    const subScheduled = await harness.createPlayer(league.id, {
      name: "Sub Scheduled",
      email: "subsched@example.com",
      preferredChannel: "email",
      isSubList: true,
    });

    const season = await harness.createSeason(league.id, {
      name: "West Coast Pool",
      startDate: "2026-05-05",
      endDate: "2026-05-26",
      initialDates: ["2026-05-05", "2026-05-12"],
    });
    await harness.enrollPoolPlayers(league.id, season.season.id, [p1.id, p2.id, pBye.id]);
    await harness.enrollSeasonSubPlayers(league.id, season.season.id, [subScheduled.id]);

    const day1 = season.leagueDays[0];
    const day2 = season.leagueDays[1];

    // Save and publish Pool Lineup on day1: p1 vs subScheduled on Court 1, pBye on Bye (p2 unscheduled).
    await harness.saveDraftLineup(league.id, season.season.id, day1.id, {
      poolMatches: [
        {
          court: "Court 1",
          startTime: "18:00",
          sideAPlayerIds: [p1.id],
          sideBPlayerIds: [p2.id],
        },
      ],
      poolByePlayerIds: [pBye.id],
    });
    await harness.publishLeagueDayLineup(league.id, season.season.id, day1.id);

    // Reschedule day1 past day2 to 2026-05-15 at 19:15 in America/Los_Angeles (PDT).
    harness.notifications.clear();
    const res = await harness.rescheduleLeagueDay(league.id, season.season.id, day1.id, {
      date: "2026-05-15",
      venue: "Pacific Indoor Club",
      courtSlots: [{ court: "Indoor A", startTime: "19:15" }],
      notes: "Rain makeup Friday evening",
    });

    expect(res.recipientScope).toBe("scheduled_players");
    expect(res.targetedPlayers).toBe(2);
    expect(res.sentCount).toBe(2);
    expect(harness.notifications.messages.map((m) => m.to).toSorted()).toEqual([
      "p1@example.com",
      "p2@example.com",
    ]);
    expect(harness.notifications.messages.map((m) => m.to)).not.toContain("pbye@example.com");
    expect(harness.notifications.messages.map((m) => m.to)).not.toContain("subsched@example.com");

    const p1Msg = harness.notifications.messages.find((m) => m.to === "p1@example.com");
    expect(p1Msg?.type).toBe("league_day_rescheduled");
    expect(p1Msg?.body).toContain("Fri, May 15, 2026");
    expect(p1Msg?.body).toContain("Indoor A at 7:15 PM PDT");

    // Organizer views reflect the new date, court, and time in America/Los_Angeles.
    const seasonDetail = await harness.getSeasonDetail(league.id, season.season.id);
    // Chronological order now puts day2 (2026-05-12) before rescheduled day1 (2026-05-15).
    expect(seasonDetail.leagueDays.map((d) => d.id)).toEqual([day2.id, day1.id]);
    const orgDay1 = seasonDetail.leagueDays.find((d) => d.id === day1.id)!;
    expect(orgDay1.status).toBe("rescheduled");
    expect(orgDay1.rescheduledFromDate).toBe("2026-05-05");
    expect(orgDay1.courtSlots).toEqual([{ court: "Indoor A", startTime: "19:15" }]);

    const lineupAfter = await harness.getLeagueDayLineup(league.id, season.season.id, day1.id);
    expect(lineupAfter.leagueDay.formattedDate).toBe("Fri, May 15, 2026");
    expect(lineupAfter.leagueDay.timezoneAbbr).toBe("PDT");
    expect(lineupAfter.poolMatches[0]?.court).toBe("Indoor A");
    expect(lineupAfter.poolMatches[0]?.startTime).toBe("19:15");
    expect(lineupAfter.poolMatches[0]?.formattedTime).toBe("7:15 PM PDT");

    // Player magic-link lookahead & assignment reflect chronological order & PDT time.
    const anon = harness.createVisitor();
    const portal = await anon.getPlayerPortalByToken(p1.magicToken!);
    expect(portal.status).toBe("valid");
    if (portal.status !== "valid") {
      throw new Error("Expected valid portal");
    }
    expect(portal.nextLeagueDay?.id).toBe(day2.id); // May 12 is now sooner than May 15
    const rescheduledLookahead = portal.futureLeagueDays.find((d) => d.id === day1.id)!;
    expect(rescheduledLookahead.status).toBe("rescheduled");
    expect(rescheduledLookahead.formattedDate).toBe("Fri, May 15, 2026");
    expect(rescheduledLookahead.timezoneAbbr).toBe("PDT");
    expect(rescheduledLookahead.playerAssignment).toMatchObject({
      kind: "match",
      court: "Indoor A",
      startTime: "19:15",
      formattedTime: "7:15 PM PDT",
    });

    // Read-only Season link reflects rescheduled day, court, time, and published Lineup in PDT.
    const publicSeason = await anon.getPublicSeasonByToken(season.season.shareToken);
    expect(publicSeason.status).toBe("valid");
    if (publicSeason.status !== "valid") {
      throw new Error("Expected valid public season");
    }
    expect(publicSeason.leagueDays.map((d) => d.id)).toEqual([day2.id, day1.id]);
    const publicRescheduled = publicSeason.leagueDays.find((d) => d.id === day1.id)!;
    expect(publicRescheduled.status).toBe("rescheduled");
    expect(publicRescheduled.rescheduledFromDate).toBe("2026-05-05");
    expect(publicRescheduled.formattedRescheduledFromDate).toBe("Tue, May 5, 2026");
    expect(publicRescheduled.formattedDate).toBe("Fri, May 15, 2026");
    expect(publicRescheduled.venue).toBe("Pacific Indoor Club");
    expect(publicRescheduled.courtSlots[0]).toMatchObject({
      court: "Indoor A",
      startTime: "19:15",
      formattedTime: "7:15 PM",
    });
    expect(publicRescheduled.publishedLineup?.poolMatches[0]).toMatchObject({
      court: "Indoor A",
      startTime: "19:15",
      formattedTime: "7:15 PM PDT",
    });
  });
});
