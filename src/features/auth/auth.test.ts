import { afterEach, describe, expect, it } from "vite-plus/test";
import { toAppError } from "#/server/errors.ts";
import type { TestHarness } from "#/server/test-harness.ts";
import { createTestHarness } from "#/server/test-harness.ts";

describe("organizer auth application seam", () => {
  let harness: TestHarness | undefined;

  afterEach(() => {
    harness?.close();
    harness = undefined;
  });

  it("rejects unauthenticated visitors and allows Organizer sign-up with active session", async () => {
    harness = createTestHarness();

    expect(await harness.getSessionOrganizer()).toBeNull();
    await expect(harness.requireOrganizer()).rejects.toSatisfy(
      (err: unknown) => toAppError(err).code === "UNAUTHORIZED",
    );

    const signedUp = await harness.signUp({
      name: "Alex Morgan",
      email: "alex@clubtennis.org",
      password: "serve-and-volley-99",
    });

    expect(signedUp.organizer).toMatchObject({
      name: "Alex Morgan",
      email: "alex@clubtennis.org",
    });

    const sessionOrganizer = await harness.getSessionOrganizer();
    expect(sessionOrganizer).toEqual(signedUp.organizer);

    const authedOrganizer = await harness.requireOrganizer();
    expect(authedOrganizer).toEqual(signedUp.organizer);

    // Another visitor without cookies remains unauthenticated.
    const anonVisitor = harness.createVisitor();
    expect(await anonVisitor.getSessionOrganizer()).toBeNull();
    await expect(anonVisitor.requireOrganizer()).rejects.toSatisfy(
      (err: unknown) => toAppError(err).code === "UNAUTHORIZED",
    );
  });

  it("rejects duplicate email sign-up and invalid credentials, then signs in and out cleanly", async () => {
    harness = createTestHarness();

    await harness.signUp({
      name: "Jordan Lee",
      email: "jordan@clubtennis.org",
      password: "baseline-winner-22",
    });

    const secondVisitor = harness.createVisitor();
    await expect(
      secondVisitor.signUp({
        name: "Jordan Duplicate",
        email: "JORDAN@clubtennis.org",
        password: "another-password-11",
      }),
    ).rejects.toSatisfy((err: unknown) => toAppError(err).code === "CONFLICT");

    await expect(
      secondVisitor.signIn({
        email: "jordan@clubtennis.org",
        password: "wrong-password",
      }),
    ).rejects.toSatisfy((err: unknown) => toAppError(err).code === "UNAUTHORIZED");

    await expect(
      secondVisitor.signIn({
        email: "nobody@clubtennis.org",
        password: "baseline-winner-22",
      }),
    ).rejects.toSatisfy((err: unknown) => toAppError(err).code === "UNAUTHORIZED");

    const signedIn = await secondVisitor.signIn({
      email: "Jordan@clubtennis.org",
      password: "baseline-winner-22",
    });
    expect(signedIn.organizer).toMatchObject({
      name: "Jordan Lee",
      email: "jordan@clubtennis.org",
    });
    expect(await secondVisitor.requireOrganizer()).toEqual(signedIn.organizer);

    await secondVisitor.signOut();
    expect(await secondVisitor.getSessionOrganizer()).toBeNull();
    await expect(secondVisitor.requireOrganizer()).rejects.toSatisfy(
      (err: unknown) => toAppError(err).code === "UNAUTHORIZED",
    );
  });

  it("dispatches password reset links through notification transport and completes reset end-to-end", async () => {
    harness = createTestHarness({ now: "2026-05-10T09:00:00.000Z" });

    await harness.signUp({
      name: "Sam Rivera",
      email: "sam@clubtennis.org",
      password: "old-password-123",
    });

    const anonVisitor = harness.createVisitor();

    // Unknown email should succeed silently without sending a notification.
    await anonVisitor.requestPasswordReset({ email: "unknown@clubtennis.org" });
    expect(harness.notifications.messages).toHaveLength(0);

    // Known Organizer dispatches password reset email via notification transport.
    await anonVisitor.requestPasswordReset({ email: "SAM@clubtennis.org" });
    expect(harness.notifications.messages).toHaveLength(1);

    const resetMsg = harness.notifications.messages[0];
    expect(resetMsg).toMatchObject({
      to: "sam@clubtennis.org",
      channel: "email",
      type: "password_reset",
      status: "sent",
      sentAt: new Date("2026-05-10T09:00:00.000Z"),
    });
    const resetUrl = resetMsg.links?.[0]?.url ?? "";
    expect(resetUrl).toContain("/api/auth/reset-password/");

    // Following Better Auth's callback URL redirects to /reset-password?token=...
    const callbackResponse = await harness.auth.handler(new Request(resetUrl));
    expect(callbackResponse.status).toBe(302);
    const location = callbackResponse.headers.get("location");
    expect(location).toBeTruthy();
    const redirectUrl = new URL(location!, "http://localhost:3000");
    expect(redirectUrl.pathname).toBe("/reset-password");
    const token = redirectUrl.searchParams.get("token");
    expect(token).toBeTruthy();

    await anonVisitor.resetPassword({
      token: token!,
      newPassword: "new-password-456",
    });

    // Old password no longer works.
    await expect(
      anonVisitor.signIn({ email: "sam@clubtennis.org", password: "old-password-123" }),
    ).rejects.toSatisfy((err: unknown) => toAppError(err).code === "UNAUTHORIZED");

    // New password signs in cleanly.
    const signedIn = await anonVisitor.signIn({
      email: "sam@clubtennis.org",
      password: "new-password-456",
    });
    expect(signedIn.organizer.email).toBe("sam@clubtennis.org");

    // Token is single-use.
    await expect(
      anonVisitor.resetPassword({
        token: token!,
        newPassword: "another-password-789",
      }),
    ).rejects.toSatisfy((err: unknown) => toAppError(err).code === "VALIDATION");
  });
});
