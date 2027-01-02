import { and, eq } from "drizzle-orm";
import { afterEach, describe, expect, it } from "vite-plus/test";
import { toAppError } from "#/server/errors.ts";
import {
  application,
  leagueDay,
  match,
  matchSlot,
  recruitmentInvite,
  seasonPoolMember,
  subEnrollment,
  subInvite,
} from "#/server/schema.ts";
import type { TestHarness } from "#/server/test-harness.ts";
import { createTestHarness } from "#/server/test-harness.ts";
import {
  CLAIM_LINK_TTL_MS,
  consumeClaim,
  generateClaim,
  listClaimPlayers,
  listLinkedPlayers,
  revokeClaim,
  unlinkPlayer,
} from "./claims.server.ts";

function tokenFromPath(claimPath: string): string {
  return new URLSearchParams(claimPath.split("#")[1]).get("claim") ?? "";
}

async function createLeague(harness: TestHarness, name: string) {
  const organizer =
    (await harness.getSessionOrganizer()) ??
    (
      await harness.signUp({
        name: `Organizer ${name}`,
        email: `organizer-${name.toLowerCase().replaceAll(/\s+/g, "-")}@example.org`,
        password: "topspin-lob-99",
      })
    ).organizer;
  const league = await harness.createLeague({
    name,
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
  const season = await harness.createSeason(league.id, {
    name: "Spring 2026",
    startDate: "2026-05-05",
    endDate: "2026-05-26",
  });
  return { organizer, league, seasonId: season.season.id };
}

describe("claims, links and unlink cleanup", () => {
  let harness: TestHarness | undefined;

  afterEach(() => {
    harness?.close();
    harness = undefined;
  });

  it("consumes a single-use link, supports multiple Leagues and unlink preserves history while clearing privileges", async () => {
    harness = createTestHarness({ now: "2026-04-10T14:00:00.000Z" });
    const first = await createLeague(harness, "Thursday Doubles");
    const second = await createLeague(harness, "Monday Singles");

    const alex = await harness.createPlayer(first.league.id, {
      name: "Alex Rivera",
      email: "alex.rivera@example.org",
      preferredChannel: "email",
    });
    const blair = await harness.createPlayer(first.league.id, {
      name: "Blair Chen",
      email: "blair.chen@example.org",
      preferredChannel: "email",
    });
    const casey = await harness.createPlayer(second.league.id, {
      name: "Casey Morgan",
      email: "casey.morgan@example.org",
      preferredChannel: "email",
    });

    const playerVisitor = harness.createVisitor();
    const { account } = await playerVisitor.signUpPlayer({
      name: "Alex Account",
      email: "alex.account@example.org",
      password: "match-point-21",
      adultConfirmed: true,
    });

    const listedBefore = await listClaimPlayers(harness.db, first.organizer.id, first.league.id);
    expect(JSON.stringify(listedBefore)).not.toContain("alex.rivera@example.org");
    expect(JSON.stringify(listedBefore)).not.toContain("alex.account@example.org");

    const claim = await generateClaim(
      harness.db,
      harness.clock,
      first.organizer.id,
      first.league.id,
      alex.id,
      "http://localhost:3000",
    );
    expect(claim.claimUrl).toBe(`http://localhost:3000${claim.claimPath}`);
    expect(claim.claimPath.startsWith("/play?view=links#claim=")).toBe(true);
    const token = tokenFromPath(claim.claimPath);

    const consumed = await consumeClaim(harness.db, harness.clock, account.id, token);
    expect(consumed).toMatchObject({
      playerId: alex.id,
      leagueId: first.league.id,
      leagueName: first.league.name,
      playerName: "Alex Rivera",
    });

    // The claim is single-use.
    await expect(consumeClaim(harness.db, harness.clock, account.id, token)).rejects.toSatisfy(
      (error: unknown) => toAppError(error).code === "NOT_FOUND",
    );

    // A linked Player cannot get another claim link while linked.
    await expect(
      generateClaim(harness.db, harness.clock, first.organizer.id, first.league.id, alex.id),
    ).rejects.toSatisfy((error: unknown) => toAppError(error).code === "CONFLICT");

    // The same account can link a Player in a different League.
    const secondClaim = await generateClaim(
      harness.db,
      harness.clock,
      second.organizer.id,
      second.league.id,
      casey.id,
    );
    await consumeClaim(harness.db, harness.clock, account.id, tokenFromPath(secondClaim.claimPath));
    const linked = await listLinkedPlayers(harness.db, account.id);
    expect(linked.map((row) => row.playerId).sort()).toEqual([alex.id, casey.id].sort());

    // Seed historical membership plus link-bound privileges for the first League.
    const now = harness.clock.now();
    harness.db
      .insert(seasonPoolMember)
      .values({ seasonId: first.seasonId, playerId: alex.id, createdAt: now })
      .run();
    harness.db
      .insert(subEnrollment)
      .values({
        seasonId: first.seasonId,
        playerId: alex.id,
        userId: account.id,
        status: "approved",
        updatedAt: now,
      })
      .run();
    harness.db
      .insert(application)
      .values({
        seasonId: first.seasonId,
        userId: account.id,
        status: "pending",
        updatedAt: now,
      })
      .run();
    harness.db
      .insert(recruitmentInvite)
      .values({
        id: "invite-1",
        seasonId: first.seasonId,
        userId: account.id,
        kind: "sub",
        status: "pending",
        expiresAt: new Date(now.getTime() + 86_400_000),
        createdAt: now,
      })
      .run();

    const dayId = "day-1";
    const matchId = "match-1";
    const slotId = "slot-1";
    harness.db
      .insert(leagueDay)
      .values({
        id: dayId,
        seasonId: first.seasonId,
        leagueId: first.league.id,
        date: "2026-05-05",
        venue: "Oakridge Tennis Center",
        courtSlots: [{ court: "Court 1", startTime: "18:30" }],
        createdAt: now,
        updatedAt: now,
      })
      .run();
    harness.db
      .insert(match)
      .values({
        id: matchId,
        leagueId: first.league.id,
        seasonId: first.seasonId,
        leagueDayId: dayId,
        createdAt: now,
        updatedAt: now,
      })
      .run();
    harness.db
      .insert(matchSlot)
      .values({
        id: slotId,
        matchId,
        leagueId: first.league.id,
        seasonId: first.seasonId,
        leagueDayId: dayId,
        side: "a",
        position: 1,
        playerId: alex.id,
        status: "assigned",
        createdAt: now,
        updatedAt: now,
      })
      .run();
    harness.db
      .insert(subInvite)
      .values({
        id: "sub-offer-1",
        leagueId: first.league.id,
        seasonId: first.seasonId,
        leagueDayId: dayId,
        matchId,
        matchSlotId: slotId,
        candidatePlayerId: alex.id,
        invitedByUserId: first.organizer.id,
        tokenHash: "offer-token-hash",
        status: "pending",
        createdAt: now,
        updatedAt: now,
      })
      .run();

    const unlinked = await unlinkPlayer(harness.db, harness.clock, account.id, alex.id);
    expect(unlinked).toMatchObject({
      playerId: alex.id,
      leagueId: first.league.id,
      playerName: "Alex Rivera",
    });

    // The other League's link and the historical roster membership stay intact.
    expect((await listLinkedPlayers(harness.db, account.id)).map((row) => row.playerId)).toEqual([
      casey.id,
    ]);
    expect(
      harness.db
        .select()
        .from(seasonPoolMember)
        .where(
          and(
            eq(seasonPoolMember.seasonId, first.seasonId),
            eq(seasonPoolMember.playerId, alex.id),
          ),
        )
        .all(),
    ).toHaveLength(1);

    // Link-bound privileges and offers are cleared.
    expect(
      harness.db.select().from(subEnrollment).where(eq(subEnrollment.playerId, alex.id)).all(),
    ).toHaveLength(0);
    expect(
      harness.db
        .select()
        .from(application)
        .where(and(eq(application.seasonId, first.seasonId), eq(application.userId, account.id)))
        .all()[0]?.status,
    ).toBe("withdrawn");
    expect(
      harness.db
        .select()
        .from(recruitmentInvite)
        .where(eq(recruitmentInvite.id, "invite-1"))
        .all()[0]?.status,
    ).toBe("revoked");
    expect(
      harness.db.select().from(subInvite).where(eq(subInvite.id, "sub-offer-1")).all()[0]?.status,
    ).toBe("cancelled");

    // After unlinking, a new claim can be issued; relinking does not restore old privileges.
    const relinked = await generateClaim(
      harness.db,
      harness.clock,
      first.organizer.id,
      first.league.id,
      alex.id,
    );
    await consumeClaim(harness.db, harness.clock, account.id, tokenFromPath(relinked.claimPath));
    expect(
      harness.db.select().from(subEnrollment).where(eq(subEnrollment.playerId, alex.id)).all(),
    ).toHaveLength(0);
    expect(
      harness.db
        .select()
        .from(application)
        .where(and(eq(application.seasonId, first.seasonId), eq(application.userId, account.id)))
        .all()[0]?.status,
    ).toBe("withdrawn");

    // Blair remains unclaimed and can receive a claim link.
    const blairClaim = await generateClaim(
      harness.db,
      harness.clock,
      first.organizer.id,
      first.league.id,
      blair.id,
    );
    expect(blairClaim.playerId).toBe(blair.id);
  });

  it("rejects expired, revoked, superseded and conflicting claims, and scopes organizer access", async () => {
    harness = createTestHarness({ now: "2026-04-10T14:00:00.000Z" });
    const first = await createLeague(harness, "Thursday Doubles");
    const alex = await harness.createPlayer(first.league.id, {
      name: "Alex Rivera",
      email: "alex.rivera@example.org",
      preferredChannel: "email",
    });
    const blair = await harness.createPlayer(first.league.id, {
      name: "Blair Chen",
      email: "blair.chen@example.org",
      preferredChannel: "email",
    });

    const visitorOne = harness.createVisitor();
    const { account: accountOne } = await visitorOne.signUpPlayer({
      name: "Account One",
      email: "one@example.org",
      password: "match-point-21",
      adultConfirmed: true,
    });
    const visitorTwo = harness.createVisitor();
    const { account: accountTwo } = await visitorTwo.signUpPlayer({
      name: "Account Two",
      email: "two@example.org",
      password: "match-point-21",
      adultConfirmed: true,
    });

    // Expired claim.
    const expired = await generateClaim(
      harness.db,
      harness.clock,
      first.organizer.id,
      first.league.id,
      alex.id,
    );
    const expiredToken = tokenFromPath(expired.claimPath);
    harness.clock.advanceBy(CLAIM_LINK_TTL_MS + 1);
    await expect(
      consumeClaim(harness.db, harness.clock, accountOne.id, expiredToken),
    ).rejects.toSatisfy((error: unknown) => toAppError(error).code === "VALIDATION");

    // Revoked claim.
    const revoked = await generateClaim(
      harness.db,
      harness.clock,
      first.organizer.id,
      first.league.id,
      alex.id,
    );
    const revokedToken = tokenFromPath(revoked.claimPath);
    expect(
      await revokeClaim(harness.db, first.organizer.id, first.league.id, alex.id),
    ).toMatchObject({ playerId: alex.id, revoked: true });
    await expect(
      consumeClaim(harness.db, harness.clock, accountOne.id, revokedToken),
    ).rejects.toSatisfy((error: unknown) => toAppError(error).code === "NOT_FOUND");
    expect(
      await revokeClaim(harness.db, first.organizer.id, first.league.id, alex.id),
    ).toMatchObject({ revoked: false });

    // Duplicate generation supersedes the earlier link.
    const firstLink = await generateClaim(
      harness.db,
      harness.clock,
      first.organizer.id,
      first.league.id,
      alex.id,
    );
    const secondLink = await generateClaim(
      harness.db,
      harness.clock,
      first.organizer.id,
      first.league.id,
      alex.id,
    );
    await expect(
      consumeClaim(harness.db, harness.clock, accountOne.id, tokenFromPath(firstLink.claimPath)),
    ).rejects.toSatisfy((error: unknown) => toAppError(error).code === "NOT_FOUND");
    await consumeClaim(
      harness.db,
      harness.clock,
      accountOne.id,
      tokenFromPath(secondLink.claimPath),
    );

    // Account already linked in this League cannot claim another Player.
    const blairLink = await generateClaim(
      harness.db,
      harness.clock,
      first.organizer.id,
      first.league.id,
      blair.id,
    );
    const blairToken = tokenFromPath(blairLink.claimPath);
    await expect(
      consumeClaim(harness.db, harness.clock, accountOne.id, blairToken),
    ).rejects.toSatisfy((error: unknown) => toAppError(error).code === "CONFLICT");

    // Conflict does not burn the link; a different unlinked account can still use it.
    await consumeClaim(harness.db, harness.clock, accountTwo.id, blairToken);

    // Claims are League-scoped and never matched by names or emails.
    const outsider = await harness.createVisitor().signUp({
      name: "Outsider Organizer",
      email: "outsider@example.org",
      password: "topspin-lob-99",
    });
    await expect(
      listClaimPlayers(harness.db, outsider.organizer.id, first.league.id),
    ).rejects.toSatisfy((error: unknown) => toAppError(error).code === "FORBIDDEN");
    await expect(
      generateClaim(harness.db, harness.clock, outsider.organizer.id, first.league.id, alex.id),
    ).rejects.toSatisfy((error: unknown) => toAppError(error).code === "FORBIDDEN");
    await expect(
      generateClaim(
        harness.db,
        harness.clock,
        first.organizer.id,
        first.league.id,
        "missing-player",
      ),
    ).rejects.toSatisfy((error: unknown) => toAppError(error).code === "NOT_FOUND");
    await expect(
      consumeClaim(harness.db, harness.clock, accountTwo.id, "not-a-real-token"),
    ).rejects.toSatisfy((error: unknown) => toAppError(error).code === "NOT_FOUND");
  });
});
