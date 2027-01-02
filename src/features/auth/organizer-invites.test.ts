import { eq } from "drizzle-orm";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, describe, expect, it } from "vite-plus/test";
import {
  parseCreateOrganizerInviteArgs,
  runCreateOrganizerInviteCli,
} from "../../../scripts/create-organizer-invite.ts";
import { createDb, dbPath, openSqlite } from "#/server/db.ts";
import { toAppError } from "#/server/errors.ts";
import { organizerInvite, user } from "#/server/schema.ts";
import type { TestHarness } from "#/server/test-harness.ts";
import { createTestHarness } from "#/server/test-harness.ts";
import { hashToken } from "#/server/tokens.ts";

describe("platform organizer invites", () => {
  let harness: TestHarness | undefined;

  afterEach(() => {
    harness?.close();
    harness = undefined;
  });

  it("mints single-use hashed invites, hides internal notes from previews, and onboards a new Organizer-only account", async () => {
    harness = createTestHarness({ now: "2026-05-01T12:00:00.000Z" });

    const minted = await harness.createOrganizerInvite({
      note: "Club director phone onboarding",
      expiresInDays: 10,
    });

    expect(minted.invitePath).toBe(`/invites/organizer-access/${minted.token}`);
    expect(minted.inviteUrl).toBe(`http://localhost:3000/invites/organizer-access/${minted.token}`);
    expect(minted.invite.email).toBeNull();
    expect(minted.invite.note).toBe("Club director phone onboarding");
    expect(minted.invite.expiresAt).toEqual(new Date("2026-05-11T12:00:00.000Z"));

    // Only the SHA-256 hash is persisted in SQLite.
    const [stored] = await harness.db
      .select()
      .from(organizerInvite)
      .where(eq(organizerInvite.id, minted.invite.id));
    expect(stored?.tokenHash).toBe(hashToken(minted.token));
    expect(stored?.tokenHash).not.toBe(minted.token);

    const anon = harness.createVisitor();
    const preview = await anon.previewOrganizerInvite(minted.token);
    expect(preview).toEqual({
      status: "valid",
      email: null,
      expiresAt: new Date("2026-05-11T12:00:00.000Z"),
    });
    expect("note" in preview).toBe(false);

    // New user signs up via the invite -> Organizer-only (isPlayer stays false per ADR 0005).
    const invited = harness.createVisitor();
    const created = await invited.signUpWithOrganizerInvite({
      name: "Morgan Director",
      email: "Morgan@ClubTennis.org",
      password: "serve-and-volley-99",
      token: minted.token,
    });

    expect(created.account).toMatchObject({
      name: "Morgan Director",
      email: "morgan@clubtennis.org",
      isOrganizer: true,
      isPlayer: false,
    });
    expect(await invited.requireOrganizer()).toEqual(created.organizer);
    await expect(invited.requirePlayer()).rejects.toSatisfy(
      (err: unknown) => toAppError(err).code === "FORBIDDEN",
    );

    // Invite is now consumed and cannot be replayed.
    expect(await anon.previewOrganizerInvite(minted.token)).toEqual({ status: "used" });
    const secondVisitor = harness.createVisitor();
    await expect(
      secondVisitor.signUpWithOrganizerInvite({
        name: "Replay User",
        email: "replay@clubtennis.org",
        password: "another-password-123",
        token: minted.token,
      }),
    ).rejects.toSatisfy((err: unknown) => toAppError(err).code === "CONFLICT");

    // Failed replay did not create a user account.
    const [replayUser] = await harness.db
      .select({ id: user.id })
      .from(user)
      .where(eq(user.email, "replay@clubtennis.org"));
    expect(replayUser).toBeUndefined();

    // Organizer can still opt into a Player profile later with 18+ confirmation.
    const dual = await invited.activatePlayerProfile({ adultConfirmed: true });
    expect(dual.account).toMatchObject({ isOrganizer: true, isPlayer: true });
  });

  it("upgrades a signed-in player atomically while preserving isPlayer and rejects replay", async () => {
    harness = createTestHarness({ now: "2026-05-01T12:00:00.000Z" });

    const player = harness.createVisitor();
    const signedUp = await player.signUpPlayer({
      name: "Casey Player",
      email: "casey@clubtennis.org",
      password: "player-password-123",
      adultConfirmed: true,
    });
    expect(signedUp.account).toMatchObject({ isPlayer: true, isOrganizer: false });

    const minted = await harness.createOrganizerInvite();
    const accepted = await player.acceptOrganizerInvite(minted.token);
    expect(accepted).toMatchObject({
      alreadyOrganizer: false,
      account: {
        id: signedUp.account.id,
        isPlayer: true,
        isOrganizer: true,
      },
    });
    expect(await player.requireOrganizer()).toEqual({
      id: signedUp.account.id,
      name: "Casey Player",
      email: "casey@clubtennis.org",
    });
    expect(await player.requirePlayer()).toEqual({
      id: signedUp.account.id,
      name: "Casey Player",
      email: "casey@clubtennis.org",
    });

    // A second player cannot replay the consumed invite.
    const secondPlayer = harness.createVisitor();
    await secondPlayer.signUpPlayer({
      name: "Taylor Player",
      email: "taylor@clubtennis.org",
      password: "player-password-456",
      adultConfirmed: true,
    });
    await expect(secondPlayer.acceptOrganizerInvite(minted.token)).rejects.toSatisfy(
      (err: unknown) => toAppError(err).code === "CONFLICT",
    );
    expect(await secondPlayer.getSessionAccount()).toMatchObject({
      isPlayer: true,
      isOrganizer: false,
    });

    // An existing organizer opening a fresh invite does not consume it.
    const spare = await harness.createOrganizerInvite();
    const noop = await player.acceptOrganizerInvite(spare.token);
    expect(noop.alreadyOrganizer).toBe(true);
    expect((await player.previewOrganizerInvite(spare.token)).status).toBe("valid");
  });

  it("enforces optional email restriction case-insensitively without consuming on mismatch", async () => {
    harness = createTestHarness({ now: "2026-05-01T12:00:00.000Z" });

    const restricted = await harness.createOrganizerInvite({
      email: "Intended@ClubTennis.org",
    });
    expect(restricted.invite.email).toBe("intended@clubtennis.org");

    // Wrong email on sign-up is rejected and leaves the invite valid.
    const wrongNew = harness.createVisitor();
    await expect(
      wrongNew.signUpWithOrganizerInvite({
        name: "Wrong Person",
        email: "other@clubtennis.org",
        password: "password-12345",
        token: restricted.token,
      }),
    ).rejects.toSatisfy(
      (err: unknown) => toAppError(err).code === "FORBIDDEN" && toAppError(err).field === "email",
    );
    expect((await wrongNew.previewOrganizerInvite(restricted.token)).status).toBe("valid");

    // Wrong signed-in player is rejected and leaves the invite valid.
    const wrongPlayer = harness.createVisitor();
    await wrongPlayer.signUpPlayer({
      name: "Other Player",
      email: "other-player@clubtennis.org",
      password: "password-12345",
      adultConfirmed: true,
    });
    await expect(wrongPlayer.acceptOrganizerInvite(restricted.token)).rejects.toSatisfy(
      (err: unknown) => toAppError(err).code === "FORBIDDEN",
    );
    expect((await wrongPlayer.previewOrganizerInvite(restricted.token)).status).toBe("valid");

    // Intended signed-in player (different casing) succeeds.
    const intendedPlayer = harness.createVisitor();
    await intendedPlayer.signUpPlayer({
      name: "Intended Player",
      email: "INTENDED@clubtennis.org",
      password: "password-12345",
      adultConfirmed: true,
    });
    const accepted = await intendedPlayer.acceptOrganizerInvite(restricted.token);
    expect(accepted.account).toMatchObject({
      email: "intended@clubtennis.org",
      isOrganizer: true,
      isPlayer: true,
    });
    expect((await wrongNew.previewOrganizerInvite(restricted.token)).status).toBe("used");
  });

  it("rejects expired and invalid invites on both signed-in and sign-up redemption paths", async () => {
    harness = createTestHarness({ now: "2026-05-01T12:00:00.000Z" });

    const expiring = await harness.createOrganizerInvite({ expiresInDays: 2 });
    harness.clock.advanceBy(2 * 24 * 60 * 60 * 1000);

    const visitor = harness.createVisitor();
    expect(await visitor.previewOrganizerInvite(expiring.token)).toEqual({ status: "expired" });
    expect(await visitor.previewOrganizerInvite("nonexistent-token")).toEqual({
      status: "invalid",
    });

    await expect(
      visitor.signUpWithOrganizerInvite({
        name: "Late User",
        email: "late@clubtennis.org",
        password: "password-12345",
        token: expiring.token,
      }),
    ).rejects.toSatisfy((err: unknown) => toAppError(err).code === "CONFLICT");

    await visitor.signUpPlayer({
      name: "Late Player",
      email: "late-player@clubtennis.org",
      password: "password-12345",
      adultConfirmed: true,
    });
    await expect(visitor.acceptOrganizerInvite(expiring.token)).rejects.toSatisfy(
      (err: unknown) => toAppError(err).code === "CONFLICT",
    );
    await expect(visitor.acceptOrganizerInvite("nonexistent-token")).rejects.toSatisfy(
      (err: unknown) => toAppError(err).code === "NOT_FOUND",
    );
  });

  it("rejects duplicate-email sign-up without consuming the invite", async () => {
    harness = createTestHarness({ now: "2026-05-01T12:00:00.000Z" });

    const existing = harness.createVisitor();
    await existing.signUpPlayer({
      name: "Existing Account",
      email: "existing@clubtennis.org",
      password: "password-12345",
      adultConfirmed: true,
    });

    const minted = await harness.createOrganizerInvite({ email: "existing@clubtennis.org" });
    const anon = harness.createVisitor();
    await expect(
      anon.signUpWithOrganizerInvite({
        name: "Duplicate Attempt",
        email: "existing@clubtennis.org",
        password: "new-password-999",
        token: minted.token,
      }),
    ).rejects.toSatisfy(
      (err: unknown) => toAppError(err).code === "CONFLICT" && toAppError(err).field === "email",
    );

    // Invite remains unconsumed so the existing user can sign in and accept it.
    expect((await anon.previewOrganizerInvite(minted.token)).status).toBe("valid");
    const accepted = await existing.acceptOrganizerInvite(minted.token);
    expect(accepted.account).toMatchObject({ isOrganizer: true, isPlayer: true });
  });

  it("handles concurrent redemption races cleanly with exactly one winner and zero orphan accounts", async () => {
    harness = createTestHarness({ now: "2026-05-01T12:00:00.000Z" });

    // Race 1: two signed-in players attempt to claim the same invite concurrently.
    const playerA = harness.createVisitor();
    const playerB = harness.createVisitor();
    await playerA.signUpPlayer({
      name: "Race A",
      email: "race-a@clubtennis.org",
      password: "password-12345",
      adultConfirmed: true,
    });
    await playerB.signUpPlayer({
      name: "Race B",
      email: "race-b@clubtennis.org",
      password: "password-12345",
      adultConfirmed: true,
    });

    const invite1 = await harness.createOrganizerInvite();
    const [resA, resB] = await Promise.allSettled([
      playerA.acceptOrganizerInvite(invite1.token),
      playerB.acceptOrganizerInvite(invite1.token),
    ]);
    const settled1 = [resA, resB];
    expect(settled1.filter((r) => r.status === "fulfilled")).toHaveLength(1);
    const rejected1 = settled1.find((r) => r.status === "rejected");
    expect(rejected1?.status).toBe("rejected");
    if (rejected1?.status === "rejected") {
      expect(toAppError(rejected1.reason).code).toBe("CONFLICT");
    }

    const accountA = await playerA.getSessionAccount();
    const accountB = await playerB.getSessionAccount();
    expect([accountA?.isOrganizer, accountB?.isOrganizer].filter(Boolean)).toHaveLength(1);

    // Race 2: two brand-new visitors attempt to sign up concurrently with the same invite.
    const invite2 = await harness.createOrganizerInvite();
    const freshA = harness.createVisitor();
    const freshB = harness.createVisitor();
    const [signUpA, signUpB] = await Promise.allSettled([
      freshA.signUpWithOrganizerInvite({
        name: "Fresh A",
        email: "fresh-a@clubtennis.org",
        password: "password-12345",
        token: invite2.token,
      }),
      freshB.signUpWithOrganizerInvite({
        name: "Fresh B",
        email: "fresh-b@clubtennis.org",
        password: "password-12345",
        token: invite2.token,
      }),
    ]);

    const settled2 = [signUpA, signUpB];
    expect(settled2.filter((r) => r.status === "fulfilled")).toHaveLength(1);
    const rejected2 = settled2.find((r) => r.status === "rejected");
    expect(rejected2?.status).toBe("rejected");
    if (rejected2?.status === "rejected") {
      expect(toAppError(rejected2.reason).code).toBe("CONFLICT");
    }

    // Losing sign-up attempt was rolled back completely (no orphan user row).
    const freshRows = await harness.db
      .select({ email: user.email, isOrganizer: user.isOrganizer })
      .from(user);
    const freshUsers = freshRows.filter(
      (r) => r.email === "fresh-a@clubtennis.org" || r.email === "fresh-b@clubtennis.org",
    );
    expect(freshUsers).toHaveLength(1);
    expect(freshUsers[0]?.isOrganizer).toBe(true);
  });

  it("parses CLI flags and mints a redeemable invite against a SQLite data directory", async () => {
    expect(
      parseCreateOrganizerInviteArgs([
        "--email",
        "Director@Club.org",
        "--expires-days",
        "14",
        "--note",
        "Spring kickoff",
        "--base-url",
        "https://drawsheet.example.com/ignored-path",
        "--json",
      ]),
    ).toEqual({
      email: "Director@Club.org",
      expiresInDays: 14,
      note: "Spring kickoff",
      baseURL: "https://drawsheet.example.com",
      dataDir: undefined,
      json: true,
      help: false,
    });

    expect(
      parseCreateOrganizerInviteArgs(["--", "--email", "director@club.org", "--expires-days", "7"]),
    ).toEqual({
      email: "director@club.org",
      expiresInDays: 7,
      note: undefined,
      baseURL: undefined,
      dataDir: undefined,
      json: false,
      help: false,
    });
    expect(parseCreateOrganizerInviteArgs(["--"])).toEqual({
      email: undefined,
      expiresInDays: undefined,
      note: undefined,
      baseURL: undefined,
      dataDir: undefined,
      json: false,
      help: false,
    });

    expect(() => parseCreateOrganizerInviteArgs(["--email", ""])).toThrow(
      /--email cannot be empty/,
    );
    expect(() => parseCreateOrganizerInviteArgs(["--email", "   "])).toThrow(
      /--email cannot be empty/,
    );
    expect(() => parseCreateOrganizerInviteArgs(["--data-dir", ""])).toThrow(
      /--data-dir cannot be empty/,
    );
    expect(() => parseCreateOrganizerInviteArgs(["--base-url", ""])).toThrow(
      /--base-url cannot be empty/,
    );
    expect(() => parseCreateOrganizerInviteArgs(["--expires-days", "0"])).toThrow(
      /whole number between 1 and 90/,
    );
    expect(() => parseCreateOrganizerInviteArgs(["--base-url", "ftp://bad.example"])).toThrow(
      /http:\/\/ or https:\/\//,
    );

    const tempDir = mkdtempSync(join(tmpdir(), "drawsheet-cli-invite-"));
    try {
      let stdout = "";
      let stderr = "";
      const exitCode = await runCreateOrganizerInviteCli(
        [
          "--email",
          "CliOrg@Example.org",
          "--expires-days",
          "5",
          "--note",
          "Minted in test",
          "--base-url",
          "https://leagues.example.org",
          "--data-dir",
          tempDir,
          "--json",
        ],
        {
          stdout: (chunk) => {
            stdout += chunk;
          },
          stderr: (chunk) => {
            stderr += chunk;
          },
          env: {},
        },
      );

      expect(exitCode).toBe(0);
      expect(stderr).toBe("");

      const payload: unknown = JSON.parse(stdout);
      expect(payload).toMatchObject({
        email: "cliorg@example.org",
        note: "Minted in test",
      });
      const inviteUrl =
        typeof payload === "object" &&
        payload !== null &&
        "inviteUrl" in payload &&
        typeof payload.inviteUrl === "string"
          ? payload.inviteUrl
          : "";
      expect(inviteUrl.startsWith("https://leagues.example.org/invites/organizer-access/")).toBe(
        true,
      );

      const sqlite = openSqlite(dbPath(tempDir));
      try {
        const db = createDb(sqlite);
        const rows = await db.select().from(organizerInvite);
        expect(rows).toHaveLength(1);
        expect(rows[0]).toMatchObject({
          email: "cliorg@example.org",
          note: "Minted in test",
          usedAt: null,
        });
      } finally {
        sqlite.close();
      }
    } finally {
      rmSync(tempDir, { recursive: true, force: true });
    }
  });

  it("handles CLI validation and environment errors cleanly with exit code 1", async () => {
    const tempDir = mkdtempSync(join(tmpdir(), "drawsheet-cli-errors-"));
    try {
      // Blank --email with forwarded leading "--" is rejected without minting an invite.
      let blankOut = "";
      let blankErr = "";
      const blankCode = await runCreateOrganizerInviteCli(
        ["--", "--email", "", "--data-dir", tempDir],
        {
          stdout: (chunk) => {
            blankOut += chunk;
          },
          stderr: (chunk) => {
            blankErr += chunk;
          },
          env: {},
        },
      );
      expect(blankCode).toBe(1);
      expect(blankOut).toBe("");
      expect(blankErr).toContain("--email cannot be empty.");

      // AppError validation failures print clean messages rather than raw JSON.
      let invalidOut = "";
      let invalidErr = "";
      const invalidCode = await runCreateOrganizerInviteCli(
        ["--email", "not-an-email", "--data-dir", tempDir],
        {
          stdout: (chunk) => {
            invalidOut += chunk;
          },
          stderr: (chunk) => {
            invalidErr += chunk;
          },
          env: {},
        },
      );
      expect(invalidCode).toBe(1);
      expect(invalidOut).toBe("");
      expect(invalidErr).toContain("Enter a valid email address.");
      expect(invalidErr).not.toContain("{");

      // Setup/environment errors (e.g. missing BETTER_AUTH_URL in production) exit 1 cleanly.
      let envOut = "";
      let envErr = "";
      const envCode = await runCreateOrganizerInviteCli(["--data-dir", tempDir], {
        stdout: (chunk) => {
          envOut += chunk;
        },
        stderr: (chunk) => {
          envErr += chunk;
        },
        env: { NODE_ENV: "production" },
      });
      expect(envCode).toBe(1);
      expect(envOut).toBe("");
      expect(envErr).toContain("BETTER_AUTH_URL");
    } finally {
      rmSync(tempDir, { recursive: true, force: true });
    }
  });
});
