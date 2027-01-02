import { afterEach, describe, expect, it } from "vite-plus/test";
import type { LeagueInput } from "#/features/leagues/leagues.schema.ts";
import { toAppError } from "#/server/errors.ts";
import type { TestHarness } from "#/server/test-harness.ts";
import { createTestHarness } from "#/server/test-harness.ts";

function doublesLeagueInput(overrides: Partial<LeagueInput> = {}): LeagueInput {
  return {
    name: "Thursday Night Mixed Doubles",
    discipline: "doubles",
    format: "team",
    timezone: "America/New_York",
    defaultVenue: "Oakridge Tennis Center",
    defaultCourtSlots: [{ court: "Court 1", startTime: "18:30" }],
    teamLinesPerMatch: 2,
    teamStandingsMode: "team_match_wins",
    defaultAskDaysBefore: 5,
    defaultReminderDaysBefore: 2,
    ...overrides,
  };
}

describe("leagues, defaults & co-organizer access application seam", () => {
  let harness: TestHarness | undefined;

  afterEach(() => {
    harness?.close();
    harness = undefined;
  });

  it("requires authentication and creates/lists multiple Leagues with discipline, format, timezone, staggered court slots, team defaults, and cadence offsets", async () => {
    harness = createTestHarness({ now: "2026-04-10T14:00:00.000Z" });

    // Unauthenticated visitor cannot list or create Leagues.
    await expect(harness.listLeagues()).rejects.toSatisfy(
      (err: unknown) => toAppError(err).code === "UNAUTHORIZED",
    );
    await expect(
      harness.createLeague({
        name: "Unauthorized League",
        discipline: "singles",
        format: "pool",
        timezone: "America/New_York",
        defaultVenue: "City Park",
        defaultCourtSlots: [{ court: "Court 1", startTime: "18:00" }],
        defaultAskDaysBefore: 5,
        defaultReminderDaysBefore: 2,
      }),
    ).rejects.toSatisfy((err: unknown) => toAppError(err).code === "UNAUTHORIZED");

    const { organizer } = await harness.signUp({
      name: "Claire Vance",
      email: "claire@clubtennis.org",
      password: "topspin-lob-99",
    });

    expect(await harness.listLeagues()).toEqual([]);

    // Invalid IANA timezone and invalid reminder > ask offset are rejected.
    await expect(
      harness.createLeague({
        name: "Bad Timezone League",
        discipline: "singles",
        format: "pool",
        timezone: "EST",
        defaultVenue: "City Park",
        defaultCourtSlots: [{ court: "Court 1", startTime: "18:00" }],
        defaultAskDaysBefore: 5,
        defaultReminderDaysBefore: 2,
      }),
    ).rejects.toSatisfy(
      (err: unknown) =>
        toAppError(err).code === "VALIDATION" && toAppError(err).field === "timezone",
    );

    await expect(
      harness.createLeague({
        name: "Bad Cadence League",
        discipline: "doubles",
        format: "team",
        timezone: "America/Chicago",
        defaultVenue: "Oakridge Club",
        defaultCourtSlots: [{ court: "Court 1", startTime: "18:30" }],
        teamLinesPerMatch: 3,
        teamStandingsMode: "team_match_wins",
        defaultAskDaysBefore: 2,
        defaultReminderDaysBefore: 4,
      }),
    ).rejects.toSatisfy(
      (err: unknown) =>
        toAppError(err).code === "VALIDATION" &&
        toAppError(err).field === "defaultReminderDaysBefore",
    );

    // Team format requires teamLinesPerMatch and teamStandingsMode.
    await expect(
      harness.createLeague({
        name: "Incomplete Team League",
        discipline: "doubles",
        format: "team",
        timezone: "America/New_York",
        defaultVenue: "Oakridge Club",
        defaultCourtSlots: [{ court: "Court 1", startTime: "18:30" }],
        defaultAskDaysBefore: 5,
        defaultReminderDaysBefore: 2,
      }),
    ).rejects.toSatisfy(
      (err: unknown) =>
        toAppError(err).code === "VALIDATION" && toAppError(err).field === "teamLinesPerMatch",
    );

    // Create a Singles Pool League with single-time court slots.
    const singlesPool = await harness.createLeague({
      name: "Monday Singles Ladder Pool",
      discipline: "singles",
      format: "pool",
      timezone: "America/New_York",
      defaultVenue: "Riverside Courts",
      defaultCourtSlots: [
        { court: "Court 1", startTime: "18:00" },
        { court: "Court 2", startTime: "18:00" },
        { court: "Court 3", startTime: "18:00" },
      ],
      defaultAskDaysBefore: 6,
      defaultReminderDaysBefore: 2,
    });

    expect(singlesPool).toMatchObject({
      name: "Monday Singles Ladder Pool",
      discipline: "singles",
      format: "pool",
      timezone: "America/New_York",
      defaultVenue: "Riverside Courts",
      defaultCourtSlots: [
        { court: "Court 1", startTime: "18:00" },
        { court: "Court 2", startTime: "18:00" },
        { court: "Court 3", startTime: "18:00" },
      ],
      teamLinesPerMatch: null,
      teamStandingsMode: null,
      defaultAskDaysBefore: 6,
      defaultReminderDaysBefore: 2,
      organizerCount: 1,
    });
    expect(singlesPool.organizers).toEqual([
      {
        userId: organizer.id,
        name: "Claire Vance",
        email: "claire@clubtennis.org",
        joinedAt: new Date("2026-04-10T14:00:00.000Z"),
      },
    ]);

    // Advance clock and create a second League: Doubles Team League with staggered flights.
    harness.clock.advanceBy(60_000);
    const doublesTeam = await harness.createLeague({
      name: "Thursday Night Doubles Team",
      discipline: "doubles",
      format: "team",
      timezone: "America/Los_Angeles",
      defaultVenue: "Westside Racquet Club",
      defaultCourtSlots: [
        { court: "Court 1", startTime: "18:30" },
        { court: "Court 2", startTime: "18:30" },
        { court: "Court 1", startTime: "20:00" },
      ],
      teamLinesPerMatch: 3,
      teamStandingsMode: "total_line_wins",
      defaultAskDaysBefore: 7,
      defaultReminderDaysBefore: 1,
    });

    expect(doublesTeam).toMatchObject({
      name: "Thursday Night Doubles Team",
      discipline: "doubles",
      format: "team",
      timezone: "America/Los_Angeles",
      defaultVenue: "Westside Racquet Club",
      defaultCourtSlots: [
        { court: "Court 1", startTime: "18:30" },
        { court: "Court 2", startTime: "18:30" },
        { court: "Court 1", startTime: "20:00" },
      ],
      teamLinesPerMatch: 3,
      teamStandingsMode: "total_line_wins",
      defaultAskDaysBefore: 7,
      defaultReminderDaysBefore: 1,
      organizerCount: 1,
    });

    const listed = await harness.listLeagues();
    expect(listed).toHaveLength(2);
    expect(listed.map((l) => l.id)).toEqual([singlesPool.id, doublesTeam.id]);

    const fetched = await harness.getLeague(doublesTeam.id);
    expect(fetched).toEqual(doublesTeam);
  });

  it("edits League defaults (including Pool/Team mode switching and staggered slots) and deletes a League", async () => {
    harness = createTestHarness({ now: "2026-04-12T10:00:00.000Z" });
    await harness.signUp({
      name: "Morgan Ellis",
      email: "morgan@clubtennis.org",
      password: "drop-shot-winner-1",
    });

    const created = await harness.createLeague({
      name: "Wednesday Pool",
      discipline: "singles",
      format: "pool",
      timezone: "America/Denver",
      defaultVenue: "Highland Park",
      defaultCourtSlots: [{ court: "Court A", startTime: "18:00" }],
      defaultAskDaysBefore: 5,
      defaultReminderDaysBefore: 2,
    });

    harness.clock.advanceBy(120_000);

    // Update from Singles Pool -> Doubles Team with staggered court slots.
    const updatedToTeam = await harness.updateLeague(created.id, {
      name: "Wednesday Night Doubles Team",
      discipline: "doubles",
      format: "team",
      timezone: "America/Phoenix",
      defaultVenue: "Desert Ridge Tennis",
      defaultCourtSlots: [
        { court: "Court 1", startTime: "18:30" },
        { court: "Court 2", startTime: "18:30" },
        { court: "Court 1", startTime: "20:00" },
      ],
      teamLinesPerMatch: 4,
      teamStandingsMode: "team_match_wins",
      defaultAskDaysBefore: 7,
      defaultReminderDaysBefore: 3,
    });

    expect(updatedToTeam).toMatchObject({
      id: created.id,
      name: "Wednesday Night Doubles Team",
      discipline: "doubles",
      format: "team",
      timezone: "America/Phoenix",
      defaultVenue: "Desert Ridge Tennis",
      defaultCourtSlots: [
        { court: "Court 1", startTime: "18:30" },
        { court: "Court 2", startTime: "18:30" },
        { court: "Court 1", startTime: "20:00" },
      ],
      teamLinesPerMatch: 4,
      teamStandingsMode: "team_match_wins",
      defaultAskDaysBefore: 7,
      defaultReminderDaysBefore: 3,
      updatedAt: new Date("2026-04-12T10:02:00.000Z"),
    });

    // Switching back to Pool clears team-specific defaults.
    const updatedToPool = await harness.updateLeague(created.id, {
      name: "Wednesday Night Doubles Pool",
      discipline: "doubles",
      format: "pool",
      timezone: "America/Phoenix",
      defaultVenue: "Desert Ridge Tennis",
      defaultCourtSlots: [{ court: "Court 1", startTime: "19:00" }],
      teamLinesPerMatch: 4,
      teamStandingsMode: "team_match_wins",
      defaultAskDaysBefore: 4,
      defaultReminderDaysBefore: 1,
    });

    expect(updatedToPool.format).toBe("pool");
    expect(updatedToPool.teamLinesPerMatch).toBeNull();
    expect(updatedToPool.teamStandingsMode).toBeNull();

    await harness.deleteLeague(created.id);
    expect(await harness.listLeagues()).toEqual([]);
    await expect(harness.getLeague(created.id)).rejects.toSatisfy(
      (err: unknown) => toAppError(err).code === "NOT_FOUND",
    );
  });

  it("isolates League reads and mutations strictly to Organizers who belong to the League", async () => {
    harness = createTestHarness();

    const owner = await harness.signUp({
      name: "Owner Organizer",
      email: "owner@clubtennis.org",
      password: "flat-serve-ace-11",
    });

    const ownersLeague = await harness.createLeague({
      name: "Owner Private League",
      discipline: "doubles",
      format: "team",
      timezone: "America/New_York",
      defaultVenue: "Eastside Courts",
      defaultCourtSlots: [{ court: "Court 1", startTime: "18:00" }],
      teamLinesPerMatch: 3,
      teamStandingsMode: "team_match_wins",
      defaultAskDaysBefore: 5,
      defaultReminderDaysBefore: 2,
    });

    const outsider = harness.createVisitor();
    await outsider.signUp({
      name: "Outsider Organizer",
      email: "outsider@clubtennis.org",
      password: "slice-backhand-22",
    });

    expect(await outsider.listLeagues()).toEqual([]);

    await expect(outsider.getLeague(ownersLeague.id)).rejects.toSatisfy(
      (err: unknown) => toAppError(err).code === "FORBIDDEN",
    );
    await expect(
      outsider.updateLeague(ownersLeague.id, {
        name: "Hijacked",
        discipline: "singles",
        format: "pool",
        timezone: "America/New_York",
        defaultVenue: "Elsewhere",
        defaultCourtSlots: [{ court: "Court 1", startTime: "18:00" }],
        defaultAskDaysBefore: 5,
        defaultReminderDaysBefore: 2,
      }),
    ).rejects.toSatisfy((err: unknown) => toAppError(err).code === "FORBIDDEN");
    await expect(outsider.deleteLeague(ownersLeague.id)).rejects.toSatisfy(
      (err: unknown) => toAppError(err).code === "FORBIDDEN",
    );
    await expect(outsider.createCoOrganizerInvite(ownersLeague.id)).rejects.toSatisfy(
      (err: unknown) => toAppError(err).code === "FORBIDDEN",
    );
    await expect(
      outsider.removeLeagueOrganizer(ownersLeague.id, owner.organizer.id),
    ).rejects.toSatisfy((err: unknown) => toAppError(err).code === "FORBIDDEN");

    await expect(outsider.getLeague("nonexistent-league-id")).rejects.toSatisfy(
      (err: unknown) => toAppError(err).code === "NOT_FOUND",
    );
  });

  it("invites co-organizers via single-use expiring links for both existing and new accounts with equal League authority", async () => {
    harness = createTestHarness({ now: "2026-05-01T12:00:00.000Z" });

    const owner = await harness.signUp({
      name: "Alice Primary",
      email: "alice@clubtennis.org",
      password: "serve-ace-primary-1",
    });

    const created = await harness.createLeague({
      name: "Summer Club Doubles",
      discipline: "doubles",
      format: "team",
      timezone: "America/New_York",
      defaultVenue: "Elmhurst Tennis",
      defaultCourtSlots: [
        { court: "Court 1", startTime: "18:00" },
        { court: "Court 2", startTime: "18:00" },
      ],
      teamLinesPerMatch: 3,
      teamStandingsMode: "team_match_wins",
      defaultAskDaysBefore: 5,
      defaultReminderDaysBefore: 2,
    });

    // Existing Organizer account signs up separately.
    const existingCo = harness.createVisitor();
    const existingCoUser = await existingCo.signUp({
      name: "Bob Existing",
      email: "bob@clubtennis.org",
      password: "volley-winner-22",
    });

    const invite1 = await harness.createCoOrganizerInvite(created.id);
    expect(invite1.invitePath).toBe(`/invites/organizer/${invite1.token}`);
    expect(invite1.inviteUrl).toBe(`http://localhost:3000/invites/organizer/${invite1.token}`);

    // Unauthenticated visitor can preview the invite safely.
    const anon = harness.createVisitor();
    const preview1 = await anon.previewCoOrganizerInvite(invite1.token);
    expect(preview1).toMatchObject({
      status: "valid",
      leagueId: created.id,
      leagueName: "Summer Club Doubles",
      inviterName: "Alice Primary",
    });

    // If Alice opens her own invite link while already an Organizer, it does not consume the invite.
    const selfAccept = await harness.acceptCoOrganizerInvite(invite1.token);
    expect(selfAccept).toEqual({
      leagueId: created.id,
      leagueName: "Summer Club Doubles",
      alreadyOrganizer: true,
    });
    expect((await anon.previewCoOrganizerInvite(invite1.token)).status).toBe("valid");

    // Existing account Bob accepts invite1 and gains equal authority.
    const bobAccept = await existingCo.acceptCoOrganizerInvite(invite1.token);
    expect(bobAccept).toEqual({
      leagueId: created.id,
      leagueName: "Summer Club Doubles",
      alreadyOrganizer: false,
    });

    expect((await anon.previewCoOrganizerInvite(invite1.token)).status).toBe("used");

    // Single-use: a third visitor cannot reuse invite1.
    const charlie = harness.createVisitor();
    await charlie.signUp({
      name: "Charlie New",
      email: "charlie@clubtennis.org",
      password: "lob-winner-33",
    });
    await expect(charlie.acceptCoOrganizerInvite(invite1.token)).rejects.toSatisfy(
      (err: unknown) => toAppError(err).code === "CONFLICT",
    );

    // Bob now sees the League, can edit it, and can generate a second invite for a brand-new user.
    const bobsLeagues = await existingCo.listLeagues();
    expect(bobsLeagues.map((l) => l.id)).toEqual([created.id]);

    const invite2 = await existingCo.createCoOrganizerInvite(created.id);

    // A brand-new visitor opens the invite link, sees the preview, and signs up directly through it.
    const newPerson = harness.createVisitor();
    const preview2 = await newPerson.previewCoOrganizerInvite(invite2.token);
    expect(preview2).toMatchObject({
      status: "valid",
      leagueName: "Summer Club Doubles",
      inviterName: "Bob Existing",
    });
    const newPersonJoin = await newPerson.signUpWithCoOrganizerInvite({
      name: "Dana Fresh",
      email: "dana@clubtennis.org",
      password: "backhand-pass-44",
      token: invite2.token,
    });
    expect(newPersonJoin.account).toMatchObject({
      name: "Dana Fresh",
      email: "dana@clubtennis.org",
      isOrganizer: true,
      isPlayer: false,
    });
    const newPersonUser = { organizer: await newPerson.requireOrganizer() };

    // Dana has equal authority: she can edit League defaults.
    const updatedByDana = await newPerson.updateLeague(created.id, {
      name: "Summer Club Doubles",
      discipline: "doubles",
      format: "team",
      timezone: "America/New_York",
      defaultVenue: "Elmhurst Indoor Courts",
      defaultCourtSlots: [
        { court: "Court 1", startTime: "18:00" },
        { court: "Court 2", startTime: "18:00" },
      ],
      teamLinesPerMatch: 3,
      teamStandingsMode: "total_line_wins",
      defaultAskDaysBefore: 5,
      defaultReminderDaysBefore: 2,
    });
    expect(updatedByDana.defaultVenue).toBe("Elmhurst Indoor Courts");
    expect(updatedByDana.organizerCount).toBe(3);
    expect(updatedByDana.organizers.map((o) => o.userId)).toEqual([
      owner.organizer.id,
      existingCoUser.organizer.id,
      newPersonUser.organizer.id,
    ]);

    // Revocation and expiration checks.
    const inviteToRevoke = await harness.createCoOrganizerInvite(created.id);
    await harness.revokeCoOrganizerInvite(created.id, inviteToRevoke.invite.id);
    expect((await anon.previewCoOrganizerInvite(inviteToRevoke.token)).status).toBe("revoked");
    await expect(charlie.acceptCoOrganizerInvite(inviteToRevoke.token)).rejects.toSatisfy(
      (err: unknown) => toAppError(err).code === "CONFLICT",
    );

    const inviteToExpire = await harness.createCoOrganizerInvite(created.id);
    harness.clock.advanceBy(8 * 24 * 60 * 60 * 1000);
    expect((await anon.previewCoOrganizerInvite(inviteToExpire.token)).status).toBe("expired");
    await expect(charlie.acceptCoOrganizerInvite(inviteToExpire.token)).rejects.toSatisfy(
      (err: unknown) => toAppError(err).code === "CONFLICT",
    );

    expect((await anon.previewCoOrganizerInvite("not-a-real-token")).status).toBe("invalid");
  });

  it("grants isOrganizer when a signed-in player accepts a co-organizer invite and handles concurrent sign-up races", async () => {
    harness = createTestHarness({ now: "2026-05-01T12:00:00.000Z" });

    await harness.signUp({
      name: "Lead Organizer",
      email: "lead-coorg@clubtennis.org",
      password: "match-point-11",
    });

    const created = await harness.createLeague({
      name: "Co-Org Promotion League",
      discipline: "singles",
      format: "pool",
      timezone: "America/New_York",
      defaultVenue: "Park Courts",
      defaultCourtSlots: [{ court: "Court 1", startTime: "18:00" }],
      defaultAskDaysBefore: 4,
      defaultReminderDaysBefore: 1,
    });

    // Signed-in player-only account accepts a co-organizer invite and becomes an organizer + member.
    const player = harness.createVisitor();
    const signedPlayer = await player.signUpPlayer({
      name: "Pat Player",
      email: "pat-player@clubtennis.org",
      password: "player-pass-123",
      adultConfirmed: true,
    });
    expect(signedPlayer.account).toMatchObject({ isPlayer: true, isOrganizer: false });
    await expect(player.listLeagues()).rejects.toSatisfy(
      (err: unknown) => toAppError(err).code === "FORBIDDEN",
    );

    const playerInvite = await harness.createCoOrganizerInvite(created.id);
    const accepted = await player.acceptCoOrganizerInvite(playerInvite.token);
    expect(accepted).toEqual({
      leagueId: created.id,
      leagueName: "Co-Org Promotion League",
      alreadyOrganizer: false,
    });
    expect(await player.getSessionAccount()).toMatchObject({
      id: signedPlayer.account.id,
      isPlayer: true,
      isOrganizer: true,
    });
    expect((await player.listLeagues()).map((l) => l.id)).toEqual([created.id]);

    // Concurrent new-user sign-ups against a single league invite -> exactly 1 succeeds, no orphan.
    const raceInvite = await harness.createCoOrganizerInvite(created.id);
    const racerA = harness.createVisitor();
    const racerB = harness.createVisitor();
    const [resA, resB] = await Promise.allSettled([
      racerA.signUpWithCoOrganizerInvite({
        name: "Racer A",
        email: "coorg-race-a@clubtennis.org",
        password: "password-12345",
        token: raceInvite.token,
      }),
      racerB.signUpWithCoOrganizerInvite({
        name: "Racer B",
        email: "coorg-race-b@clubtennis.org",
        password: "password-12345",
        token: raceInvite.token,
      }),
    ]);

    const settled = [resA, resB];
    expect(settled.filter((r) => r.status === "fulfilled")).toHaveLength(1);
    const loser = settled.find((r) => r.status === "rejected");
    expect(loser?.status).toBe("rejected");
    if (loser?.status === "rejected") {
      expect(toAppError(loser.reason).code).toBe("CONFLICT");
    }

    const updated = await harness.getLeague(created.id);
    expect(updated.organizerCount).toBe(3);
  });

  it("allows removing a co-organizer while preventing removal of the last remaining Organizer", async () => {
    harness = createTestHarness();

    const owner = await harness.signUp({
      name: "Lead Organizer",
      email: "lead@clubtennis.org",
      password: "match-point-11",
    });

    const created = await harness.createLeague({
      name: "Friday Singles",
      discipline: "singles",
      format: "pool",
      timezone: "America/New_York",
      defaultVenue: "Central Park Courts",
      defaultCourtSlots: [{ court: "Court 1", startTime: "17:30" }],
      defaultAskDaysBefore: 4,
      defaultReminderDaysBefore: 1,
    });

    // Cannot remove the sole Organizer.
    await expect(harness.removeLeagueOrganizer(created.id, owner.organizer.id)).rejects.toSatisfy(
      (err: unknown) => toAppError(err).code === "CONFLICT",
    );

    // Add a co-organizer.
    const co = harness.createVisitor();
    const coUser = await co.signUp({
      name: "Co Organizer",
      email: "co@clubtennis.org",
      password: "second-serve-22",
    });
    const invite = await harness.createCoOrganizerInvite(created.id);
    await co.acceptCoOrganizerInvite(invite.token);

    // Co-organizer has equal authority and can remove the original Organizer (or be removed).
    await harness.removeLeagueOrganizer(created.id, coUser.organizer.id);

    // Removed co-organizer immediately loses access.
    expect(await co.listLeagues()).toEqual([]);
    await expect(co.getLeague(created.id)).rejects.toSatisfy(
      (err: unknown) => toAppError(err).code === "FORBIDDEN",
    );

    // Remaining Organizer still cannot be removed as the last Organizer.
    await expect(harness.removeLeagueOrganizer(created.id, owner.organizer.id)).rejects.toSatisfy(
      (err: unknown) => toAppError(err).code === "CONFLICT",
    );
  });

  it("allows discipline and format edits before any Season exists, exposes hasSeasons, and rejects changing them with CONFLICT once a Season exists", async () => {
    harness = createTestHarness();

    await harness.signUp({
      name: "Guard Organizer",
      email: "guard@clubtennis.org",
      password: "match-point-11",
    });

    const created = await harness.createLeague({
      name: "Thursday League",
      discipline: "singles",
      format: "pool",
      timezone: "America/New_York",
      defaultVenue: "Park Courts",
      defaultCourtSlots: [{ court: "Court 1", startTime: "18:00" }],
      defaultAskDaysBefore: 5,
      defaultReminderDaysBefore: 2,
    });
    expect(created.hasSeasons).toBe(false);

    // Before any Season exists, changing discipline and format succeeds.
    const editedBeforeSeason = await harness.updateLeague(created.id, {
      name: "Thursday League",
      discipline: "doubles",
      format: "team",
      timezone: "America/New_York",
      defaultVenue: "Park Courts",
      defaultCourtSlots: [{ court: "Court 1", startTime: "18:00" }],
      teamLinesPerMatch: 2,
      teamStandingsMode: "team_match_wins",
      defaultAskDaysBefore: 5,
      defaultReminderDaysBefore: 2,
    });
    expect(editedBeforeSeason.discipline).toBe("doubles");
    expect(editedBeforeSeason.format).toBe("team");
    expect(editedBeforeSeason.hasSeasons).toBe(false);

    // Create a Season.
    await harness.createSeason(created.id, {
      name: "Spring 2026",
      startDate: "2026-05-07",
      endDate: "2026-06-11",
    });

    const withSeason = await harness.getLeague(created.id);
    expect(withSeason.hasSeasons).toBe(true);

    // Changing discipline or format now fails with CONFLICT.
    await expect(
      harness.updateLeague(created.id, {
        name: "Thursday League",
        discipline: "singles",
        format: "team",
        timezone: "America/New_York",
        defaultVenue: "Park Courts",
        defaultCourtSlots: [{ court: "Court 1", startTime: "18:00" }],
        teamLinesPerMatch: 2,
        teamStandingsMode: "team_match_wins",
        defaultAskDaysBefore: 5,
        defaultReminderDaysBefore: 2,
      }),
    ).rejects.toSatisfy((err: unknown) => toAppError(err).code === "CONFLICT");

    await expect(
      harness.updateLeague(created.id, {
        name: "Thursday League",
        discipline: "doubles",
        format: "pool",
        timezone: "America/New_York",
        defaultVenue: "Park Courts",
        defaultCourtSlots: [{ court: "Court 1", startTime: "18:00" }],
        defaultAskDaysBefore: 5,
        defaultReminderDaysBefore: 2,
      }),
    ).rejects.toSatisfy((err: unknown) => toAppError(err).code === "CONFLICT");

    // Non-structural settings can still be updated while keeping discipline and format unchanged.
    const updatedVenue = await harness.updateLeague(created.id, {
      name: "Thursday Doubles Team",
      discipline: "doubles",
      format: "team",
      timezone: "America/New_York",
      defaultVenue: "Clubhouse Courts",
      defaultCourtSlots: [{ court: "Court 1", startTime: "18:30" }],
      teamLinesPerMatch: 2,
      teamStandingsMode: "team_match_wins",
      defaultAskDaysBefore: 6,
      defaultReminderDaysBefore: 2,
    });
    expect(updatedVenue.defaultVenue).toBe("Clubhouse Courts");
    expect(updatedVenue.hasSeasons).toBe(true);
  });
});

describe("Gender Category on Leagues application seam", () => {
  let harness: TestHarness | undefined;

  afterEach(() => {
    harness?.close();
    harness = undefined;
  });

  it("stores each Gender Category on create, defaults to Open, and rejects Mixed with singles", async () => {
    harness = createTestHarness({ now: "2026-04-10T14:00:00.000Z" });
    await harness.signUp({
      name: "Claire Vance",
      email: "claire@clubtennis.org",
      password: "topspin-lob-99",
    });

    const open = await harness.createLeague(doublesLeagueInput({ name: "Open Doubles" }));
    expect(open.genderCategory).toBe("open");

    const mens = await harness.createLeague(
      doublesLeagueInput({ name: "Men's Doubles", genderCategory: "mens" }),
    );
    const womens = await harness.createLeague(
      doublesLeagueInput({ name: "Women's Doubles", genderCategory: "womens" }),
    );
    const mixed = await harness.createLeague(
      doublesLeagueInput({ name: "Mixed Doubles", genderCategory: "mixed" }),
    );
    expect([mens.genderCategory, womens.genderCategory, mixed.genderCategory]).toEqual([
      "mens",
      "womens",
      "mixed",
    ]);

    const listed = await harness.listLeagues();
    expect(listed.map((l) => [l.name, l.genderCategory])).toEqual([
      ["Men's Doubles", "mens"],
      ["Mixed Doubles", "mixed"],
      ["Open Doubles", "open"],
      ["Women's Doubles", "womens"],
    ]);
    expect((await harness.getLeague(mixed.id)).genderCategory).toBe("mixed");

    await expect(
      harness.createLeague(
        doublesLeagueInput({
          name: "Mixed Singles",
          discipline: "singles",
          format: "pool",
          teamLinesPerMatch: null,
          teamStandingsMode: null,
          genderCategory: "mixed",
        }),
      ),
    ).rejects.toSatisfy(
      (err: unknown) =>
        toAppError(err).code === "VALIDATION" && toAppError(err).field === "genderCategory",
    );
  });

  it("keeps a stored Gender Category when an update omits it and edits it while Seasons exist", async () => {
    harness = createTestHarness({ now: "2026-04-10T14:00:00.000Z" });
    await harness.signUp({
      name: "Morgan Ellis",
      email: "morgan@clubtennis.org",
      password: "drop-shot-winner-1",
    });

    const created = await harness.createLeague(
      doublesLeagueInput({ name: "Ladies Team Doubles", genderCategory: "womens" }),
    );
    const season = await harness.createSeason(created.id, {
      name: "Spring 2026",
      startDate: "2026-05-06",
      endDate: "2026-05-27",
    });

    const renamed = await harness.updateLeague(
      created.id,
      doublesLeagueInput({ name: "Women's Team Doubles" }),
    );
    expect(renamed.genderCategory).toBe("womens");
    expect(renamed.hasSeasons).toBe(true);
    expect(season.season.id).toBeTruthy();

    const relabeled = await harness.updateLeague(
      created.id,
      doublesLeagueInput({ name: "Club Mixed Doubles", genderCategory: "mixed" }),
    );
    expect(relabeled.genderCategory).toBe("mixed");

    const backToOpen = await harness.updateLeague(
      created.id,
      doublesLeagueInput({ name: "Club Mixed Doubles", genderCategory: "open" }),
    );
    expect(backToOpen.genderCategory).toBe("open");
  });

  it("rejects a stored Mixed League updated to singles when the update omits genderCategory", async () => {
    harness = createTestHarness({ now: "2026-04-10T14:00:00.000Z" });
    await harness.signUp({
      name: "Morgan Ellis",
      email: "morgan@clubtennis.org",
      password: "drop-shot-winner-1",
    });

    const created = await harness.createLeague(
      doublesLeagueInput({ name: "Mixed Doubles", genderCategory: "mixed" }),
    );

    await expect(
      harness.updateLeague(
        created.id,
        doublesLeagueInput({
          name: "Mixed Doubles",
          discipline: "singles",
          format: "pool",
          teamLinesPerMatch: null,
          teamStandingsMode: null,
        }),
      ),
    ).rejects.toSatisfy(
      (err: unknown) =>
        toAppError(err).code === "VALIDATION" && toAppError(err).field === "genderCategory",
    );
  });

  it("exposes the Gender Category on the Player portal and public Season data", async () => {
    harness = createTestHarness({ now: "2026-04-10T14:00:00.000Z" });
    await harness.signUp({
      name: "Claire Vance",
      email: "claire@clubtennis.org",
      password: "topspin-lob-99",
    });

    const league = await harness.createLeague(
      doublesLeagueInput({ name: "Tuesday Mixed Doubles", genderCategory: "mixed" }),
    );
    const season = await harness.createSeason(league.id, {
      name: "Spring 2026",
      startDate: "2026-05-06",
      endDate: "2026-05-27",
    });
    const player = await harness.createPlayer(league.id, {
      name: "Riley Player",
      email: "riley@example.com",
      preferredChannel: "email",
    });

    const anon = harness.createVisitor();
    const portal = await anon.getPlayerPortalByToken(player.magicToken ?? "");
    if (portal.status !== "valid") {
      throw new Error("Expected a valid Player portal");
    }
    expect(portal.league.genderCategory).toBe("mixed");

    const publicSeason = await anon.getPublicSeasonByToken(season.season.shareToken);
    if (publicSeason.status !== "valid") {
      throw new Error("Expected a valid public Season");
    }
    expect(publicSeason.league.genderCategory).toBe("mixed");
  });
});
