import { execFileSync } from "node:child_process";
import { expect, test } from "@playwright/test";
import { z } from "zod";
import {
  assertNoHorizontalOverflow,
  e2eDataDir,
  mintOrganizerInvite,
  signUpOrganizer,
} from "./helpers.ts";

// Isolate this spec's sign-up rate-limit bucket from the other specs sharing port 3100.
test.use({
  extraHTTPHeaders: {
    "x-forwarded-for": "198.51.100.42",
  },
});

const cliInviteOutputSchema = z.object({
  id: z.string(),
  inviteUrl: z.string(),
  invitePath: z.string(),
  email: z.string().nullable(),
});

function mintOrganizerInviteViaCli(args: Array<string>) {
  const raw = execFileSync(
    process.execPath,
    [
      "scripts/create-organizer-invite.ts",
      "--data-dir",
      e2eDataDir(),
      "--base-url",
      "http://localhost:3100",
      "--json",
      ...args,
    ],
    { encoding: "utf8" },
  );
  return cliInviteOutputSchema.parse(JSON.parse(raw));
}

test("public sign-up is player-only and signed-in players upgrade via a single-use CLI organizer invite", async ({
  page,
}) => {
  await page.setViewportSize({ width: 360, height: 760 });
  // Even with ?role=organizer, public sign-up only offers Player accounts.
  await page.goto("/sign-up?role=organizer");
  await expect(page.getByRole("radio", { name: "Organizer" })).toHaveCount(0);
  await expect(page.getByRole("button", { name: "Create organizer account" })).toHaveCount(0);

  await page.getByLabel("Name").fill("Riley");
  await page.getByLabel("Email").fill("riley-player@example.org");
  await page.getByLabel("Password", { exact: true }).fill("player-account-pass");
  const submit = page.getByRole("button", { name: "Create player account" });
  await submit.click();
  await expect(page.getByRole("alert")).toContainText("18");
  await page.getByRole("checkbox").press("Space");
  await submit.click();
  await expect(page).toHaveURL(/\/play/);

  // Player-only account is blocked from organizer routes and has no self-promotion button.
  await page.goto("/leagues/new");
  await expect(page).toHaveURL(/\/play/);
  await expect(page.getByRole("button", { name: "Add organizer role" })).toHaveCount(0);
  await assertNoHorizontalOverflow(page, "Player home");

  // Email-restricted invite for someone else is rejected without consuming it.
  const wrongEmailInvite = mintOrganizerInviteViaCli(["--email", "someone-else@example.org"]);
  await page.goto(wrongEmailInvite.invitePath);
  await expect(page.getByRole("alert")).toContainText("someone-else@example.org");
  await expect(page.getByRole("button", { name: "Accept organizer invite" })).toHaveCount(0);

  // CLI-minted invite matching Riley upgrades the signed-in player to dual-role.
  const rileyInvite = mintOrganizerInviteViaCli([
    "--email",
    "riley-player@example.org",
    "--note",
    "E2E promotion test",
  ]);
  await page.goto(rileyInvite.invitePath);
  await assertNoHorizontalOverflow(page, "Organizer invite page @360px");
  await page.getByRole("button", { name: "Accept organizer invite" }).click();
  await expect(page.getByRole("heading", { name: "Leagues", exact: true })).toBeVisible();

  // Dual-role navigation works in both directions.
  await page.getByRole("button", { name: "Organizer menu for Riley" }).click();
  await page.getByRole("menuitem", { name: "Player home" }).click();
  await expect(page).toHaveURL(/\/play/);
  await expect(page.getByRole("link", { name: "Organizer dashboard" })).toBeVisible();

  // Replaying the consumed invite link shows the unavailable state.
  await page.goto(rileyInvite.invitePath);
  await expect(page.getByRole("heading", { name: "Organizer invite unavailable" })).toBeVisible();

  await page.goto("/play");
  await page.getByRole("button", { name: "Sign out" }).click();
  await expect(page).toHaveURL(/\/sign-in/);
});

test("new user onboarding via platform organizer invite keeps player profile opt-in with 18+ gate", async ({
  page,
}) => {
  const invite = await mintOrganizerInvite({ email: "fresh-director@example.org" });
  await page.goto(invite.invitePath);

  await expect(page.getByLabel("Email")).toHaveValue("fresh-director@example.org");
  await page.getByLabel("Name").fill("Fresh Director");
  await page.getByLabel("Password", { exact: true }).fill("director-pass-123");
  await page.getByRole("button", { name: "Create organizer account" }).click();

  await expect(page.getByRole("heading", { name: "Leagues", exact: true })).toBeVisible();

  // Organizer-only account has isPlayer = false until confirming 18+ on /play.
  await page.goto("/play");
  await expect(page.getByRole("heading", { name: "Activate your player profile" })).toBeVisible();
  await expect(page.getByRole("checkbox", { name: /I confirm I am 18 or older/i })).toBeVisible();
});

test("co-organizer league invite grants Organizer access to both an existing player and a brand-new user", async ({
  browser,
  page,
}) => {
  // 1. Existing organizer creates a League.
  await signUpOrganizer(page, {
    name: "Primary Host",
    email: "primary-host@example.org",
    password: "host-password-123",
  });
  await page.getByRole("link", { name: "Create your first League" }).click();
  await page.getByLabel("League name").fill("Invite-Only Doubles");
  await page.getByRole("radio", { name: "Doubles" }).click();
  await page.getByRole("radio", { name: "Pool" }).click();
  await page.getByLabel("Default venue").fill("Harbor Courts");
  await page.getByRole("button", { name: "Create League" }).click();
  await expect(page.getByRole("heading", { name: "Invite-Only Doubles" })).toBeVisible();

  // Generate co-organizer invite #1 for an existing player-only account.
  await page.getByRole("link", { name: "Settings & Organizers" }).click();
  await page.getByRole("button", { name: "Generate invite link" }).click();
  const inviteLink1 = await page.getByLabel("Co-organizer invite link").inputValue();
  const invitePath1 = new URL(inviteLink1).pathname;

  // 2. Signed-in player accepts co-organizer invite #1 and gains Organizer access + League membership.
  const playerContext = await browser.newContext({
    extraHTTPHeaders: { "x-forwarded-for": "198.51.100.43" },
  });
  try {
    const playerPage = await playerContext.newPage();
    await playerPage.goto("/sign-up");
    await playerPage.getByLabel("Name").fill("Co-Org Player");
    await playerPage.getByLabel("Email").fill("coorg-player@example.org");
    await playerPage.getByLabel("Password", { exact: true }).fill("player-pass-123");
    await playerPage.getByRole("checkbox").press("Space");
    await playerPage.getByRole("button", { name: "Create player account" }).click();
    await expect(playerPage).toHaveURL(/\/play/);

    await playerPage.goto(invitePath1);
    await playerPage.getByRole("button", { name: "Accept invite & join League" }).click();
    await expect(playerPage).toHaveURL(/\/leagues\//);
    await expect(
      playerPage.getByRole("heading", { name: "Invite-Only Doubles", exact: true }),
    ).toBeVisible();
  } finally {
    await playerContext.close();
  }

  // Generate co-organizer invite #2 for a brand-new signed-out user.
  await page.getByRole("button", { name: "Generate invite link" }).click();
  const inviteInput = page.getByLabel("Co-organizer invite link");
  await expect(inviteInput).not.toHaveValue(inviteLink1);
  const inviteLink2 = await inviteInput.inputValue();
  const invitePath2 = new URL(inviteLink2).pathname;

  // 3. Brand-new signed-out user signs up directly through co-organizer invite #2.
  const freshContext = await browser.newContext({
    extraHTTPHeaders: { "x-forwarded-for": "198.51.100.44" },
  });
  try {
    const freshPage = await freshContext.newPage();
    await freshPage.goto(invitePath2);
    await freshPage.getByLabel("Name").fill("New Co-Organizer");
    await freshPage.getByLabel("Email").fill("new-coorg@example.org");
    await freshPage.getByLabel("Password", { exact: true }).fill("new-coorg-pass-123");
    await freshPage.getByRole("button", { name: "Create account & join League" }).click();
    await expect(freshPage).toHaveURL(/\/leagues\//);
    await expect(
      freshPage.getByRole("heading", { name: "Invite-Only Doubles", exact: true }),
    ).toBeVisible();

    // New co-organizer has Organizer-only account (isPlayer = false until activating).
    await freshPage.goto("/play");
    await expect(
      freshPage.getByRole("heading", { name: "Activate your player profile" }),
    ).toBeVisible();
  } finally {
    await freshContext.close();
  }
});
