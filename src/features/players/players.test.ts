import { afterEach, describe, expect, it } from "vite-plus/test";
import { toAppError } from "#/server/errors.ts";
import type { TestHarness } from "#/server/test-harness.ts";
import { createTestHarness } from "#/server/test-harness.ts";

async function setupOrganizerWithLeague(
  harness: TestHarness,
  options?: { email?: string; name?: string; leagueName?: string },
) {
  await harness.signUp({
    name: options?.name ?? "Claire Vance",
    email: options?.email ?? "claire@clubtennis.org",
    password: "topspin-lob-99",
  });
  return harness.createLeague({
    name: options?.leagueName ?? "Tuesday Doubles Pool",
    discipline: "doubles",
    format: "pool",
    timezone: "America/New_York",
    defaultVenue: "Riverside Courts",
    defaultCourtSlots: [
      { court: "Court 1", startTime: "18:00" },
      { court: "Court 2", startTime: "18:00" },
    ],
    defaultAskDaysBefore: 5,
    defaultReminderDaysBefore: 2,
  });
}

describe("players, sub list, bulk import & personal magic links application seam", () => {
  let harness: TestHarness | undefined;

  afterEach(() => {
    harness?.close();
    harness = undefined;
  });

  it("enforces League scoping and allows Organizers to add, edit, deduplicate, and deactivate/reactivate Players", async () => {
    harness = createTestHarness({ now: "2026-04-10T14:00:00.000Z" });

    // Unauthenticated visitor cannot list or create Players.
    await expect(harness.listPlayers("missing-league")).rejects.toSatisfy(
      (err: unknown) => toAppError(err).code === "UNAUTHORIZED",
    );

    const leagueA = await setupOrganizerWithLeague(harness, {
      email: "claire@clubtennis.org",
      leagueName: "League A",
    });

    // Another Organizer cannot read or mutate League A's Players.
    const outsider = harness.createVisitor();
    await outsider.signUp({
      name: "Sam Outsider",
      email: "sam@otherclub.org",
      password: "slice-backhand-22",
    });
    const leagueB = await outsider.createLeague({
      name: "League B",
      discipline: "singles",
      format: "pool",
      timezone: "America/Chicago",
      defaultVenue: "Oak Park",
      defaultCourtSlots: [{ court: "Court 1", startTime: "19:00" }],
      defaultAskDaysBefore: 5,
      defaultReminderDaysBefore: 2,
    });

    await expect(outsider.listPlayers(leagueA.id)).rejects.toSatisfy(
      (err: unknown) => toAppError(err).code === "FORBIDDEN",
    );
    await expect(
      outsider.createPlayer(leagueA.id, {
        name: "Intruder",
        email: "intruder@example.com",
        preferredChannel: "email",
      }),
    ).rejects.toSatisfy((err: unknown) => toAppError(err).code === "FORBIDDEN");

    // Preferred channel validation enforces matching contact field.
    await expect(
      harness.createPlayer(leagueA.id, {
        name: "No Phone",
        email: "nophone@example.com",
        preferredChannel: "sms",
      }),
    ).rejects.toSatisfy(
      (err: unknown) => toAppError(err).code === "VALIDATION" && toAppError(err).field === "phone",
    );

    await expect(
      harness.createPlayer(leagueA.id, {
        name: "Missing Email",
        phone: "555-201-0001",
        preferredChannel: "both",
      }),
    ).rejects.toSatisfy(
      (err: unknown) => toAppError(err).code === "VALIDATION" && toAppError(err).field === "email",
    );

    // Add Player manually with email, phone, preferred channel, and static skill label.
    const alice = await harness.createPlayer(leagueA.id, {
      name: "Alice Mercer",
      email: "Alice@Example.com",
      phone: "(555) 201-0001",
      preferredChannel: "both",
      skillLabel: "4.0",
    });

    expect(alice).toMatchObject({
      leagueId: leagueA.id,
      name: "Alice Mercer",
      email: "Alice@Example.com",
      phone: "(555) 201-0001",
      preferredChannel: "both",
      skillLabel: "4.0",
      isSubList: false,
      active: true,
    });
    expect(alice.magicToken).toBeTruthy();
    expect(alice.magicToken?.length).toBeGreaterThanOrEqual(32);

    // Duplicate email (case-insensitive) or normalized phone within the same League is rejected.
    await expect(
      harness.createPlayer(leagueA.id, {
        name: "Alice Duplicate Email",
        email: "alice@example.com",
        preferredChannel: "email",
      }),
    ).rejects.toSatisfy((err: unknown) => toAppError(err).code === "CONFLICT");

    await expect(
      harness.createPlayer(leagueA.id, {
        name: "Alice Duplicate Phone",
        phone: "+1 555-201-0001",
        preferredChannel: "sms",
      }),
    ).rejects.toSatisfy((err: unknown) => toAppError(err).code === "CONFLICT");

    // Same email/phone in League B is allowed (League-scoped isolation).
    const aliceInB = await outsider.createPlayer(leagueB.id, {
      name: "Alice Mercer",
      email: "alice@example.com",
      phone: "555-201-0001",
      preferredChannel: "both",
      skillLabel: "3.5",
    });
    expect(aliceInB.id).not.toBe(alice.id);
    expect(aliceInB.magicToken).not.toBe(alice.magicToken);

    // Edit Player details.
    harness.clock.advanceBy(60_000);
    const updatedAlice = await harness.updatePlayer(leagueA.id, alice.id, {
      name: "Alice Mercer-Lee",
      email: "alice.lee@example.com",
      phone: "555-201-9999",
      preferredChannel: "sms",
      skillLabel: "4.5",
      isSubList: false,
    });
    expect(updatedAlice).toMatchObject({
      id: alice.id,
      name: "Alice Mercer-Lee",
      email: "alice.lee@example.com",
      phone: "555-201-9999",
      preferredChannel: "sms",
      skillLabel: "4.5",
      active: true,
    });

    // Deactivate and reactivate Player.
    const deactivated = await harness.setPlayerActive(leagueA.id, alice.id, false);
    expect(deactivated.active).toBe(false);

    const listedAfterDeactivate = await harness.listPlayers(leagueA.id);
    expect(listedAfterDeactivate.counts).toEqual({
      activeRoster: 0,
      inactiveRoster: 1,
      activeSubList: 0,
      inactiveSubList: 0,
    });

    const reactivated = await harness.setPlayerActive(leagueA.id, alice.id, true);
    expect(reactivated.active).toBe(true);

    // Co-organizer shares equal access to League A's Players.
    const invite = await harness.createCoOrganizerInvite(leagueA.id);
    const coOrg = harness.createVisitor();
    await coOrg.signUp({
      name: "Devon Brooks",
      email: "devon@clubtennis.org",
      password: "passing-shot-33",
    });
    await coOrg.acceptCoOrganizerInvite(invite.token);

    const coOrgList = await coOrg.listPlayers(leagueA.id);
    expect(coOrgList.rosterPlayers.map((p) => p.id)).toEqual([alice.id]);
  });

  it("manages the Sub List separately from regular roster Players and moves Players between them", async () => {
    harness = createTestHarness({ now: "2026-04-11T10:00:00.000Z" });
    const league = await setupOrganizerWithLeague(harness, {
      leagueName: "Wednesday Pool",
    });

    const regular = await harness.createPlayer(league.id, {
      name: "Bob Carter",
      email: "bob@example.com",
      preferredChannel: "email",
      skillLabel: "3.5",
      isSubList: false,
    });

    const sub = await harness.createPlayer(league.id, {
      name: "Dana Park",
      phone: "555-300-4400",
      preferredChannel: "sms",
      skillLabel: "4.0",
      isSubList: true,
    });

    const initial = await harness.listPlayers(league.id);
    expect(initial.rosterPlayers.map((p) => p.id)).toEqual([regular.id]);
    expect(initial.subListPlayers.map((p) => p.id)).toEqual([sub.id]);
    expect(initial.counts).toEqual({
      activeRoster: 1,
      inactiveRoster: 0,
      activeSubList: 1,
      inactiveSubList: 0,
    });

    // Move regular Player onto Sub List, preserving magic token and contact info.
    const movedToSub = await harness.setPlayerSubList(league.id, regular.id, true);
    expect(movedToSub.isSubList).toBe(true);
    expect(movedToSub.magicToken).toBe(regular.magicToken);
    expect(movedToSub.email).toBe("bob@example.com");

    // Move Sub List Player onto regular roster.
    const movedToRoster = await harness.setPlayerSubList(league.id, sub.id, false);
    expect(movedToRoster.isSubList).toBe(false);
    expect(movedToRoster.magicToken).toBe(sub.magicToken);

    const afterMove = await harness.listPlayers(league.id);
    expect(afterMove.rosterPlayers.map((p) => p.id)).toEqual([sub.id]);
    expect(afterMove.subListPlayers.map((p) => p.id)).toEqual([regular.id]);

    // Cross-league player mutation returns NOT_FOUND.
    const otherLeague = await harness.createLeague({
      name: "Other League",
      discipline: "singles",
      format: "pool",
      timezone: "America/New_York",
      defaultVenue: "City Park",
      defaultCourtSlots: [{ court: "Court 1", startTime: "18:00" }],
      defaultAskDaysBefore: 5,
      defaultReminderDaysBefore: 2,
    });
    await expect(harness.setPlayerSubList(otherLeague.id, regular.id, false)).rejects.toSatisfy(
      (err: unknown) => toAppError(err).code === "NOT_FOUND",
    );
  });

  it("records each Player's gender, defaulting to Not set and keeping the stored value on update", async () => {
    harness = createTestHarness({ now: "2026-04-11T12:00:00.000Z" });
    const league = await setupOrganizerWithLeague(harness, { leagueName: "Thursday Mixed" });

    const defaulted = await harness.createPlayer(league.id, {
      name: "Nadia Novak",
      email: "nadia@example.com",
      preferredChannel: "email",
    });
    expect(defaulted.gender).toBe("not_set");

    const woman = await harness.createPlayer(league.id, {
      name: "Wendy Walsh",
      email: "wendy@example.com",
      preferredChannel: "email",
      gender: "woman",
    });
    expect(woman.gender).toBe("woman");

    // An edit that leaves gender out keeps what the Organizer already recorded.
    const renamed = await harness.updatePlayer(league.id, woman.id, {
      name: "Wendy Walsh",
      email: "wendy@example.com",
      preferredChannel: "email",
      skillLabel: "4.0",
    });
    expect(renamed.gender).toBe("woman");

    const changed = await harness.updatePlayer(league.id, woman.id, {
      name: "Wendy Walsh",
      email: "wendy@example.com",
      preferredChannel: "email",
      gender: "man",
    });
    expect(changed.gender).toBe("man");

    const listed = await harness.listPlayers(league.id);
    expect(listed.rosterPlayers.map((p) => [p.name, p.gender])).toEqual([
      ["Nadia Novak", "not_set"],
      ["Wendy Walsh", "man"],
    ]);
  });

  it("parses, validates, previews, and deduplicates bulk CSV and pasted text imports without leaking across Leagues", async () => {
    harness = createTestHarness({ now: "2026-04-12T09:00:00.000Z" });
    const league = await setupOrganizerWithLeague(harness, {
      leagueName: "Friday Night Mixed",
    });

    // Existing Player in this League (will collide by normalized phone & case-insensitive email).
    await harness.createPlayer(league.id, {
      name: "Existing Player",
      email: "existing@club.org",
      phone: "555-111-2222",
      preferredChannel: "both",
      skillLabel: "4.0",
    });

    // Same contact in a second League should NOT cause a duplicate collision here.
    const otherLeague = await harness.createLeague({
      name: "Sunday Singles",
      discipline: "singles",
      format: "pool",
      timezone: "America/New_York",
      defaultVenue: "City Park",
      defaultCourtSlots: [{ court: "Court 1", startTime: "10:00" }],
      defaultAskDaysBefore: 5,
      defaultReminderDaysBefore: 2,
    });
    await harness.createPlayer(otherLeague.id, {
      name: "Cross League Player",
      email: "fresh@club.org",
      phone: "555-999-8888",
      preferredChannel: "both",
    });

    const csvInput = [
      "Name, Email, Phone, Skill",
      '"Mercer, Nora", fresh@club.org, 555-999-8888, 3.5',
      "Email Only, emailonly@club.org, , 4.0",
      "Phone Only, , (555) 333-4444, ",
      "Dup Existing Email, EXISTING@club.org, , 3.5",
      "Dup Existing Phone, other@club.org, +1 555-111-2222, 3.5",
      "Dup In Batch, emailonly@club.org, 555-777-6666, 3.0",
      "Bad Email, not-an-email, , 3.5",
      "No Contact, , , 3.0",
      ", missingname@club.org, 555-000-1111, 3.5",
    ].join("\n");

    const preview = await harness.previewBulkImportPlayers(league.id, {
      rawText: csvInput,
      isSubList: false,
    });

    expect(preview.summary).toEqual({
      total: 9,
      readyCount: 3,
      duplicateCount: 3,
      invalidCount: 3,
    });
    expect(preview.rows.map((r) => ({ lineNumber: r.lineNumber, status: r.status }))).toEqual([
      { lineNumber: 2, status: "ready" },
      { lineNumber: 3, status: "ready" },
      { lineNumber: 4, status: "ready" },
      { lineNumber: 5, status: "duplicate_existing" },
      { lineNumber: 6, status: "duplicate_existing" },
      { lineNumber: 7, status: "duplicate_in_import" },
      { lineNumber: 8, status: "invalid" },
      { lineNumber: 9, status: "invalid" },
      { lineNumber: 10, status: "invalid" },
    ]);
    expect(preview.rows[0]).toMatchObject({
      name: "Mercer, Nora",
      email: "fresh@club.org",
      phone: "555-999-8888",
      skillLabel: "3.5",
      preferredChannel: "both",
    });
    expect(preview.rows[1]?.preferredChannel).toBe("email");
    expect(preview.rows[2]?.preferredChannel).toBe("sms");

    // Preview does not mutate the database.
    expect((await harness.listPlayers(league.id)).rosterPlayers).toHaveLength(1);

    // Commit imports only the 3 ready rows and generates unique magic tokens.
    const committed = await harness.commitBulkImportPlayers(league.id, {
      rawText: csvInput,
      isSubList: false,
    });
    expect(committed.importedPlayers).toHaveLength(3);
    expect(committed.skippedDuplicates).toHaveLength(3);
    expect(committed.invalidRows).toHaveLength(3);

    const tokens = new Set(committed.importedPlayers.map((p) => p.magicToken));
    expect(tokens.size).toBe(3);

    // Also supports tab-delimited paste directly into the Sub List without a header row.
    const tsvSubPaste = [
      "Sub One\tsub1@club.org\t555-401-0001\t4.0",
      "Sub Two\t\t555-401-0002\t3.5",
    ].join("\n");

    const subCommit = await harness.commitBulkImportPlayers(league.id, {
      rawText: tsvSubPaste,
      isSubList: true,
    });
    expect(subCommit.importedPlayers).toHaveLength(2);
    expect(subCommit.importedPlayers.every((p) => p.isSubList)).toBe(true);

    const afterAll = await harness.listPlayers(league.id);
    expect(afterAll.counts).toEqual({
      activeRoster: 4,
      inactiveRoster: 0,
      activeSubList: 2,
      inactiveSubList: 0,
    });
  });

  it("imports Player gender from an aliased header or the fifth positional column and rejects unknown values", async () => {
    harness = createTestHarness({ now: "2026-04-12T10:00:00.000Z" });
    const league = await setupOrganizerWithLeague(harness, { leagueName: "Mixed Import" });

    const withHeader = [
      "Name, E-mail, Phone, Skill, Sex",
      "Alias Man, aliasman@example.com, , 3.5, M",
      "Alias Woman, aliaswoman@example.com, , 4.0, Female",
      "Alias Blank, aliasblank@example.com, , 4.5, ",
      "Alias Bad, aliasbad@example.com, , 3.0, xyz",
    ].join("\n");

    const preview = await harness.previewBulkImportPlayers(league.id, {
      rawText: withHeader,
      isSubList: false,
    });

    expect(preview.rows.map((row) => row.status)).toEqual(["ready", "ready", "ready", "invalid"]);
    expect(preview.rows.map((row) => row.gender)).toEqual(["man", "woman", "not_set", "not_set"]);
    expect(preview.rows[3]?.message).toContain("Gender");
    expect(preview.rows[3]?.message).toContain("xyz");
    expect(preview.summary).toEqual({
      total: 4,
      readyCount: 3,
      duplicateCount: 0,
      invalidCount: 1,
    });

    // Without a header the fifth column is Gender, matching the documented order.
    const positional = [
      "Pos Man\tposman@example.com\t\t3.5\tm",
      "Pos Woman\tposwoman@example.com\t\t4.0\tw",
    ].join("\n");

    const committed = await harness.commitBulkImportPlayers(league.id, {
      rawText: positional,
      isSubList: false,
    });
    expect(committed.importedPlayers.map((player) => player.gender)).toEqual(["man", "woman"]);

    const listed = await harness.listPlayers(league.id);
    expect(listed.rosterPlayers.map((player) => [player.name, player.gender])).toEqual([
      ["Pos Man", "man"],
      ["Pos Woman", "woman"],
    ]);
  });

  it("resolves personal magic links without Organizer auth, rotates/revokes tokens immediately, and never exposes other Players' contact info", async () => {
    harness = createTestHarness({ now: "2026-04-13T15:00:00.000Z" });
    const league = await setupOrganizerWithLeague(harness, {
      leagueName: "Saturday Ladder",
    });

    const alice = await harness.createPlayer(league.id, {
      name: "Alice Novak",
      email: "alice.secret@example.com",
      phone: "555-801-1111",
      preferredChannel: "both",
      skillLabel: "4.0",
      isSubList: false,
      gender: "woman",
    });

    const bob = await harness.createPlayer(league.id, {
      name: "Bob Reyes",
      email: "bob.private@example.com",
      phone: "555-801-2222",
      preferredChannel: "both",
      skillLabel: "3.5",
      isSubList: false,
      gender: "man",
    });

    const carolSub = await harness.createPlayer(league.id, {
      name: "Carol Sub",
      email: "carol.sub@example.com",
      phone: "555-801-3333",
      preferredChannel: "sms",
      skillLabel: "4.5",
      isSubList: true,
      gender: "woman",
    });

    const inactivePlayer = await harness.createPlayer(league.id, {
      name: "Inactive Dan",
      email: "dan.inactive@example.com",
      phone: "555-801-4444",
      preferredChannel: "email",
    });
    await harness.setPlayerActive(league.id, inactivePlayer.id, false);

    // The Organizer view carries gender; the Player-facing portal and roster do not.
    const organizerList = await harness.listPlayers(league.id);
    expect(organizerList.rosterPlayers.map((p) => [p.name, p.gender])).toEqual([
      ["Alice Novak", "woman"],
      ["Bob Reyes", "man"],
      ["Inactive Dan", "not_set"],
    ]);

    // Unauthenticated visitor opens Alice's personal magic link.
    const anon = harness.createVisitor();
    expect(alice.magicToken).toBeTruthy();
    const portal = await anon.getPlayerPortalByToken(alice.magicToken!);

    expect(portal.status).toBe("valid");
    if (portal.status !== "valid") {
      throw new Error("Expected valid portal");
    }

    expect(portal.league).toMatchObject({
      id: league.id,
      name: "Saturday Ladder",
      discipline: "doubles",
      format: "pool",
      timezone: "America/New_York",
      defaultVenue: "Riverside Courts",
    });
    expect(portal.player).toEqual({
      id: alice.id,
      name: "Alice Novak",
      skillLabel: "4.0",
      isSubList: false,
      preferredChannel: "both",
    });

    // Only active roster & Sub List Players appear, with names and optional skill labels only.
    expect(portal.rosterPlayers).toEqual([
      { id: alice.id, name: "Alice Novak", skillLabel: "4.0", isSubList: false },
      { id: bob.id, name: "Bob Reyes", skillLabel: "3.5", isSubList: false },
    ]);
    expect(portal.subListPlayers).toEqual([
      { id: carolSub.id, name: "Carol Sub", skillLabel: "4.5", isSubList: true },
    ]);

    // Strict contact-info privacy: no email, phone, or magic tokens appear anywhere in serialized output.
    const serialized = JSON.stringify(portal);
    expect(serialized).not.toContain("bob.private@example.com");
    expect(serialized).not.toContain("555-801-2222");
    expect(serialized).not.toContain("carol.sub@example.com");
    expect(serialized).not.toContain("555-801-3333");
    expect(serialized).not.toContain("dan.inactive@example.com");
    expect(serialized).not.toContain("alice.secret@example.com");
    expect(serialized).not.toContain("555-801-1111");
    expect(serialized).not.toContain(bob.magicToken!);
    expect(serialized).not.toContain(carolSub.magicToken!);
    // Player gender stays between the Organizer and the Player: no gender field anywhere.
    expect(serialized).not.toContain('"gender":');
    expect(Object.keys(portal.player)).not.toContain("gender");
    expect(Object.keys(portal.rosterPlayers[0] ?? {})).not.toContain("gender");

    // Deactivated Player's link returns inactive without leaking League data.
    const inactivePortal = await anon.getPlayerPortalByToken(inactivePlayer.magicToken!);
    expect(inactivePortal).toEqual({ status: "inactive" });

    // Regenerate Alice's link: old token is immediately invalidated, new token works.
    const oldToken = alice.magicToken!;
    harness.clock.advanceBy(30_000);
    const rotated = await harness.regeneratePlayerMagicLink(league.id, alice.id);
    expect(rotated.magicToken).toBeTruthy();
    expect(rotated.magicToken).not.toBe(oldToken);

    expect(await anon.getPlayerPortalByToken(oldToken)).toEqual({ status: "invalid" });
    const rotatedPortal = await anon.getPlayerPortalByToken(rotated.magicToken!);
    expect(rotatedPortal.status).toBe("valid");

    // Revoke Alice's link: token is cleared and immediately invalid until regenerated.
    const revoked = await harness.revokePlayerMagicLink(league.id, alice.id);
    expect(revoked.magicToken).toBeNull();
    expect(revoked.magicPath).toBeNull();
    expect(revoked.magicUrl).toBeNull();
    expect(revoked.magicTokenRevokedAt).toEqual(new Date("2026-04-13T15:00:30.000Z"));
    expect(await anon.getPlayerPortalByToken(rotated.magicToken!)).toEqual({ status: "invalid" });

    // Bogus token returns invalid state cleanly.
    expect(await anon.getPlayerPortalByToken("totally-unknown-token")).toEqual({
      status: "invalid",
    });

    // Re-issue a fresh link after revocation.
    const reissued = await harness.regeneratePlayerMagicLink(league.id, alice.id);
    expect(reissued.magicToken).toBeTruthy();
    expect(reissued.magicTokenRevokedAt).toBeNull();
    expect((await anon.getPlayerPortalByToken(reissued.magicToken!)).status).toBe("valid");
  });

  it("rejects bulk imports exceeding 500 parsed rows", async () => {
    harness = createTestHarness();
    const league = await setupOrganizerWithLeague(harness, { leagueName: "Import Cap League" });
    const lines = Array.from(
      { length: 501 },
      (_, idx) => `Player ${idx + 1},player${idx + 1}@example.com,,3.5`,
    ).join("\n");

    await expect(
      harness.previewBulkImportPlayers(league.id, { rawText: lines, isSubList: false }),
    ).rejects.toSatisfy((err: unknown) => toAppError(err).code === "VALIDATION");
  });
});
