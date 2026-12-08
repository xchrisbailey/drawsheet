import { eq } from "drizzle-orm";
import { afterEach, describe, expect, it } from "vite-plus/test";
import { toAppError } from "#/server/errors.ts";
import { leagueDay } from "#/server/schema.ts";
import type { TestHarness } from "#/server/test-harness.ts";
import { createTestHarness } from "#/server/test-harness.ts";

async function setupLeagueWithSeason(
  harness: TestHarness,
  options?: {
    email?: string;
    name?: string;
    leagueName?: string;
    format?: "team" | "pool";
    timezone?: string;
    askDaysBefore?: number;
    reminderDaysBefore?: number;
  },
) {
  await harness.signUp({
    name: options?.name ?? "Claire Vance",
    email: options?.email ?? "claire@clubtennis.org",
    password: "topspin-lob-99",
  });
  const format = options?.format ?? "pool";
  return harness.createLeague({
    name: options?.leagueName ?? "Tuesday Night Tennis",
    discipline: "doubles",
    format,
    timezone: options?.timezone ?? "America/New_York",
    defaultVenue: "Oakridge Tennis Center",
    defaultCourtSlots: [
      { court: "Court 1", startTime: "18:30" },
      { court: "Court 2", startTime: "19:45" },
    ],
    teamLinesPerMatch: format === "team" ? 3 : null,
    teamStandingsMode: format === "team" ? "team_match_wins" : null,
    defaultAskDaysBefore: options?.askDaysBefore ?? 5,
    defaultReminderDaysBefore: options?.reminderDaysBefore ?? 2,
  });
}

describe("availability loop, lookahead & automated reminders application seam", () => {
  let harness: TestHarness | undefined;

  afterEach(() => {
    harness?.close();
    harness = undefined;
  });

  it("opens a Player's magic link with the next upcoming League Day plus Season lookahead, records Yes/No/Maybe responses, and enforces roster/day guards", async () => {
    // 2026-05-04T14:00:00Z = 10:00 AM EDT on 2026-05-04 in America/New_York.
    harness = createTestHarness({ now: "2026-05-04T14:00:00.000Z" });
    const league = await setupLeagueWithSeason(harness, {
      format: "pool",
      timezone: "America/New_York",
    });

    const alice = await harness.createPlayer(league.id, {
      name: "Alice Mercer",
      email: "alice@example.com",
      phone: "555-201-0001",
      preferredChannel: "both",
      skillLabel: "4.0",
    });
    const subEve = await harness.createPlayer(league.id, {
      name: "Eve Sub",
      email: "eve@example.com",
      preferredChannel: "email",
      isSubList: true,
    });
    const unenrolledRegular = await harness.createPlayer(league.id, {
      name: "Frank Unenrolled",
      email: "frank@example.com",
      preferredChannel: "email",
    });

    const season = await harness.createSeason(league.id, {
      name: "Spring 2026",
      startDate: "2026-04-28",
      endDate: "2026-05-26",
      scheduleGenerator: {
        weekdays: [2], // Tuesdays: 2026-04-28 (past), 2026-05-05, 2026-05-12, 2026-05-19, 2026-05-26
        intervalWeeks: 1,
      },
    });
    await harness.enrollPoolPlayers(league.id, season.season.id, [alice.id]);

    const pastDay = season.leagueDays.find((d) => d.date === "2026-04-28")!;
    const day1 = season.leagueDays.find((d) => d.date === "2026-05-05")!;
    const day2 = season.leagueDays.find((d) => d.date === "2026-05-12")!;
    const day3 = season.leagueDays.find((d) => d.date === "2026-05-19")!;
    const day4 = season.leagueDays.find((d) => d.date === "2026-05-26")!;

    // Simulate a cancelled League Day on day3 to verify nextLeagueDay skips cancelled days.
    harness.db
      .update(leagueDay)
      .set({ status: "cancelled" })
      .where(eq(leagueDay.id, day3.id))
      .run();

    const anon = harness.createVisitor();
    const portal = await anon.getPlayerPortalByToken(alice.magicToken!);
    expect(portal.status).toBe("valid");
    if (portal.status !== "valid") {
      throw new Error("Expected valid portal");
    }

    // Past date (2026-04-28) is omitted; nextLeagueDay is 2026-05-05; remaining days include 05-12, 05-19 (cancelled), 05-26.
    expect(portal.nextLeagueDay?.id).toBe(day1.id);
    expect(portal.nextLeagueDay?.availability).toBeNull();
    expect(portal.futureLeagueDays.map((d) => d.date)).toEqual([
      "2026-05-12",
      "2026-05-19",
      "2026-05-26",
    ]);

    // Alice taps Yes for the next upcoming League Day, Maybe for May 12, and No (vacation) for May 26.
    const resYes = await anon.submitPlayerAvailability(alice.magicToken!, day1.id, "yes");
    expect(resYes.response).toBe("yes");

    harness.clock.advanceBy(10_000);
    const resMaybe = await anon.submitPlayerAvailability(alice.magicToken!, day2.id, "maybe");
    expect(resMaybe.response).toBe("maybe");

    harness.clock.advanceBy(10_000);
    const resNo = await anon.submitPlayerAvailability(alice.magicToken!, day4.id, "no");
    expect(resNo.response).toBe("no");

    // Re-opening the magic link shows persisted Yes / Maybe / No answers.
    const reloaded = await anon.getPlayerPortalByToken(alice.magicToken!);
    expect(reloaded.status).toBe("valid");
    if (reloaded.status !== "valid") {
      throw new Error("Expected valid portal");
    }
    expect(reloaded.nextLeagueDay?.availability).toBe("yes");
    expect(reloaded.futureLeagueDays.find((d) => d.id === day2.id)?.availability).toBe("maybe");
    expect(reloaded.futureLeagueDays.find((d) => d.id === day4.id)?.availability).toBe("no");

    // Updating an existing response (Maybe -> Yes) overwrites cleanly.
    await anon.submitPlayerAvailability(alice.magicToken!, day2.id, "yes");
    const afterChange = await anon.getPlayerPortalByToken(alice.magicToken!);
    if (afterChange.status !== "valid") {
      throw new Error("Expected valid portal");
    }
    expect(afterChange.futureLeagueDays.find((d) => d.id === day2.id)?.availability).toBe("yes");

    // Sub List players do not get routine availability lists and cannot submit routine availability.
    const subPortal = await anon.getPlayerPortalByToken(subEve.magicToken!);
    expect(subPortal.status).toBe("valid");
    if (subPortal.status !== "valid") {
      throw new Error("Expected valid sub portal");
    }
    expect(subPortal.nextLeagueDay).toBeNull();
    expect(subPortal.futureLeagueDays).toEqual([]);
    await expect(
      anon.submitPlayerAvailability(subEve.magicToken!, day1.id, "yes"),
    ).rejects.toSatisfy((err: unknown) => toAppError(err).code === "FORBIDDEN");

    // Unenrolled regular player cannot submit availability for a Season they aren't enrolled in.
    await expect(
      anon.submitPlayerAvailability(unenrolledRegular.magicToken!, day1.id, "yes"),
    ).rejects.toSatisfy((err: unknown) => toAppError(err).code === "FORBIDDEN");

    // Past and cancelled League Days cannot be submitted to.
    await expect(
      anon.submitPlayerAvailability(alice.magicToken!, pastDay.id, "yes"),
    ).rejects.toSatisfy((err: unknown) => toAppError(err).code === "CONFLICT");
    await expect(
      anon.submitPlayerAvailability(alice.magicToken!, day3.id, "yes"),
    ).rejects.toSatisfy((err: unknown) => toAppError(err).code === "CONFLICT");

    // Invalid token is rejected.
    await expect(anon.submitPlayerAvailability("bad-token", day1.id, "yes")).rejects.toSatisfy(
      (err: unknown) => toAppError(err).code === "NOT_FOUND",
    );
  });

  it("displays Yes, Maybe (unconfirmed), No, and non-responder groups on a League Day, sends manual asks & Maybe-inclusive reminders, and strictly excludes Sub List players", async () => {
    harness = createTestHarness({ now: "2026-05-01T14:00:00.000Z" });
    const league = await setupLeagueWithSeason(harness, {
      format: "team",
      timezone: "America/New_York",
    });

    const pYes = await harness.createPlayer(league.id, {
      name: "Alice Yes",
      email: "alice@example.com",
      preferredChannel: "email",
    });
    const pMaybe = await harness.createPlayer(league.id, {
      name: "Bob Maybe",
      phone: "555-301-0002",
      preferredChannel: "sms",
    });
    const pNo = await harness.createPlayer(league.id, {
      name: "Cara No",
      email: "cara@example.com",
      phone: "555-301-0003",
      preferredChannel: "both",
    });
    const pSilent = await harness.createPlayer(league.id, {
      name: "Dan Silent",
      email: "dan@example.com",
      phone: "555-301-0004",
      preferredChannel: "both",
    });
    const pSub = await harness.createPlayer(league.id, {
      name: "Eve Sub",
      email: "eve.sub@example.com",
      phone: "555-301-0005",
      preferredChannel: "both",
      isSubList: true,
    });

    const season = await harness.createSeason(league.id, {
      name: "Spring Teams",
      startDate: "2026-05-05",
      endDate: "2026-05-19",
      initialDates: ["2026-05-05", "2026-05-12"],
    });
    const aces = await harness.createTeam(league.id, season.season.id, "Aces");
    const volley = await harness.createTeam(league.id, season.season.id, "Volley");
    await harness.assignPlayerToTeam(league.id, season.season.id, aces.id, pYes.id);
    await harness.assignPlayerToTeam(league.id, season.season.id, aces.id, pMaybe.id);
    await harness.assignPlayerToTeam(league.id, season.season.id, volley.id, pNo.id);
    await harness.assignPlayerToTeam(league.id, season.season.id, volley.id, pSilent.id);

    const day1 = season.leagueDays[0];

    // Outsider Organizer cannot read or dispatch availability.
    const outsider = harness.createVisitor();
    await outsider.signUp({
      name: "Sam Outsider",
      email: "sam@other.org",
      password: "slice-backhand-22",
    });
    await expect(
      outsider.getLeagueDayAvailability(league.id, season.season.id, day1.id),
    ).rejects.toSatisfy((err: unknown) => toAppError(err).code === "FORBIDDEN");
    await expect(
      outsider.sendLeagueDayAvailabilityAsk(league.id, season.season.id, day1.id),
    ).rejects.toSatisfy((err: unknown) => toAppError(err).code === "FORBIDDEN");

    // 1. Organizer manually triggers "Send ask now".
    const askResult = await harness.sendLeagueDayAvailabilityAsk(
      league.id,
      season.season.id,
      day1.id,
    );
    expect(askResult.kind).toBe("ask");
    expect(askResult.targetedPlayers).toBe(4);
    expect(askResult.sentCount).toBe(6); // Alice(1 email) + Bob(1 sms) + Cara(2) + Dan(2) = 6

    // Sub List player Eve is strictly excluded from routine weekly asks.
    const askRecipients = harness.notifications.messages.map((m) => m.to);
    expect(askRecipients).not.toContain("eve.sub@example.com");
    expect(askRecipients).not.toContain("555-301-0005");
    expect(askRecipients).toContain("alice@example.com");
    expect(askRecipients).toContain("555-301-0002");
    expect(askRecipients).toContain("cara@example.com");
    expect(askRecipients).toContain("555-301-0003");
    expect(harness.notifications.messages.every((m) => m.type === "availability_ask")).toBe(true);
    // Magic link URL is included in the message links.
    const aliceMsg = harness.notifications.messages.find((m) => m.to === "alice@example.com");
    expect(aliceMsg?.links?.[0]?.url).toContain(`/p/${encodeURIComponent(pYes.magicToken!)}`);

    // 2. Players respond: Alice=Yes, Bob=Maybe, Cara=No, Dan=no reply.
    const anon = harness.createVisitor();
    await anon.submitPlayerAvailability(pYes.magicToken!, day1.id, "yes");
    await anon.submitPlayerAvailability(pMaybe.magicToken!, day1.id, "maybe");
    await anon.submitPlayerAvailability(pNo.magicToken!, day1.id, "no");

    const dayView = await harness.getLeagueDayAvailability(league.id, season.season.id, day1.id);
    expect(dayView.counts).toMatchObject({
      totalRoster: 4,
      yes: 1,
      maybe: 1,
      no: 1,
      nonResponder: 1,
      sent: 4,
      failed: 0,
      optedOut: 0,
    });
    expect(dayView.groups.yes.map((p) => p.playerId)).toEqual([pYes.id]);
    expect(dayView.groups.maybe.map((p) => p.playerId)).toEqual([pMaybe.id]);
    expect(dayView.groups.no.map((p) => p.playerId)).toEqual([pNo.id]);
    expect(dayView.groups.nonResponder.map((p) => p.playerId)).toEqual([pSilent.id]);
    expect(dayView.players.every((p) => p.playerId !== pSub.id)).toBe(true);

    // 3. Organizer clicks "Remind non-responders": ONLY Dan (non-responder) and Bob (Maybe) are nudged.
    harness.notifications.clear();
    harness.clock.advanceBy(60_000);
    const remindResult = await harness.remindLeagueDayNonResponders(
      league.id,
      season.season.id,
      day1.id,
    );
    expect(remindResult.kind).toBe("reminder");
    expect(remindResult.targetedPlayers).toBe(2); // Bob (maybe) + Dan (non-responder)
    expect(remindResult.sentCount).toBe(3); // Bob(sms: 1) + Dan(both: 2)

    const reminderTargets = harness.notifications.messages.map((m) => m.to);
    expect(reminderTargets).toContain("555-301-0002"); // Bob (Maybe)
    expect(reminderTargets).toContain("dan@example.com"); // Dan
    expect(reminderTargets).toContain("555-301-0004"); // Dan
    expect(reminderTargets).not.toContain("alice@example.com"); // Yes excluded
    expect(reminderTargets).not.toContain("cara@example.com"); // No excluded
    expect(reminderTargets).not.toContain("555-301-0003"); // No excluded
    expect(reminderTargets).not.toContain("eve.sub@example.com"); // Sub List excluded
    expect(reminderTargets).not.toContain("555-301-0005"); // Sub List excluded
    expect(harness.notifications.messages.every((m) => m.type === "availability_reminder")).toBe(
      true,
    );
  });

  it("persists Sent, Failed, and Opted out / STOP delivery statuses, never messages opted-out channels again, and respects Sub List transitions", async () => {
    harness = createTestHarness({ now: "2026-05-01T14:00:00.000Z" });
    const league = await setupLeagueWithSeason(harness, {
      format: "pool",
      timezone: "America/New_York",
    });

    const pSent = await harness.createPlayer(league.id, {
      name: "Alice Sent",
      email: "alice.sent@example.com",
      preferredChannel: "email",
    });
    const pFailed = await harness.createPlayer(league.id, {
      name: "Bob Failed",
      phone: "555-401-0002",
      preferredChannel: "sms",
    });
    const pOptOutSmsOnly = await harness.createPlayer(league.id, {
      name: "Cara BothOptOut",
      email: "cara.ok@example.com",
      phone: "555-401-0003",
      preferredChannel: "both",
    });
    const pFullStop = await harness.createPlayer(league.id, {
      name: "Dan Stop",
      phone: "555-401-0004",
      preferredChannel: "sms",
    });
    const pMovedToSub = await harness.createPlayer(league.id, {
      name: "Evan Demoted",
      email: "evan.moved@example.com",
      preferredChannel: "email",
    });

    const season = await harness.createSeason(league.id, {
      name: "Pool Spring",
      startDate: "2026-05-05",
      endDate: "2026-05-19",
      initialDates: ["2026-05-05", "2026-05-12"],
    });
    await harness.enrollPoolPlayers(league.id, season.season.id, [
      pSent.id,
      pFailed.id,
      pOptOutSmsOnly.id,
      pFullStop.id,
      pMovedToSub.id,
    ]);

    // Move Evan onto Sub List after Season enrollment — must be excluded from routine asks/reminders.
    await harness.setPlayerSubList(league.id, pMovedToSub.id, true);

    // Configure transport failure and STOP opt-outs.
    harness.notifications.failFor("555-401-0002");
    harness.notifications.optOut("555-401-0003");
    harness.notifications.optOut("555-401-0004");

    const day1 = season.leagueDays[0];
    const day2 = season.leagueDays[1];

    const askSummary = await harness.sendLeagueDayAvailabilityAsk(
      league.id,
      season.season.id,
      day1.id,
    );
    expect(askSummary).toMatchObject({
      targetedPlayers: 4, // excludes pMovedToSub
      sentCount: 2, // Alice email + Cara email
      failedCount: 1, // Bob sms
      optedOutCount: 2, // Cara sms + Dan sms
    });

    // Verify Organizer League Day view surfaces Sent, Failed, and Opted out / STOP per player.
    const day1View = await harness.getLeagueDayAvailability(league.id, season.season.id, day1.id);
    expect(day1View.counts).toMatchObject({
      totalRoster: 4,
      sent: 2,
      failed: 1,
      optedOut: 1,
    });

    const aliceRow = day1View.players.find((p) => p.playerId === pSent.id);
    expect(aliceRow?.deliveryStatus).toBe("sent");
    expect(aliceRow?.channelDeliveries).toEqual([
      expect.objectContaining({ channel: "email", status: "sent" }),
    ]);

    const bobRow = day1View.players.find((p) => p.playerId === pFailed.id);
    expect(bobRow?.deliveryStatus).toBe("failed");
    expect(bobRow?.channelDeliveries).toEqual([
      expect.objectContaining({
        channel: "sms",
        status: "failed",
        error: "Simulated delivery failure",
      }),
    ]);

    const caraRow = day1View.players.find((p) => p.playerId === pOptOutSmsOnly.id);
    expect(caraRow?.smsOptedOut).toBe(true);
    expect(caraRow?.emailOptedOut).toBe(false);
    expect(caraRow?.deliveryStatus).toBe("sent");
    expect(caraRow?.channelDeliveries).toEqual(
      expect.arrayContaining([
        expect.objectContaining({ channel: "sms", status: "opted_out" }),
        expect.objectContaining({ channel: "email", status: "sent" }),
      ]),
    );

    const danRow = day1View.players.find((p) => p.playerId === pFullStop.id);
    expect(danRow?.smsOptedOut).toBe(true);
    expect(danRow?.deliveryStatus).toBe("opted_out");

    // On subsequent reminder (and on Day 2), opted-out SMS channels must NEVER be sent to transport again!
    harness.notifications.clear();
    harness.clock.advanceBy(60_000);
    const remindSummary = await harness.remindLeagueDayNonResponders(
      league.id,
      season.season.id,
      day1.id,
    );
    expect(remindSummary.skippedOptedOutChannelCount).toBe(2); // Cara SMS + Dan SMS skipped before transport

    const transportRecipientsOnRemind = harness.notifications.messages.map((m) => m.to);
    expect(transportRecipientsOnRemind).not.toContain("555-401-0003");
    expect(transportRecipientsOnRemind).not.toContain("555-401-0004");
    expect(transportRecipientsOnRemind).not.toContain("evan.moved@example.com");
    // Cara's active email channel STILL receives the reminder.
    expect(transportRecipientsOnRemind).toContain("cara.ok@example.com");

    // Check Day 2 as well: Dan's STOP is persisted in DB so transport is never called for him.
    harness.notifications.clear();
    await harness.sendLeagueDayAvailabilityAsk(league.id, season.season.id, day2.id);
    const day2Recipients = harness.notifications.messages.map((m) => m.to);
    expect(day2Recipients).not.toContain("555-401-0003");
    expect(day2Recipients).not.toContain("555-401-0004");
    const day2View = await harness.getLeagueDayAvailability(league.id, season.season.id, day2.id);
    expect(day2View.players.find((p) => p.playerId === pFullStop.id)?.deliveryStatus).toBe(
      "opted_out",
    );
  });

  it("evaluates upcoming League Days in each League's Timezone and idempotently dispatches automated asks and Maybe-inclusive reminders without duplicate sends", async () => {
    // 2026-05-06T16:00:00Z:
    // - Asia/Tokyo (UTC+9) = 2026-05-07 01:00 (5 days before 2026-05-12)
    // - America/New_York (EDT, UTC-4) = 2026-05-06 12:00 (6 days before 2026-05-12)
    harness = createTestHarness({ now: "2026-05-06T16:00:00.000Z" });

    const tokyoLeague = await setupLeagueWithSeason(harness, {
      email: "org@clubtennis.org",
      leagueName: "Tokyo Morning Singles",
      format: "pool",
      timezone: "Asia/Tokyo",
      askDaysBefore: 5,
      reminderDaysBefore: 2,
    });
    const nyLeague = await harness.createLeague({
      name: "NY Evening Pool",
      discipline: "doubles",
      format: "pool",
      timezone: "America/New_York",
      defaultVenue: "Central Park",
      defaultCourtSlots: [{ court: "Court 1", startTime: "18:30" }],
      defaultAskDaysBefore: 5,
      defaultReminderDaysBefore: 2,
    });

    // Tokyo player
    const kenji = await harness.createPlayer(tokyoLeague.id, {
      name: "Kenji Sato",
      email: "kenji@tokyo.example.com",
      preferredChannel: "email",
    });
    const tokyoSeason = await harness.createSeason(tokyoLeague.id, {
      name: "Tokyo May",
      startDate: "2026-05-12",
      endDate: "2026-05-26",
      initialDates: ["2026-05-12"],
    });
    await harness.enrollPoolPlayers(tokyoLeague.id, tokyoSeason.season.id, [kenji.id]);

    // NY players: Yes, Maybe, Non-responder, Sub List, and Cancelled day
    const nyYes = await harness.createPlayer(nyLeague.id, {
      name: "NY Yes",
      email: "ny.yes@example.com",
      preferredChannel: "email",
    });
    const nyMaybe = await harness.createPlayer(nyLeague.id, {
      name: "NY Maybe",
      email: "ny.maybe@example.com",
      preferredChannel: "email",
    });
    const nySilent = await harness.createPlayer(nyLeague.id, {
      name: "NY Silent",
      email: "ny.silent@example.com",
      preferredChannel: "email",
    });
    const nySub = await harness.createPlayer(nyLeague.id, {
      name: "NY Sub",
      email: "ny.sub@example.com",
      preferredChannel: "email",
      isSubList: true,
    });
    const nySeason = await harness.createSeason(nyLeague.id, {
      name: "NY May",
      startDate: "2026-05-12",
      endDate: "2026-05-26",
      initialDates: ["2026-05-12", "2026-05-19"],
    });
    await harness.enrollPoolPlayers(nyLeague.id, nySeason.season.id, [
      nyYes.id,
      nyMaybe.id,
      nySilent.id,
    ]);
    const nyDay1 = nySeason.leagueDays.find((d) => d.date === "2026-05-12")!;
    const nyCancelledDay = nySeason.leagueDays.find((d) => d.date === "2026-05-19")!;
    harness.db
      .update(leagueDay)
      .set({ status: "cancelled" })
      .where(eq(leagueDay.id, nyCancelledDay.id))
      .run();

    // Tick 1 at 2026-05-06T16:00:00Z -> only Tokyo's ask fires (May 7 in Tokyo, May 6 in NY).
    const tick1 = await harness.runSchedulerTick();
    expect(tick1.asksSent).toBe(1);
    expect(tick1.remindersSent).toBe(0);
    expect(harness.notifications.messages.map((m) => m.to)).toEqual(["kenji@tokyo.example.com"]);

    // Tick 2 five minutes later -> idempotent, zero duplicate sends.
    harness.notifications.clear();
    harness.clock.advanceBy(5 * 60_000);
    const tick2 = await harness.runSchedulerTick();
    expect(tick2.asksSent).toBe(0);
    expect(tick2.remindersSent).toBe(0);
    expect(harness.notifications.messages).toHaveLength(0);

    // Advance clock to 2026-05-07T04:30:00Z (00:30 EDT on May 7 in NY) -> NY ask fires.
    harness.clock.setNow("2026-05-07T04:30:00.000Z");
    const tick3 = await harness.runSchedulerTick();
    expect(tick3.asksSent).toBe(1);
    expect(tick3.remindersSent).toBe(0);
    const tick3Recipients = harness.notifications.messages.map((m) => m.to);
    expect(tick3Recipients).toContain("ny.yes@example.com");
    expect(tick3Recipients).toContain("ny.maybe@example.com");
    expect(tick3Recipients).toContain("ny.silent@example.com");
    expect(tick3Recipients).not.toContain("ny.sub@example.com");
    expect(tick3Recipients).not.toContain("kenji@tokyo.example.com");

    // Repeated tick on same day sends nothing.
    harness.notifications.clear();
    harness.clock.advanceBy(3_600_000);
    const tick4 = await harness.runSchedulerTick();
    expect(tick4.asksSent).toBe(0);
    expect(tick4.remindersSent).toBe(0);
    expect(harness.notifications.messages).toHaveLength(0);

    // NY responses arrive: nyYes=yes, nyMaybe=maybe, nySilent=no response; Kenji=yes.
    const anon = harness.createVisitor();
    await anon.submitPlayerAvailability(nyYes.magicToken!, nyDay1.id, "yes");
    await anon.submitPlayerAvailability(nyMaybe.magicToken!, nyDay1.id, "maybe");
    await anon.submitPlayerAvailability(kenji.magicToken!, tokyoSeason.leagueDays[0].id, "yes");

    // Advance to 2026-05-10T05:00:00Z (2 days before 2026-05-12 in both NY and Tokyo).
    // Tokyo reminder targets 0 players (Kenji already Yes); NY reminder targets nyMaybe + nySilent.
    harness.notifications.clear();
    harness.clock.setNow("2026-05-10T05:00:00.000Z");
    const tick5 = await harness.runSchedulerTick();
    expect(tick5.asksSent).toBe(0);
    expect(tick5.remindersSent).toBe(2); // Both days marked reminded, only NY has unconfirmed targets
    const tick5Recipients = harness.notifications.messages.map((m) => m.to);
    expect(tick5Recipients).toEqual(["ny.maybe@example.com", "ny.silent@example.com"]);
    expect(harness.notifications.messages.every((m) => m.type === "availability_reminder")).toBe(
      true,
    );
    expect(nySub.email).toBeTruthy();

    // Repeated tick at reminder window does NOT duplicate reminders.
    harness.notifications.clear();
    harness.clock.advanceBy(600_000);
    const tick6 = await harness.runSchedulerTick();
    expect(tick6.asksSent).toBe(0);
    expect(tick6.remindersSent).toBe(0);
    expect(harness.notifications.messages).toHaveLength(0);

    // Cancelled day (nyCancelledDay on 2026-05-19) never gets automated asks even when its window arrives.
    harness.notifications.clear();
    harness.clock.setNow("2026-05-14T14:00:00.000Z");
    const tick7 = await harness.runSchedulerTick();
    expect(tick7.asksSent).toBe(0);
    expect(tick7.remindersSent).toBe(0);
    expect(harness.notifications.messages).toHaveLength(0);
  });
});
