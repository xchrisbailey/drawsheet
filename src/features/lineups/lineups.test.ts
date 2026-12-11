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

async function setupTeamLeague(harness: TestHarness) {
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
  });

  const season = await harness.createSeason(league.id, {
    name: "Spring 2026",
    startDate: "2026-05-06",
    endDate: "2026-05-27",
    scheduleGenerator: {
      weekdays: [3],
      intervalWeeks: 1,
    },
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
    { name: "Axel Alpha", email: "axel@example.com", skillLabel: "3.5" },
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

  const gamma1 = await harness.createPlayer(league.id, {
    name: "Gina Gamma",
    email: "gina@example.com",
    preferredChannel: "email",
  });
  await harness.assignPlayerToTeam(league.id, season.season.id, teamC.id, gamma1.id);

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

  return { league, season, day1, teamA, teamB, teamC, playersA, playersB, gamma1 };
}

async function setupPoolLeague(harness: TestHarness) {
  await harness.signUp({
    name: "Claire Vance",
    email: "claire@clubtennis.org",
    password: "topspin-lob-99",
  });

  const league = await harness.createLeague({
    name: "Thursday Pool Doubles",
    discipline: "doubles",
    format: "pool",
    timezone: "America/New_York",
    defaultVenue: "Oakridge Tennis Center",
    defaultCourtSlots: [
      { court: "Court 1", startTime: "18:30" },
      { court: "Court 2", startTime: "19:45" },
    ],
    teamLinesPerMatch: null,
    teamStandingsMode: null,
    defaultAskDaysBefore: 5,
    defaultReminderDaysBefore: 2,
  });

  const season = await harness.createSeason(league.id, {
    name: "Spring 2026",
    startDate: "2026-05-07",
    endDate: "2026-05-28",
    scheduleGenerator: {
      weekdays: [4],
      intervalWeeks: 1,
    },
  });

  const poolPlayers = [];
  for (let i = 1; i <= 10; i += 1) {
    const p = await harness.createPlayer(league.id, {
      name: `Pool Player ${i}`,
      email: `pool${i}@example.com`,
      preferredChannel: "email",
      skillLabel: i <= 4 ? "4.0" : "3.5",
    });
    poolPlayers.push(p);
  }
  await harness.enrollPoolPlayers(
    league.id,
    season.season.id,
    poolPlayers.map((p) => p.id),
  );

  return { league, season, day1: season.leagueDays[0], poolPlayers };
}

describe("lineup builder, publishing, targeted changes & dropouts application seam", () => {
  let harness: TestHarness | undefined;

  afterEach(() => {
    harness?.close();
    harness = undefined;
  });

  it("displays Yes, Maybe, No, and non-responder Players alongside Team Lines and Pool court slots, and saves draft rearrangements + Pool Byes with zero notifications", async () => {
    harness = createTestHarness({ now: "2026-05-01T14:00:00.000Z" });
    const teamSetup = await setupTeamLeague(harness);
    const anon = harness.createVisitor();

    await anon.submitPlayerAvailability(
      must(teamSetup.playersA[0].magicToken),
      teamSetup.day1.id,
      "yes",
    );
    await anon.submitPlayerAvailability(
      must(teamSetup.playersA[1].magicToken),
      teamSetup.day1.id,
      "yes",
    );
    await anon.submitPlayerAvailability(
      must(teamSetup.playersA[2].magicToken),
      teamSetup.day1.id,
      "maybe",
    );
    await anon.submitPlayerAvailability(
      must(teamSetup.playersA[3].magicToken),
      teamSetup.day1.id,
      "no",
    );
    for (const p of teamSetup.playersB) {
      await anon.submitPlayerAvailability(must(p.magicToken), teamSetup.day1.id, "yes");
    }

    const initialTeamLineup = await harness.getLeagueDayLineup(
      teamSetup.league.id,
      teamSetup.season.season.id,
      teamSetup.day1.id,
    );

    expect(initialTeamLineup.leagueDay.lineupStatus).toBe("draft");
    expect(initialTeamLineup.availability.groups.yes.map((p) => p.playerId)).toContain(
      teamSetup.playersA[0].id,
    );
    expect(initialTeamLineup.availability.groups.maybe.map((p) => p.playerId)).toEqual([
      teamSetup.playersA[2].id,
    ]);
    expect(initialTeamLineup.availability.groups.no.map((p) => p.playerId)).toEqual([
      teamSetup.playersA[3].id,
    ]);
    expect(initialTeamLineup.availability.groups.nonResponder.map((p) => p.playerId)).toContain(
      teamSetup.playersA[4].id,
    );

    expect(initialTeamLineup.teamMatches).toHaveLength(1);
    const tm = initialTeamLineup.teamMatches[0];
    expect(tm.lines).toHaveLength(2);
    expect(tm.lines[0].label).toBe("Doubles 1");
    expect(tm.lines[1].label).toBe("Doubles 2");
    expect(initialTeamLineup.teamByes.map((b) => b.teamId)).toEqual([teamSetup.teamC.id]);

    const savedTeam = await harness.saveDraftLineup(
      teamSetup.league.id,
      teamSetup.season.season.id,
      teamSetup.day1.id,
      {
        teamLines: [
          {
            teamMatchId: tm.id,
            lineNumber: 1,
            court: "Court 1",
            startTime: "18:30",
            sideAPlayerIds: [teamSetup.playersA[0].id, teamSetup.playersA[1].id],
            sideBPlayerIds: [teamSetup.playersB[0].id, teamSetup.playersB[1].id],
          },
          {
            teamMatchId: tm.id,
            lineNumber: 2,
            court: "Court 2",
            startTime: "19:45",
            sideAPlayerIds: [teamSetup.playersA[2].id, teamSetup.playersA[4].id],
            sideBPlayerIds: [teamSetup.playersB[2].id, teamSetup.playersB[3].id],
          },
        ],
      },
    );

    expect(savedTeam.leagueDay.lineupStatus).toBe("draft");
    expect(savedTeam.teamMatches[0].lines[0].sideASlots.map((s) => s.player?.id)).toEqual([
      teamSetup.playersA[0].id,
      teamSetup.playersA[1].id,
    ]);
    expect(savedTeam.teamMatches[0].lines[1].sideASlots[0].availability).toBe("maybe");
    expect(harness.notifications.messages).toHaveLength(0);

    await expect(
      harness.saveDraftLineup(teamSetup.league.id, teamSetup.season.season.id, teamSetup.day1.id, {
        teamLines: [
          {
            teamMatchId: tm.id,
            lineNumber: 1,
            court: "Court 1",
            startTime: "18:30",
            sideAPlayerIds: [teamSetup.playersB[0].id, teamSetup.playersA[1].id],
            sideBPlayerIds: [teamSetup.playersA[0].id, teamSetup.playersB[1].id],
          },
        ],
      }),
    ).rejects.toSatisfy((err: unknown) => toAppError(err).code === "VALIDATION");

    await expect(
      harness.saveDraftLineup(teamSetup.league.id, teamSetup.season.season.id, teamSetup.day1.id, {
        teamLines: [
          {
            teamMatchId: tm.id,
            lineNumber: 1,
            court: "Court 1",
            startTime: "18:30",
            sideAPlayerIds: [teamSetup.playersA[0].id, teamSetup.playersA[1].id],
            sideBPlayerIds: [teamSetup.playersB[0].id, teamSetup.playersB[1].id],
          },
          {
            teamMatchId: tm.id,
            lineNumber: 2,
            court: "Court 2",
            startTime: "19:45",
            sideAPlayerIds: [teamSetup.playersA[0].id, null],
            sideBPlayerIds: [teamSetup.playersB[2].id, teamSetup.playersB[3].id],
          },
        ],
      }),
    ).rejects.toSatisfy((err: unknown) => toAppError(err).code === "VALIDATION");

    const poolHarness = createTestHarness({ now: "2026-05-01T14:00:00.000Z" });
    try {
      const poolSetup = await setupPoolLeague(poolHarness);
      const poolAnon = poolHarness.createVisitor();
      for (const p of poolSetup.poolPlayers) {
        await poolAnon.submitPlayerAvailability(must(p.magicToken), poolSetup.day1.id, "yes");
      }

      const initialPoolLineup = await poolHarness.getLeagueDayLineup(
        poolSetup.league.id,
        poolSetup.season.season.id,
        poolSetup.day1.id,
      );
      expect(initialPoolLineup.poolMatches).toHaveLength(2);
      expect(initialPoolLineup.poolMatches[0].court).toBe("Court 1");
      expect(initialPoolLineup.poolMatches[0].startTime).toBe("18:30");
      expect(initialPoolLineup.poolMatches[1].court).toBe("Court 2");
      expect(initialPoolLineup.poolMatches[1].startTime).toBe("19:45");

      const savedPool = await poolHarness.saveDraftLineup(
        poolSetup.league.id,
        poolSetup.season.season.id,
        poolSetup.day1.id,
        {
          poolMatches: [
            {
              court: "Court 1",
              startTime: "18:30",
              sideAPlayerIds: [poolSetup.poolPlayers[0].id, poolSetup.poolPlayers[1].id],
              sideBPlayerIds: [poolSetup.poolPlayers[2].id, poolSetup.poolPlayers[3].id],
            },
            {
              court: "Court 2",
              startTime: "19:45",
              sideAPlayerIds: [poolSetup.poolPlayers[4].id, poolSetup.poolPlayers[5].id],
              sideBPlayerIds: [poolSetup.poolPlayers[6].id, poolSetup.poolPlayers[7].id],
            },
          ],
          poolByePlayerIds: [poolSetup.poolPlayers[8].id, poolSetup.poolPlayers[9].id],
        },
      );

      expect(savedPool.poolByes.map((b) => b.playerId).sort()).toEqual(
        [poolSetup.poolPlayers[8].id, poolSetup.poolPlayers[9].id].sort(),
      );
      expect(poolHarness.notifications.messages).toHaveLength(0);

      await expect(
        poolHarness.saveDraftLineup(
          poolSetup.league.id,
          poolSetup.season.season.id,
          poolSetup.day1.id,
          {
            poolMatches: [
              {
                court: "Court 1",
                startTime: "18:30",
                sideAPlayerIds: [poolSetup.poolPlayers[0].id, poolSetup.poolPlayers[1].id],
                sideBPlayerIds: [poolSetup.poolPlayers[2].id, poolSetup.poolPlayers[3].id],
              },
            ],
            poolByePlayerIds: [poolSetup.poolPlayers[0].id],
          },
        ),
      ).rejects.toSatisfy((err: unknown) => toAppError(err).code === "VALIDATION");
    } finally {
      poolHarness.close();
    }
  });

  it("publishes Team and Pool Lineups, notifies scheduled Players with court/time/partner/opponents in League Timezone, and optionally notifies Bye Players", async () => {
    harness = createTestHarness({ now: "2026-05-01T14:00:00.000Z" });
    const teamSetup = await setupTeamLeague(harness);
    const anon = harness.createVisitor();

    await anon.submitPlayerAvailability(
      must(teamSetup.playersA[0].magicToken),
      teamSetup.day1.id,
      "yes",
    );
    await anon.submitPlayerAvailability(
      must(teamSetup.playersA[1].magicToken),
      teamSetup.day1.id,
      "yes",
    );
    await anon.submitPlayerAvailability(
      must(teamSetup.playersA[2].magicToken),
      teamSetup.day1.id,
      "yes",
    );
    await anon.submitPlayerAvailability(
      must(teamSetup.playersA[3].magicToken),
      teamSetup.day1.id,
      "yes",
    );
    for (const p of teamSetup.playersB) {
      await anon.submitPlayerAvailability(must(p.magicToken), teamSetup.day1.id, "yes");
    }

    const initialTeam = await harness.getLeagueDayLineup(
      teamSetup.league.id,
      teamSetup.season.season.id,
      teamSetup.day1.id,
    );
    const tm = initialTeam.teamMatches[0];

    await harness.saveDraftLineup(
      teamSetup.league.id,
      teamSetup.season.season.id,
      teamSetup.day1.id,
      {
        teamLines: [
          {
            teamMatchId: tm.id,
            lineNumber: 1,
            court: "Court 1",
            startTime: "18:30",
            sideAPlayerIds: [teamSetup.playersA[0].id, teamSetup.playersA[1].id],
            sideBPlayerIds: [teamSetup.playersB[0].id, teamSetup.playersB[1].id],
          },
          {
            teamMatchId: tm.id,
            lineNumber: 2,
            court: "Court 2",
            startTime: "19:45",
            sideAPlayerIds: [teamSetup.playersA[2].id, teamSetup.playersA[3].id],
            sideBPlayerIds: [teamSetup.playersB[2].id, teamSetup.playersB[3].id],
          },
        ],
      },
    );

    const teamPublishResult = await harness.publishLeagueDayLineup(
      teamSetup.league.id,
      teamSetup.season.season.id,
      teamSetup.day1.id,
      { notifyByePlayers: false },
    );

    expect(teamPublishResult.lineupStatus).toBe("published");
    expect(teamPublishResult.scheduledRecipients).toBe(8);
    expect(teamPublishResult.byeRecipients).toBe(0);
    expect(teamPublishResult.sentCount).toBe(8);

    const teamPublishedMsgs = harness.notifications.messages.filter(
      (m) => m.type === "lineup_published",
    );
    expect(teamPublishedMsgs).toHaveLength(8);
    const recipients = teamPublishedMsgs.map((m) => m.to).sort();
    expect(recipients).not.toContain(teamSetup.gamma1.email);
    expect(recipients).not.toContain(teamSetup.playersA[4].email);

    const aliceMsg = must(teamPublishedMsgs.find((m) => m.to === teamSetup.playersA[0].email));
    expect(aliceMsg.body).toContain("Court 1");
    expect(aliceMsg.body).toContain("6:30 PM EDT");
    expect(aliceMsg.body).toContain("Amy Alpha");
    expect(aliceMsg.body).toContain("Bob Beta");
    expect(aliceMsg.body).toContain("Ben Beta");
    expect(aliceMsg.body).toContain(must(teamSetup.playersA[0].magicPath));

    const day2 = teamSetup.season.leagueDays[1];
    await harness.createTeamMatch(teamSetup.league.id, teamSetup.season.season.id, {
      leagueDayId: day2.id,
      teamAId: teamSetup.teamA.id,
      teamBId: teamSetup.teamB.id,
    });
    await anon.submitPlayerAvailability(must(teamSetup.playersA[0].magicToken), day2.id, "no");
    const day2Lineup = await harness.getLeagueDayLineup(
      teamSetup.league.id,
      teamSetup.season.season.id,
      day2.id,
    );
    await harness.saveDraftLineup(teamSetup.league.id, teamSetup.season.season.id, day2.id, {
      teamLines: [
        {
          teamMatchId: day2Lineup.teamMatches[0].id,
          lineNumber: 1,
          court: "Court 1",
          startTime: "18:30",
          sideAPlayerIds: [teamSetup.playersA[0].id, teamSetup.playersA[1].id],
          sideBPlayerIds: [teamSetup.playersB[0].id, teamSetup.playersB[1].id],
        },
      ],
    });
    await expect(
      harness.publishLeagueDayLineup(teamSetup.league.id, teamSetup.season.season.id, day2.id, {
        notifyByePlayers: false,
      }),
    ).rejects.toSatisfy((err: unknown) => toAppError(err).code === "CONFLICT");

    const poolHarness = createTestHarness({ now: "2026-05-01T14:00:00.000Z" });
    try {
      const poolSetup = await setupPoolLeague(poolHarness);
      const poolAnon = poolHarness.createVisitor();
      for (const p of poolSetup.poolPlayers) {
        await poolAnon.submitPlayerAvailability(must(p.magicToken), poolSetup.day1.id, "yes");
      }

      await poolHarness.saveDraftLineup(
        poolSetup.league.id,
        poolSetup.season.season.id,
        poolSetup.day1.id,
        {
          poolMatches: [
            {
              court: "Court 1",
              startTime: "18:30",
              sideAPlayerIds: [poolSetup.poolPlayers[0].id, poolSetup.poolPlayers[1].id],
              sideBPlayerIds: [poolSetup.poolPlayers[2].id, poolSetup.poolPlayers[3].id],
            },
            {
              court: "Court 2",
              startTime: "19:45",
              sideAPlayerIds: [poolSetup.poolPlayers[4].id, poolSetup.poolPlayers[5].id],
              sideBPlayerIds: [poolSetup.poolPlayers[6].id, poolSetup.poolPlayers[7].id],
            },
          ],
          poolByePlayerIds: [poolSetup.poolPlayers[8].id, poolSetup.poolPlayers[9].id],
        },
      );

      const poolPublishResult = await poolHarness.publishLeagueDayLineup(
        poolSetup.league.id,
        poolSetup.season.season.id,
        poolSetup.day1.id,
        { notifyByePlayers: true },
      );

      expect(poolPublishResult.lineupStatus).toBe("published");
      expect(poolPublishResult.scheduledRecipients).toBe(8);
      expect(poolPublishResult.byeRecipients).toBe(2);
      expect(poolPublishResult.sentCount).toBe(10);

      const poolMsgs = poolHarness.notifications.messages.filter(
        (m) => m.type === "lineup_published",
      );
      expect(poolMsgs).toHaveLength(10);

      const p5Msg = must(poolMsgs.find((m) => m.to === poolSetup.poolPlayers[4].email));
      expect(p5Msg.body).toContain("Court 2");
      expect(p5Msg.body).toContain("7:45 PM EDT");
      expect(p5Msg.body).toContain("Pool Player 6");
      expect(p5Msg.body).toContain("Pool Player 7");
      expect(p5Msg.body).toContain("Pool Player 8");

      const byeMsg = must(poolMsgs.find((m) => m.to === poolSetup.poolPlayers[8].email));
      expect(byeMsg.body).toContain("Bye");
      expect(byeMsg.metadata?.role).toBe("bye");
    } finally {
      poolHarness.close();
    }
  });

  it("targets Lineup Changed notifications to affected Match(es) by default, with explicit Team and League options", async () => {
    harness = createTestHarness({ now: "2026-05-01T14:00:00.000Z" });
    const poolSetup = await setupPoolLeague(harness);
    const anon = harness.createVisitor();
    for (const p of poolSetup.poolPlayers) {
      await anon.submitPlayerAvailability(must(p.magicToken), poolSetup.day1.id, "yes");
    }

    await harness.saveDraftLineup(
      poolSetup.league.id,
      poolSetup.season.season.id,
      poolSetup.day1.id,
      {
        poolMatches: [
          {
            court: "Court 1",
            startTime: "18:30",
            sideAPlayerIds: [poolSetup.poolPlayers[0].id, poolSetup.poolPlayers[1].id],
            sideBPlayerIds: [poolSetup.poolPlayers[2].id, poolSetup.poolPlayers[3].id],
          },
          {
            court: "Court 2",
            startTime: "19:45",
            sideAPlayerIds: [poolSetup.poolPlayers[4].id, poolSetup.poolPlayers[5].id],
            sideBPlayerIds: [poolSetup.poolPlayers[6].id, poolSetup.poolPlayers[7].id],
          },
        ],
        poolByePlayerIds: [poolSetup.poolPlayers[8].id, poolSetup.poolPlayers[9].id],
      },
    );
    await harness.publishLeagueDayLineup(
      poolSetup.league.id,
      poolSetup.season.season.id,
      poolSetup.day1.id,
      { notifyByePlayers: false },
    );
    harness.notifications.clear();

    const publishedState = await harness.getLeagueDayLineup(
      poolSetup.league.id,
      poolSetup.season.season.id,
      poolSetup.day1.id,
    );
    const m1 = publishedState.poolMatches[0];
    const m2 = publishedState.poolMatches[1];

    const editAffected = await harness.updatePublishedLineup(
      poolSetup.league.id,
      poolSetup.season.season.id,
      poolSetup.day1.id,
      {
        poolMatches: [
          {
            matchId: m1.matchId,
            court: "Court 1",
            startTime: "18:30",
            sideAPlayerIds: [poolSetup.poolPlayers[0].id, poolSetup.poolPlayers[8].id],
            sideBPlayerIds: [poolSetup.poolPlayers[2].id, poolSetup.poolPlayers[3].id],
          },
          {
            matchId: m2.matchId,
            court: "Court 2",
            startTime: "19:45",
            sideAPlayerIds: [poolSetup.poolPlayers[4].id, poolSetup.poolPlayers[5].id],
            sideBPlayerIds: [poolSetup.poolPlayers[6].id, poolSetup.poolPlayers[7].id],
          },
        ],
        poolByePlayerIds: [poolSetup.poolPlayers[1].id, poolSetup.poolPlayers[9].id],
      },
    );

    expect(editAffected.notificationScope).toBe("affected_matches");
    expect(editAffected.affectedMatchIds).toEqual([must(m1.matchId)]);
    const changedEmails1 = harness.notifications.messages
      .filter((m) => m.type === "lineup_changed")
      .map((m) => m.to)
      .sort();
    expect(changedEmails1).toEqual(
      [
        must(poolSetup.poolPlayers[0].email),
        must(poolSetup.poolPlayers[1].email),
        must(poolSetup.poolPlayers[2].email),
        must(poolSetup.poolPlayers[3].email),
        must(poolSetup.poolPlayers[8].email),
      ].sort(),
    );
    expect(changedEmails1).not.toContain(poolSetup.poolPlayers[4].email);
    expect(changedEmails1).not.toContain(poolSetup.poolPlayers[9].email);

    await expect(
      harness.updatePublishedLineup(
        poolSetup.league.id,
        poolSetup.season.season.id,
        poolSetup.day1.id,
        {
          poolMatches: [
            {
              matchId: m1.matchId,
              court: "Court 1",
              startTime: "19:00",
              sideAPlayerIds: [poolSetup.poolPlayers[0].id, poolSetup.poolPlayers[8].id],
              sideBPlayerIds: [poolSetup.poolPlayers[2].id, poolSetup.poolPlayers[3].id],
            },
            {
              matchId: m2.matchId,
              court: "Court 2",
              startTime: "19:45",
              sideAPlayerIds: [poolSetup.poolPlayers[4].id, poolSetup.poolPlayers[5].id],
              sideBPlayerIds: [poolSetup.poolPlayers[6].id, poolSetup.poolPlayers[7].id],
            },
          ],
          poolByePlayerIds: [poolSetup.poolPlayers[1].id, poolSetup.poolPlayers[9].id],
          notificationScope: "team",
        },
      ),
    ).rejects.toSatisfy((err: unknown) => toAppError(err).code === "VALIDATION");

    harness.notifications.clear();
    await harness.updatePublishedLineup(
      poolSetup.league.id,
      poolSetup.season.season.id,
      poolSetup.day1.id,
      {
        poolMatches: [
          {
            matchId: m1.matchId,
            court: "Court 1",
            startTime: "19:00",
            sideAPlayerIds: [poolSetup.poolPlayers[0].id, poolSetup.poolPlayers[8].id],
            sideBPlayerIds: [poolSetup.poolPlayers[2].id, poolSetup.poolPlayers[3].id],
          },
          {
            matchId: m2.matchId,
            court: "Court 2",
            startTime: "19:45",
            sideAPlayerIds: [poolSetup.poolPlayers[4].id, poolSetup.poolPlayers[5].id],
            sideBPlayerIds: [poolSetup.poolPlayers[6].id, poolSetup.poolPlayers[7].id],
          },
        ],
        poolByePlayerIds: [poolSetup.poolPlayers[1].id, poolSetup.poolPlayers[9].id],
        notificationScope: "league",
      },
    );
    const leagueScopeEmails = harness.notifications.messages
      .filter((m) => m.type === "lineup_changed")
      .map((m) => m.to)
      .sort();
    expect(leagueScopeEmails).toEqual(poolSetup.poolPlayers.map((p) => must(p.email)).sort());

    const teamHarness = createTestHarness({ now: "2026-05-01T14:00:00.000Z" });
    try {
      const teamSetup = await setupTeamLeague(teamHarness);
      const teamD = await teamHarness.createTeam(
        teamSetup.league.id,
        teamSetup.season.season.id,
        "Delta",
      );
      const d1 = await teamHarness.createPlayer(teamSetup.league.id, {
        name: "Dan Delta",
        email: "dan@example.com",
        preferredChannel: "email",
      });
      await teamHarness.assignPlayerToTeam(
        teamSetup.league.id,
        teamSetup.season.season.id,
        teamD.id,
        d1.id,
      );
      await teamHarness.setLeagueDayBye(teamSetup.league.id, teamSetup.season.season.id, {
        leagueDayId: teamSetup.day1.id,
        teamId: null,
      });
      await teamHarness.createTeamMatch(teamSetup.league.id, teamSetup.season.season.id, {
        leagueDayId: teamSetup.day1.id,
        teamAId: teamSetup.teamC.id,
        teamBId: teamD.id,
      });

      const beforeTeam = await teamHarness.getLeagueDayLineup(
        teamSetup.league.id,
        teamSetup.season.season.id,
        teamSetup.day1.id,
      );
      const tm1 = beforeTeam.teamMatches[0];
      const tm2 = beforeTeam.teamMatches[1];

      await teamHarness.saveDraftLineup(
        teamSetup.league.id,
        teamSetup.season.season.id,
        teamSetup.day1.id,
        {
          teamLines: [
            {
              teamMatchId: tm1.id,
              lineNumber: 1,
              court: "Court 1",
              startTime: "18:30",
              sideAPlayerIds: [teamSetup.playersA[0].id, teamSetup.playersA[1].id],
              sideBPlayerIds: [teamSetup.playersB[0].id, teamSetup.playersB[1].id],
            },
            {
              teamMatchId: tm1.id,
              lineNumber: 2,
              court: "Court 2",
              startTime: "19:45",
              sideAPlayerIds: [teamSetup.playersA[2].id, teamSetup.playersA[3].id],
              sideBPlayerIds: [teamSetup.playersB[2].id, teamSetup.playersB[3].id],
            },
            {
              teamMatchId: tm2.id,
              lineNumber: 1,
              court: "Court 1",
              startTime: "19:45",
              sideAPlayerIds: [teamSetup.gamma1.id, null],
              sideBPlayerIds: [d1.id, null],
            },
          ],
        },
      );
      await teamHarness.publishLeagueDayLineup(
        teamSetup.league.id,
        teamSetup.season.season.id,
        teamSetup.day1.id,
      );
      teamHarness.notifications.clear();

      await teamHarness.updatePublishedLineup(
        teamSetup.league.id,
        teamSetup.season.season.id,
        teamSetup.day1.id,
        {
          teamLines: [
            {
              teamMatchId: tm1.id,
              lineNumber: 1,
              court: "Court 1",
              startTime: "18:30",
              sideAPlayerIds: [teamSetup.playersA[4].id, teamSetup.playersA[1].id],
              sideBPlayerIds: [teamSetup.playersB[0].id, teamSetup.playersB[1].id],
            },
            {
              teamMatchId: tm1.id,
              lineNumber: 2,
              court: "Court 2",
              startTime: "19:45",
              sideAPlayerIds: [teamSetup.playersA[2].id, teamSetup.playersA[3].id],
              sideBPlayerIds: [teamSetup.playersB[2].id, teamSetup.playersB[3].id],
            },
            {
              teamMatchId: tm2.id,
              lineNumber: 1,
              court: "Court 1",
              startTime: "19:45",
              sideAPlayerIds: [teamSetup.gamma1.id, null],
              sideBPlayerIds: [d1.id, null],
            },
          ],
        },
      );

      expect(teamHarness.notifications.messages.map((m) => m.to).sort()).toEqual(
        [
          must(teamSetup.playersA[0].email),
          must(teamSetup.playersA[1].email),
          must(teamSetup.playersA[4].email),
          must(teamSetup.playersB[0].email),
          must(teamSetup.playersB[1].email),
        ].sort(),
      );

      teamHarness.notifications.clear();
      await teamHarness.updatePublishedLineup(
        teamSetup.league.id,
        teamSetup.season.season.id,
        teamSetup.day1.id,
        {
          teamLines: [
            {
              teamMatchId: tm1.id,
              lineNumber: 1,
              court: "Court 1",
              startTime: "18:30",
              sideAPlayerIds: [teamSetup.playersA[0].id, teamSetup.playersA[1].id],
              sideBPlayerIds: [teamSetup.playersB[0].id, teamSetup.playersB[1].id],
            },
            {
              teamMatchId: tm1.id,
              lineNumber: 2,
              court: "Court 2",
              startTime: "19:45",
              sideAPlayerIds: [teamSetup.playersA[2].id, teamSetup.playersA[3].id],
              sideBPlayerIds: [teamSetup.playersB[2].id, teamSetup.playersB[3].id],
            },
            {
              teamMatchId: tm2.id,
              lineNumber: 1,
              court: "Court 1",
              startTime: "19:45",
              sideAPlayerIds: [teamSetup.gamma1.id, null],
              sideBPlayerIds: [d1.id, null],
            },
          ],
          notificationScope: "team",
        },
      );

      expect(teamHarness.notifications.messages.map((m) => m.to).sort()).toEqual(
        [
          ...teamSetup.playersA.map((p) => must(p.email)),
          must(teamSetup.playersB[0].email),
          must(teamSetup.playersB[1].email),
        ].sort(),
      );
    } finally {
      teamHarness.close();
    }
  });

  it("atomically flips a published slot to Needs Sub and alerts all Organizers when a scheduled Player switches Yes to No, while ignoring draft Yes-to-No", async () => {
    harness = createTestHarness({ now: "2026-05-01T14:00:00.000Z" });
    const teamSetup = await setupTeamLeague(harness);

    const invite = await harness.createCoOrganizerInvite(teamSetup.league.id);
    const marco = harness.createVisitor();
    await marco.signUp({
      name: "Marco Rossi",
      email: "marco@clubtennis.org",
      password: "slice-volley-88",
    });
    await marco.acceptCoOrganizerInvite(invite.token);

    const anon = harness.createVisitor();
    await anon.submitPlayerAvailability(
      must(teamSetup.playersA[0].magicToken),
      teamSetup.day1.id,
      "yes",
    );
    await anon.submitPlayerAvailability(
      must(teamSetup.playersA[1].magicToken),
      teamSetup.day1.id,
      "yes",
    );
    await anon.submitPlayerAvailability(
      must(teamSetup.playersA[2].magicToken),
      teamSetup.day1.id,
      "yes",
    );
    await anon.submitPlayerAvailability(
      must(teamSetup.playersA[3].magicToken),
      teamSetup.day1.id,
      "yes",
    );
    for (const p of teamSetup.playersB) {
      await anon.submitPlayerAvailability(must(p.magicToken), teamSetup.day1.id, "yes");
    }

    const initial = await harness.getLeagueDayLineup(
      teamSetup.league.id,
      teamSetup.season.season.id,
      teamSetup.day1.id,
    );
    const tm = initial.teamMatches[0];

    await harness.saveDraftLineup(
      teamSetup.league.id,
      teamSetup.season.season.id,
      teamSetup.day1.id,
      {
        teamLines: [
          {
            teamMatchId: tm.id,
            lineNumber: 1,
            court: "Court 1",
            startTime: "18:30",
            sideAPlayerIds: [teamSetup.playersA[0].id, teamSetup.playersA[1].id],
            sideBPlayerIds: [teamSetup.playersB[0].id, teamSetup.playersB[1].id],
          },
          {
            teamMatchId: tm.id,
            lineNumber: 2,
            court: "Court 2",
            startTime: "19:45",
            sideAPlayerIds: [teamSetup.playersA[2].id, teamSetup.playersA[3].id],
            sideBPlayerIds: [teamSetup.playersB[2].id, teamSetup.playersB[3].id],
          },
        ],
      },
    );

    const draftDrop = await anon.submitPlayerAvailability(
      must(teamSetup.playersA[1].magicToken),
      teamSetup.day1.id,
      "no",
    );
    expect(draftDrop.needsSubTriggered).toBe(false);
    expect(harness.notifications.messages.filter((m) => m.type === "dropout_alert")).toHaveLength(
      0,
    );

    await anon.submitPlayerAvailability(
      must(teamSetup.playersA[1].magicToken),
      teamSetup.day1.id,
      "yes",
    );
    await harness.publishLeagueDayLineup(
      teamSetup.league.id,
      teamSetup.season.season.id,
      teamSetup.day1.id,
    );
    harness.notifications.clear();

    harness.clock.advanceBy(60_000);
    const postPublishDrop = await anon.submitPlayerAvailability(
      must(teamSetup.playersA[0].magicToken),
      teamSetup.day1.id,
      "no",
    );
    expect(postPublishDrop.response).toBe("no");
    expect(postPublishDrop.needsSubTriggered).toBe(true);

    const alerts = harness.notifications.messages.filter((m) => m.type === "dropout_alert");
    expect(alerts).toHaveLength(2);
    expect(alerts.map((m) => m.to).sort()).toEqual([
      "claire@clubtennis.org",
      "marco@clubtennis.org",
    ]);
    for (const alert of alerts) {
      expect(alert.body).toContain("Alice Alpha");
      expect(alert.body).toContain("Court 1");
      expect(alert.body).toContain("6:30 PM EDT");
      expect(alert.body).toContain("Doubles 1");
    }

    const afterDropout = await harness.getLeagueDayLineup(
      teamSetup.league.id,
      teamSetup.season.season.id,
      teamSetup.day1.id,
    );
    const line1Slot0 = afterDropout.teamMatches[0].lines[0].sideASlots[0];
    expect(line1Slot0.status).toBe("needs_sub");
    expect(line1Slot0.player).toBeNull();
    expect(line1Slot0.droppedOutPlayer?.id).toBe(teamSetup.playersA[0].id);
    expect(afterDropout.needsSubSlots).toHaveLength(1);
    expect(afterDropout.needsSubSlots[0].droppedOutPlayerName).toBe("Alice Alpha");

    harness.notifications.clear();
    const repeatNo = await anon.submitPlayerAvailability(
      must(teamSetup.playersA[0].magicToken),
      teamSetup.day1.id,
      "no",
    );
    expect(repeatNo.needsSubTriggered).toBe(false);
    expect(harness.notifications.messages).toHaveLength(0);

    await harness.updatePublishedLineup(
      teamSetup.league.id,
      teamSetup.season.season.id,
      teamSetup.day1.id,
      {
        teamLines: [
          {
            teamMatchId: tm.id,
            lineNumber: 1,
            court: "Court 1",
            startTime: "18:30",
            sideAPlayerIds: [null, teamSetup.playersA[1].id],
            sideBPlayerIds: [teamSetup.playersB[0].id, teamSetup.playersB[1].id],
          },
          {
            teamMatchId: tm.id,
            lineNumber: 2,
            court: "Court 2",
            startTime: "19:45",
            sideAPlayerIds: [teamSetup.playersA[4].id, teamSetup.playersA[3].id],
            sideBPlayerIds: [teamSetup.playersB[2].id, teamSetup.playersB[3].id],
          },
        ],
      },
    );
    const preserved = await harness.getLeagueDayLineup(
      teamSetup.league.id,
      teamSetup.season.season.id,
      teamSetup.day1.id,
    );
    expect(preserved.teamMatches[0].lines[0].sideASlots[0].status).toBe("needs_sub");
  });

  it("exposes only published Lineups (never drafts) on personal magic links and read-only Season share links with zero contact info", async () => {
    harness = createTestHarness({ now: "2026-05-01T14:00:00.000Z" });
    const poolSetup = await setupPoolLeague(harness);
    const anon = harness.createVisitor();

    for (const p of poolSetup.poolPlayers) {
      await anon.submitPlayerAvailability(must(p.magicToken), poolSetup.day1.id, "yes");
    }

    await harness.saveDraftLineup(
      poolSetup.league.id,
      poolSetup.season.season.id,
      poolSetup.day1.id,
      {
        poolMatches: [
          {
            court: "Court 1",
            startTime: "18:30",
            sideAPlayerIds: [poolSetup.poolPlayers[0].id, poolSetup.poolPlayers[1].id],
            sideBPlayerIds: [poolSetup.poolPlayers[2].id, poolSetup.poolPlayers[3].id],
          },
          {
            court: "Court 2",
            startTime: "19:45",
            sideAPlayerIds: [poolSetup.poolPlayers[4].id, poolSetup.poolPlayers[5].id],
            sideBPlayerIds: [poolSetup.poolPlayers[6].id, poolSetup.poolPlayers[7].id],
          },
        ],
        poolByePlayerIds: [poolSetup.poolPlayers[8].id, poolSetup.poolPlayers[9].id],
      },
    );

    const draftPortal = await anon.getPlayerPortalByToken(
      must(poolSetup.poolPlayers[0].magicToken),
    );
    if (draftPortal.status !== "valid") {
      throw new Error("Expected valid portal");
    }
    expect(draftPortal.nextLeagueDay?.lineupStatus).toBe("draft");
    expect(draftPortal.nextLeagueDay?.playerAssignment).toBeNull();
    expect(draftPortal.seasons[0].leagueDays[0].publishedLineup).toBeNull();

    const draftPublicSeason = await anon.getPublicSeasonByToken(poolSetup.season.season.shareToken);
    if (draftPublicSeason.status !== "valid") {
      throw new Error("Expected valid public season");
    }
    expect(draftPublicSeason.leagueDays[0].lineupStatus).toBe("draft");
    expect(draftPublicSeason.leagueDays[0].publishedLineup).toBeNull();

    await harness.publishLeagueDayLineup(
      poolSetup.league.id,
      poolSetup.season.season.id,
      poolSetup.day1.id,
      { notifyByePlayers: true },
    );
    await anon.submitPlayerAvailability(
      must(poolSetup.poolPlayers[1].magicToken),
      poolSetup.day1.id,
      "no",
    );

    const publishedPortalP1 = await anon.getPlayerPortalByToken(
      must(poolSetup.poolPlayers[0].magicToken),
    );
    if (publishedPortalP1.status !== "valid") {
      throw new Error("Expected valid portal");
    }
    expect(publishedPortalP1.nextLeagueDay?.lineupStatus).toBe("published");
    expect(publishedPortalP1.nextLeagueDay?.playerAssignment).toMatchObject({
      kind: "match",
      court: "Court 1",
      startTime: "18:30",
    });
    expect(
      publishedPortalP1.nextLeagueDay?.playerAssignment?.kind === "match" &&
        publishedPortalP1.nextLeagueDay.playerAssignment.opponents.map((o) => o.name),
    ).toEqual(["Pool Player 3", "Pool Player 4"]);
    expect(
      publishedPortalP1.nextLeagueDay?.playerAssignment?.kind === "match" &&
        publishedPortalP1.nextLeagueDay.playerAssignment.partners[0]?.status,
    ).toBe("needs_sub");

    const publishedPortalBye = await anon.getPlayerPortalByToken(
      must(poolSetup.poolPlayers[8].magicToken),
    );
    if (publishedPortalBye.status !== "valid") {
      throw new Error("Expected valid portal");
    }
    expect(publishedPortalBye.nextLeagueDay?.playerAssignment).toEqual({
      kind: "bye",
      teamName: null,
    });

    const publishedPublic = await anon.getPublicSeasonByToken(poolSetup.season.season.shareToken);
    if (publishedPublic.status !== "valid") {
      throw new Error("Expected valid public season");
    }
    const pubDay = publishedPublic.leagueDays[0];
    expect(pubDay.lineupStatus).toBe("published");
    expect(pubDay.publishedLineup?.poolMatches).toHaveLength(2);
    expect(pubDay.publishedLineup?.poolMatches[0].sideASlots[1].status).toBe("needs_sub");
    expect(pubDay.publishedLineup?.poolByes.map((b) => b.name).sort()).toEqual([
      "Pool Player 10",
      "Pool Player 9",
    ]);

    const serializedPortal = JSON.stringify(publishedPortalP1);
    const serializedPublic = JSON.stringify(publishedPublic);
    for (const p of poolSetup.poolPlayers) {
      expect(serializedPortal).not.toContain(must(p.email));
      expect(serializedPublic).not.toContain(must(p.email));
      expect(serializedPortal).not.toContain(must(p.magicToken));
      expect(serializedPublic).not.toContain(must(p.magicToken));
    }
  });

  it("gives Organizers every available and slotted Player's gender in a Mixed League, and keeps gender out of Player and public views", async () => {
    harness = createTestHarness({ now: "2026-05-01T14:00:00.000Z" });
    await harness.signUp({
      name: "Claire Vance",
      email: "claire@clubtennis.org",
      password: "topspin-lob-99",
    });

    const league = await harness.createLeague({
      name: "Mixed Pool Doubles",
      discipline: "doubles",
      format: "pool",
      genderCategory: "mixed",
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

    const players = [];
    for (const [index, gender] of (["man", "woman", "man", "woman"] as const).entries()) {
      players.push(
        await harness.createPlayer(league.id, {
          name: `Mixed Player ${index + 1}`,
          email: `mixed${index + 1}@example.com`,
          preferredChannel: "email",
          gender,
        }),
      );
    }
    await harness.enrollPoolPlayers(
      league.id,
      season.season.id,
      players.map((p) => p.id),
    );

    const anon = harness.createVisitor();
    for (const p of players) {
      await anon.submitPlayerAvailability(must(p.magicToken), season.leagueDays[0].id, "yes");
    }

    const detail = await harness.getLeagueDayLineup(
      league.id,
      season.season.id,
      season.leagueDays[0].id,
    );
    expect(detail.league.genderCategory).toBe("mixed");
    expect(detail.availability.players.map((p) => [p.name, p.gender])).toEqual([
      ["Mixed Player 1", "man"],
      ["Mixed Player 2", "woman"],
      ["Mixed Player 3", "man"],
      ["Mixed Player 4", "woman"],
    ]);

    const saved = await harness.saveDraftLineup(
      league.id,
      season.season.id,
      season.leagueDays[0].id,
      {
        poolMatches: [
          {
            court: "Court 1",
            startTime: "18:30",
            sideAPlayerIds: [players[0].id, players[1].id],
            sideBPlayerIds: [players[2].id, players[3].id],
          },
        ],
        poolByePlayerIds: [],
      },
    );
    expect(saved.poolMatches[0].sideASlots.map((s) => s.player?.gender)).toEqual(["man", "woman"]);
    expect(saved.poolMatches[0].sideBSlots.map((s) => s.player?.gender)).toEqual(["man", "woman"]);

    const portal = await anon.getPlayerPortalByToken(must(players[0].magicToken));
    expect(portal.status).toBe("valid");
    expect(JSON.stringify(portal)).not.toContain('"gender":');
    const publicSeason = await anon.getPublicSeasonByToken(season.season.shareToken);
    expect(publicSeason.status).toBe("valid");
    expect(JSON.stringify(publicSeason)).not.toContain('"gender":');
  });
});
