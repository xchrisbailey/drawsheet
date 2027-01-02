import { createHash } from "node:crypto";
import { afterEach, describe, expect, it } from "vite-plus/test";
import { and, eq } from "drizzle-orm";
import { toAppError } from "#/server/errors.ts";
import { notificationDelivery, playerProfile, recruitmentInvite, user } from "#/server/schema.ts";
import type { TestHarness, TestVisitor } from "#/server/test-harness.ts";
import { createTestHarness } from "#/server/test-harness.ts";
import type { PlayerProfileInput } from "./profile.schema.ts";
import { updatePlayerProfile } from "./profile.server.ts";
import { updateRecruitmentSettings } from "./recruitment.server.ts";
import {
  INVITATION_TTL_MS,
  SEARCH_PHOTO_MAX_CHARS_PER_RESULT,
  SEARCH_PHOTO_MAX_TOTAL_CHARS,
  SEARCH_RESULT_LIMIT,
  listSeasonInvitations,
  revokeRecruitmentInvite,
  searchPlayers,
  sendRecruitmentInvite,
} from "./search.server.ts";
import type { PlayerSearchResult } from "./search.server.ts";

const PNG_DATA_URL = "data:image/png;base64,iVBORw0KGgo=";

const profileInput = (overrides: Partial<PlayerProfileInput> = {}): PlayerProfileInput => ({
  displayName: "Avery Stone",
  photo: null,
  location: "Portland, OR",
  radius: 25,
  timezone: "America/Los_Angeles",
  availability: "Tue and Thu after 6pm",
  preferences: ["singles", "competitive"],
  ntrp: 4,
  utr: 6.25,
  regular: true,
  sub: true,
  discoverable: true,
  paused: false,
  unavailable: false,
  notify: true,
  ...overrides,
});

type SetupOptions = {
  subOpen?: boolean;
  name?: string;
  email?: string;
};

async function createSeason(
  harness: TestHarness,
  visitor: TestVisitor,
  options: SetupOptions = {},
) {
  const name = options.name ?? "Claire Vance";
  const { organizer } = await visitor.signUp({
    name,
    email: options.email ?? `${name.toLowerCase().replaceAll(" ", ".")}@club.org`,
    password: "topspin-lob-99",
  });
  const league = await visitor.createLeague({
    name: `${name}'s League`,
    discipline: "doubles",
    format: "pool",
    timezone: "America/New_York",
    defaultVenue: "Oakridge Tennis Center",
    defaultCourtSlots: [{ court: "Court 1", startTime: "18:30" }],
    teamLinesPerMatch: null,
    teamStandingsMode: null,
    defaultAskDaysBefore: 5,
    defaultReminderDaysBefore: 2,
  });
  const season = await visitor.createSeason(league.id, {
    name: "Spring 2026",
    startDate: "2026-05-05",
    endDate: "2026-05-26",
  });
  const seasonId = season.season.id;
  if (options.subOpen !== undefined) {
    await updateRecruitmentSettings(harness.db, organizer.id, league.id, seasonId, {
      listed: true,
      location: "Oakridge Tennis Center",
      schedule: "Tuesdays 6:30 PM",
      level: "3.5-4.5 NTRP",
      capacity: 12,
      subOpen: options.subOpen,
      entry: "approval",
    });
  }
  return { organizer, leagueId: league.id, seasonId };
}

async function signUpPlayer(
  harness: TestHarness,
  name: string,
  email: string,
  input: Partial<PlayerProfileInput> = {},
) {
  const { account } = await harness.createVisitor().signUpPlayer({
    name,
    email,
    password: "topspin-lob-99",
    adultConfirmed: true,
  });
  await updatePlayerProfile(harness.db, account.id, profileInput({ displayName: name, ...input }));
  return account;
}

describe("community organizer player search and invitations", () => {
  let harness: TestHarness | undefined;

  afterEach(() => {
    harness?.close();
    harness = undefined;
  });

  it("filters discoverable Players by location, ratings, availability, preference and invitation kind without exposing private fields", async () => {
    harness = createTestHarness({ now: "2026-04-10T14:00:00.000Z" });
    const setup = await createSeason(harness, harness, { subOpen: true });

    const avery = await signUpPlayer(harness, "Avery Stone", "avery@example.com", {
      photo: PNG_DATA_URL,
      location: "Portland, OR",
      availability: "Tue and Thu after 6pm",
      preferences: ["singles", "competitive"],
      ntrp: 4,
      utr: 6.25,
      regular: true,
      sub: true,
      notify: false,
    });
    const blake = await signUpPlayer(harness, "Blake Rivera", "blake@example.com", {
      location: "Seattle, WA",
      availability: "Saturday mornings",
      preferences: ["doubles", "mixed_doubles"],
      ntrp: 3.5,
      utr: 5,
      regular: true,
      sub: false,
    });
    const casey = await signUpPlayer(harness, "Casey Lin", "casey@example.com", {
      location: "Portland, OR",
      availability: "Wednesday nights",
      preferences: ["doubles", "recreational"],
      ntrp: 4.5,
      utr: 7,
      regular: false,
      sub: true,
    });
    await signUpPlayer(harness, "Hidden Player", "hidden@example.com", {
      discoverable: false,
    });
    await signUpPlayer(harness, "No Kinds Player", "nokinds@example.com", {
      regular: false,
      sub: false,
    });

    const names = async (filters?: Parameters<typeof searchPlayers>[4]) =>
      (
        await searchPlayers(
          harness!.db,
          setup.organizer.id,
          setup.leagueId,
          setup.seasonId,
          filters,
        )
      ).map((result) => result.displayName);

    expect(await names()).toEqual(["Avery Stone", "Blake Rivera", "Casey Lin"]);
    expect(await names({ location: "portland" })).toEqual(["Avery Stone", "Casey Lin"]);
    expect(await names({ location: "hidden" })).toEqual([]);
    expect(await names({ availability: "saturday" })).toEqual(["Blake Rivera"]);
    expect(await names({ preference: "singles" })).toEqual(["Avery Stone"]);
    expect(await names({ preference: "doubles" })).toEqual(["Blake Rivera", "Casey Lin"]);
    expect(await names({ minNtrp: 4 })).toEqual(["Avery Stone", "Casey Lin"]);
    expect(await names({ maxNtrp: 3.5 })).toEqual(["Blake Rivera"]);
    expect(await names({ minNtrp: 3.75, maxNtrp: 4.25 })).toEqual(["Avery Stone"]);
    expect(await names({ minUtr: 6.5 })).toEqual(["Casey Lin"]);
    expect(await names({ maxUtr: 5.5 })).toEqual(["Blake Rivera"]);
    expect(await names({ kind: "regular" })).toEqual(["Avery Stone", "Blake Rivera"]);
    expect(await names({ kind: "sub" })).toEqual(["Avery Stone", "Casey Lin"]);

    const results = await searchPlayers(
      harness.db,
      setup.organizer.id,
      setup.leagueId,
      setup.seasonId,
    );
    const averyResult = results.find((result) => result.displayName === "Avery Stone");
    expect(averyResult).toMatchObject({
      location: "Portland, OR",
      radius: 25,
      timezone: "America/Los_Angeles",
      preferences: ["singles", "competitive"],
      ntrp: 4,
      utr: 6.25,
      regular: true,
      sub: true,
      photo: PNG_DATA_URL,
      canInvite: ["regular", "sub"],
      pendingInvites: [],
    });
    expect(averyResult?.searchId).toBeTruthy();
    expect(averyResult?.searchId).not.toBe(avery.id);

    const serialized = JSON.stringify(results);
    for (const forbidden of [
      "email",
      "phone",
      "preferredChannel",
      "smsOptedOut",
      "emailOptedOut",
      "notify",
      "paused",
      "unavailable",
      "userId",
      "avery@example.com",
      "blake@example.com",
      "casey@example.com",
      avery.id,
      blake.id,
      casey.id,
    ]) {
      expect(serialized).not.toContain(forbidden);
    }
  });

  it("checks live consent and Sub List openness on search and invitation", async () => {
    harness = createTestHarness({ now: "2026-04-10T14:00:00.000Z" });
    const setup = await createSeason(harness, harness, { subOpen: true });
    const player = await signUpPlayer(harness, "Avery Stone", "avery@example.com", {
      regular: true,
      sub: true,
    });

    const [found] = await searchPlayers(
      harness.db,
      setup.organizer.id,
      setup.leagueId,
      setup.seasonId,
    );
    expect(found).toBeTruthy();

    const previous = await sendRecruitmentInvite(
      harness.db,
      setup.organizer.id,
      setup.leagueId,
      setup.seasonId,
      { searchId: found.searchId, kind: "sub" },
      harness.clock,
    );
    // Hiding a profile removes it from search and blocks new invitations immediately.
    await updatePlayerProfile(
      harness.db,
      player.id,
      profileInput({ displayName: "Private name", discoverable: false }),
    );
    expect(
      (
        await listSeasonInvitations(
          harness.db,
          setup.organizer.id,
          setup.leagueId,
          setup.seasonId,
          harness.clock,
        )
      )[0].displayName,
    ).toBe("Private player");
    expect(
      (
        await revokeRecruitmentInvite(
          harness.db,
          setup.organizer.id,
          setup.leagueId,
          setup.seasonId,
          previous.id,
          harness.clock,
        )
      ).displayName,
    ).toBe("Private player");
    expect(
      await searchPlayers(harness.db, setup.organizer.id, setup.leagueId, setup.seasonId),
    ).toEqual([]);
    await expect(
      sendRecruitmentInvite(
        harness.db,
        setup.organizer.id,
        setup.leagueId,
        setup.seasonId,
        { searchId: found.searchId, kind: "regular" },
        harness.clock,
      ),
    ).rejects.toSatisfy((err: unknown) => toAppError(err).code === "CONFLICT");

    // Pausing keeps consent but prevents new invites.
    for (const flag of ["paused", "unavailable"] as const) {
      await updatePlayerProfile(
        harness.db,
        player.id,
        profileInput({ displayName: "Avery Stone", [flag]: true }),
      );
      expect(
        await searchPlayers(harness.db, setup.organizer.id, setup.leagueId, setup.seasonId),
      ).toMatchObject([{ canInvite: [] }]);
      await expect(
        sendRecruitmentInvite(
          harness.db,
          setup.organizer.id,
          setup.leagueId,
          setup.seasonId,
          { searchId: found.searchId, kind: "regular" },
          harness.clock,
        ),
      ).rejects.toThrow("not accepting invitations");
    }

    await updatePlayerProfile(harness.db, player.id, profileInput({ displayName: "Avery Stone" }));
    const [visibleAgain] = await searchPlayers(
      harness.db,
      setup.organizer.id,
      setup.leagueId,
      setup.seasonId,
    );
    expect(visibleAgain?.displayName).toBe("Avery Stone");

    // Closing the Sub List removes sub-only Players and blocks sub invitations.
    await updatePlayerProfile(
      harness.db,
      player.id,
      profileInput({ displayName: "Avery Stone", regular: false, sub: true }),
    );
    await updateRecruitmentSettings(
      harness.db,
      setup.organizer.id,
      setup.leagueId,
      setup.seasonId,
      {
        listed: true,
        location: "Oakridge Tennis Center",
        schedule: "Tuesdays 6:30 PM",
        level: "3.5-4.5 NTRP",
        capacity: 12,
        subOpen: false,
        entry: "approval",
      },
    );
    expect(
      await searchPlayers(harness.db, setup.organizer.id, setup.leagueId, setup.seasonId),
    ).toEqual([]);
    await expect(
      sendRecruitmentInvite(
        harness.db,
        setup.organizer.id,
        setup.leagueId,
        setup.seasonId,
        { searchId: visibleAgain.searchId, kind: "sub" },
        harness.clock,
      ),
    ).rejects.toSatisfy((err: unknown) => toAppError(err).code === "CONFLICT");

    // Consent granted for sub only rejects regular invitations.
    await expect(
      sendRecruitmentInvite(
        harness.db,
        setup.organizer.id,
        setup.leagueId,
        setup.seasonId,
        { searchId: visibleAgain.searchId, kind: "regular" },
        harness.clock,
      ),
    ).rejects.toSatisfy((err: unknown) => toAppError(err).code === "CONFLICT");
  });

  it("isolates organizer permissions and rejects Seasons outside the managed League", async () => {
    harness = createTestHarness({ now: "2026-04-10T14:00:00.000Z" });
    const setup = await createSeason(harness, harness, { subOpen: true });
    const other = await createSeason(harness, harness.createVisitor(), {
      subOpen: true,
      name: "Sam Rivera",
      email: "sam@otherclub.org",
    });
    const player = await signUpPlayer(harness, "Avery Stone", "avery@example.com");
    const [result] = await searchPlayers(
      harness.db,
      setup.organizer.id,
      setup.leagueId,
      setup.seasonId,
    );

    await expect(
      searchPlayers(harness.db, other.organizer.id, setup.leagueId, setup.seasonId),
    ).rejects.toSatisfy((err: unknown) => toAppError(err).code === "FORBIDDEN");
    await expect(
      listSeasonInvitations(harness.db, other.organizer.id, setup.leagueId, setup.seasonId),
    ).rejects.toSatisfy((err: unknown) => toAppError(err).code === "FORBIDDEN");
    await expect(
      sendRecruitmentInvite(
        harness.db,
        other.organizer.id,
        setup.leagueId,
        setup.seasonId,
        { searchId: result.searchId, kind: "regular" },
        harness.clock,
      ),
    ).rejects.toSatisfy((err: unknown) => toAppError(err).code === "FORBIDDEN");

    const invite = await sendRecruitmentInvite(
      harness.db,
      setup.organizer.id,
      setup.leagueId,
      setup.seasonId,
      { searchId: result.searchId, kind: "regular" },
      harness.clock,
    );
    await expect(
      revokeRecruitmentInvite(
        harness.db,
        other.organizer.id,
        setup.leagueId,
        setup.seasonId,
        invite.id,
        harness.clock,
      ),
    ).rejects.toSatisfy((err: unknown) => toAppError(err).code === "FORBIDDEN");

    // A Season from another League cannot be targeted through this League.
    await expect(
      searchPlayers(harness.db, setup.organizer.id, setup.leagueId, other.seasonId),
    ).rejects.toSatisfy((err: unknown) => toAppError(err).code === "NOT_FOUND");
    await expect(
      listSeasonInvitations(harness.db, setup.organizer.id, setup.leagueId, other.seasonId),
    ).rejects.toSatisfy((err: unknown) => toAppError(err).code === "NOT_FOUND");
    await expect(
      sendRecruitmentInvite(
        harness.db,
        setup.organizer.id,
        setup.leagueId,
        other.seasonId,
        { searchId: result.searchId, kind: "regular" },
        harness.clock,
      ),
    ).rejects.toSatisfy((err: unknown) => toAppError(err).code === "NOT_FOUND");
    await expect(
      revokeRecruitmentInvite(
        harness.db,
        setup.organizer.id,
        setup.leagueId,
        other.seasonId,
        invite.id,
        harness.clock,
      ),
    ).rejects.toSatisfy((err: unknown) => toAppError(err).code === "NOT_FOUND");

    // The invitation remains owned by the original League.
    expect(
      harness.db.select().from(recruitmentInvite).where(eq(recruitmentInvite.id, invite.id)).get()
        ?.seasonId,
    ).toBe(setup.seasonId);
    expect(
      harness.db
        .select()
        .from(recruitmentInvite)
        .where(
          and(
            eq(recruitmentInvite.userId, player.id),
            eq(recruitmentInvite.seasonId, other.seasonId),
          ),
        )
        .all(),
    ).toEqual([]);
  });

  it("prevents duplicate active invitations, expires after seven days, and supports revoke and re-invite", async () => {
    harness = createTestHarness({ now: "2026-04-10T14:00:00.000Z" });
    const setup = await createSeason(harness, harness, { subOpen: true });
    const player = await signUpPlayer(harness, "Avery Stone", "avery@example.com", {
      regular: true,
      sub: true,
    });
    const [result] = await searchPlayers(
      harness.db,
      setup.organizer.id,
      setup.leagueId,
      setup.seasonId,
      {},
      harness.clock,
    );
    const startedAt = harness.clock.now();

    const regular = await sendRecruitmentInvite(
      harness.db,
      setup.organizer.id,
      setup.leagueId,
      setup.seasonId,
      { searchId: result.searchId, kind: "regular" },
      harness.clock,
    );
    expect(regular).toMatchObject({
      displayName: "Avery Stone",
      kind: "regular",
      status: "pending",
    });
    expect(regular.createdAt.getTime()).toBe(startedAt.getTime());
    expect(regular.expiresAt.getTime()).toBe(startedAt.getTime() + INVITATION_TTL_MS);
    expect(JSON.stringify(regular)).not.toContain(player.id);
    expect(JSON.stringify(regular)).not.toContain("avery@example.com");

    await expect(
      sendRecruitmentInvite(
        harness.db,
        setup.organizer.id,
        setup.leagueId,
        setup.seasonId,
        { searchId: result.searchId, kind: "regular" },
        harness.clock,
      ),
    ).rejects.toSatisfy((err: unknown) => toAppError(err).code === "CONFLICT");

    await sendRecruitmentInvite(
      harness.db,
      setup.organizer.id,
      setup.leagueId,
      setup.seasonId,
      { searchId: result.searchId, kind: "sub" },
      harness.clock,
    );
    await expect(
      sendRecruitmentInvite(
        harness.db,
        setup.organizer.id,
        setup.leagueId,
        setup.seasonId,
        { searchId: result.searchId, kind: "sub" },
        harness.clock,
      ),
    ).rejects.toSatisfy((err: unknown) => toAppError(err).code === "CONFLICT");

    const invitesBeforeExpiry = await listSeasonInvitations(
      harness.db,
      setup.organizer.id,
      setup.leagueId,
      setup.seasonId,
      harness.clock,
    );
    expect(
      invitesBeforeExpiry
        .toSorted((a, b) => a.kind.localeCompare(b.kind))
        .map((row) => [row.kind, row.status]),
    ).toEqual([
      ["regular", "pending"],
      ["sub", "pending"],
    ]);
    expect(JSON.stringify(invitesBeforeExpiry)).not.toContain("avery@example.com");
    expect(JSON.stringify(invitesBeforeExpiry)).not.toContain(player.id);

    // Search reflects pending invitations so the UI can prevent duplicates.
    const whilePending = await searchPlayers(
      harness.db,
      setup.organizer.id,
      setup.leagueId,
      setup.seasonId,
      {},
      harness.clock,
    );
    expect(whilePending[0]?.pendingInvites.toSorted()).toEqual(["regular", "sub"]);

    harness.clock.advanceBy(INVITATION_TTL_MS + 1000);
    const afterExpiry = await listSeasonInvitations(
      harness.db,
      setup.organizer.id,
      setup.leagueId,
      setup.seasonId,
      harness.clock,
    );
    expect(afterExpiry.every((row) => row.status === "expired")).toBe(true);
    const searchAfterExpiry = await searchPlayers(
      harness.db,
      setup.organizer.id,
      setup.leagueId,
      setup.seasonId,
      {},
      harness.clock,
    );
    expect(searchAfterExpiry[0]?.pendingInvites).toEqual([]);

    const renewed = await sendRecruitmentInvite(
      harness.db,
      setup.organizer.id,
      setup.leagueId,
      setup.seasonId,
      { searchId: result.searchId, kind: "regular" },
      harness.clock,
    );
    expect(renewed.status).toBe("pending");
    expect(renewed.expiresAt.getTime()).toBe(harness.clock.now().getTime() + INVITATION_TTL_MS);

    const revoked = await revokeRecruitmentInvite(
      harness.db,
      setup.organizer.id,
      setup.leagueId,
      setup.seasonId,
      renewed.id,
      harness.clock,
    );
    expect(revoked.status).toBe("revoked");
    await expect(
      revokeRecruitmentInvite(
        harness.db,
        setup.organizer.id,
        setup.leagueId,
        setup.seasonId,
        renewed.id,
        harness.clock,
      ),
    ).rejects.toSatisfy((err: unknown) => toAppError(err).code === "CONFLICT");

    // Revoked invitations do not block a fresh invitation.
    const afterRevoke = await sendRecruitmentInvite(
      harness.db,
      setup.organizer.id,
      setup.leagueId,
      setup.seasonId,
      { searchId: result.searchId, kind: "regular" },
      harness.clock,
    );
    expect(afterRevoke.status).toBe("pending");

    const rows = harness.db
      .select()
      .from(recruitmentInvite)
      .where(eq(recruitmentInvite.seasonId, setup.seasonId))
      .all();
    expect(rows).toHaveLength(4);
    expect(rows.filter((row) => row.status === "pending")).toHaveLength(1);
    expect(rows.filter((row) => row.status === "expired")).toHaveLength(2);
    expect(rows.filter((row) => row.status === "revoked")).toHaveLength(1);

    // Invitations stay in-app only: no delivery rows or outbound notifications.
    expect(harness.db.select().from(notificationDelivery).all()).toEqual([]);
    expect(harness.notifications.messages).toEqual([]);
  });

  it("caps result count and bounds photo payload across results", async () => {
    harness = createTestHarness({ now: "2026-04-10T14:00:00.000Z" });
    const setup = await createSeason(harness, harness, { subOpen: true });
    const smallPhoto = `data:image/png;base64,${"A".repeat(100_000)}`;
    const hugePhoto = `data:image/png;base64,${"A".repeat(SEARCH_PHOTO_MAX_CHARS_PER_RESULT + 10)}`;

    for (let index = 0; index < 30; index += 1) {
      const userId = `bulk-user-${String(index).padStart(2, "0")}`;
      harness.db
        .insert(user)
        .values({
          id: userId,
          name: `Player ${index}`,
          email: `player${index}@example.com`,
          isPlayer: true,
        })
        .run();
      harness.db
        .insert(playerProfile)
        .values({
          userId,
          displayName: `Player ${String(index).padStart(2, "0")}`,
          photo: index === 0 ? hugePhoto : smallPhoto,
          location: "Portland, OR",
          regular: true,
          discoverable: true,
        })
        .run();
    }

    const results: Array<PlayerSearchResult> = await searchPlayers(
      harness.db,
      setup.organizer.id,
      setup.leagueId,
      setup.seasonId,
    );
    expect(results).toHaveLength(SEARCH_RESULT_LIMIT);
    expect(results[0]?.photo).toBeNull();
    const photoChars = results.reduce((total, row) => total + (row.photo?.length ?? 0), 0);
    expect(photoChars).toBeLessThanOrEqual(SEARCH_PHOTO_MAX_TOTAL_CHARS);
    for (const row of results) {
      if (row.photo) {
        expect(row.photo.length).toBeLessThanOrEqual(SEARCH_PHOTO_MAX_CHARS_PER_RESULT);
      }
    }
    expect(results.some((row) => row.photo === null)).toBe(true);
    expect(results.map((row) => row.displayName)).toEqual(
      results.map((row) => row.displayName).sort((a, b) => a.localeCompare(b)),
    );
  });

  it("derives searchId with a server-keyed season-scoped HMAC and rejects raw user IDs and unkeyed hashes", async () => {
    harness = createTestHarness({ now: "2026-04-10T14:00:00.000Z" });
    const setup = await createSeason(harness, harness, { subOpen: true });
    const secondSeason = await harness.createSeason(setup.leagueId, {
      name: "Fall 2026",
      startDate: "2026-09-01",
      endDate: "2026-09-29",
    });
    await updateRecruitmentSettings(
      harness.db,
      setup.organizer.id,
      setup.leagueId,
      secondSeason.season.id,
      {
        listed: true,
        location: "Oakridge Tennis Center",
        schedule: "Thursdays 6:30 PM",
        level: "3.5-4.5 NTRP",
        capacity: 12,
        subOpen: true,
        entry: "approval",
      },
    );
    const player = await signUpPlayer(harness, "Avery Stone", "avery@example.com");

    const [firstSearch] = await searchPlayers(
      harness.db,
      setup.organizer.id,
      setup.leagueId,
      setup.seasonId,
    );
    const [secondSearch] = await searchPlayers(
      harness.db,
      setup.organizer.id,
      setup.leagueId,
      secondSeason.season.id,
    );
    expect(firstSearch?.searchId).toBeTruthy();
    expect(secondSearch?.searchId).toBeTruthy();
    // Season-scoped: the same player gets distinct handles across seasons.
    expect(firstSearch?.searchId).not.toBe(secondSearch?.searchId);

    const legacyUnkeyedHash = createHash("sha256")
      .update(`drawsheet:player-search:${player.id}`)
      .digest("base64url");
    expect(firstSearch?.searchId).not.toBe(legacyUnkeyedHash);
    expect(firstSearch?.searchId).not.toBe(player.id);

    // Raw userId, unkeyed hash, and handles from another season are all rejected.
    for (const forged of [player.id, legacyUnkeyedHash, secondSearch.searchId]) {
      await expect(
        sendRecruitmentInvite(
          harness.db,
          setup.organizer.id,
          setup.leagueId,
          setup.seasonId,
          { searchId: forged, kind: "regular" },
          harness.clock,
        ),
      ).rejects.toSatisfy((err: unknown) => toAppError(err).code === "NOT_FOUND");
    }

    // Rotating the server secret changes the HMAC handle.
    const originalSecret = process.env.BETTER_AUTH_SECRET;
    try {
      process.env.BETTER_AUTH_SECRET = "rotated-secret-key-for-testing-hmac-123456";
      const [rotatedSearch] = await searchPlayers(
        harness.db,
        setup.organizer.id,
        setup.leagueId,
        setup.seasonId,
      );
      expect(rotatedSearch?.searchId).toBeTruthy();
      expect(rotatedSearch?.searchId).not.toBe(firstSearch?.searchId);
    } finally {
      if (originalSecret === undefined) {
        delete process.env.BETTER_AUTH_SECRET;
      } else {
        process.env.BETTER_AUTH_SECRET = originalSecret;
      }
    }
  });
});

describe("search schema validation", () => {
  it("rejects inverted rating ranges through server functions", async () => {
    const { playerSearchFiltersSchema } = await import("./search.schema.ts");
    expect(playerSearchFiltersSchema.safeParse({ minNtrp: 4.5, maxNtrp: 3.5 }).success).toBe(false);
    expect(playerSearchFiltersSchema.safeParse({ minUtr: 8, maxUtr: 4 }).success).toBe(false);
    expect(playerSearchFiltersSchema.safeParse({ minNtrp: 3.5, maxNtrp: 4.5 }).success).toBe(true);
  });
});
