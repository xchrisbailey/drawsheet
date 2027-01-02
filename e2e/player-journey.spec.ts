import { expect, test } from "@playwright/test";
import type { Page } from "@playwright/test";
import { assertNoHorizontalOverflow, signUpOrganizer } from "./helpers.ts";

async function createListing(page: Page, email = "jamie-admin@example.org") {
  await signUpOrganizer(page, {
    name: "Jamie",
    email,
    password: "topspin-1234",
  });
  await page.getByRole("link", { name: "Create your first League" }).click();
  await page.getByLabel("League name").fill("Sunrise singles");
  await page.getByRole("radio", { name: "Singles", exact: true }).click();
  await page.getByRole("radio", { name: "Pool", exact: true }).click();
  await page.getByLabel("Default venue").fill("Maple courts");
  await page.getByRole("button", { name: "Create League" }).click();
  await page.getByRole("link", { name: "Seasons", exact: true }).click();
  await page.getByRole("button", { name: "Create first Season" }).click();
  const season = page.getByRole("dialog", { name: "New Season" });
  await season.getByLabel("Season name").fill("January series");
  await season.getByRole("button", { name: "Create Season" }).click();
  await page.getByRole("tab", { name: "Recruitment" }).click();
  await page.getByRole("button", { name: "Configure recruitment" }).click();
  const dialog = page.getByRole("dialog", { name: "Recruitment listing" });
  await dialog.getByText("Publish recruitment listing").click();
  await dialog.getByLabel("Schedule").fill("Tuesday mornings");
  await dialog.getByLabel("Rating expectations").fill("3.0 to 4.5");
  await dialog.getByLabel("Regular roster capacity").fill("2");
  await dialog.getByText("Instant entry", { exact: true }).click();
  await dialog.getByText("Open Sub List to new Subs").click();
  await dialog.getByRole("button", { name: "Save recruitment" }).click();
  await expect(page.getByRole("button", { name: "Edit listing" })).toBeVisible();
}

async function register(page: Page, name: string) {
  await page.goto("/sign-up?role=player");
  await page.getByLabel("Name").fill(name);
  await page.getByLabel("Email").fill(`${name.toLowerCase()}@example.org`);
  await page.getByLabel("Password", { exact: true }).fill("serve-and-volley-21");
  await page.getByRole("checkbox").press("Space");
  await page.getByRole("button", { name: "Create player account" }).click();
  await expect(page).toHaveURL(/\/play/);
}

test("players discover and join a season with private profiles", async ({ browser, page }) => {
  await createListing(page);
  const first = await browser.newPage({
    viewport: { width: 375, height: 812 },
    colorScheme: "dark",
  });
  const second = await browser.newPage({
    viewport: { width: 360, height: 760 },
    colorScheme: "light",
  });
  try {
    await register(first, "Alex");
    await register(second, "Lynn");
    await first.getByRole("link", { name: "Profile", exact: true }).click();
    const visibility = first.getByRole("checkbox", { name: "Show my profile in player search" });
    await expect(visibility).toHaveAttribute("aria-checked", "false");
    await first.getByLabel("General location").fill("Oakridge");
    await first.getByLabel("Travel radius (miles)").fill("25");
    await first.getByRole("checkbox", { name: "Looking for a regular league spot" }).click();
    await visibility.click();
    await first.getByRole("button", { name: "Save profile" }).click();
    await expect(first.getByText(/Profile saved/)).toBeVisible();
    await assertNoHorizontalOverflow(first, "Player profile");
    await page.reload();
    await page.getByRole("tab", { name: "Recruitment" }).click();
    await expect(page.getByRole("button", { name: "Invite regular" })).toBeVisible();
    await expect(page.getByText("alex@example.org")).toHaveCount(0);
    await first.reload();
    await expect(first.getByLabel("Travel radius (miles)")).toHaveValue("25");
    await visibility.click();
    await first.getByRole("button", { name: "Save profile" }).click();
    await expect(first.getByText(/Profile saved/)).toBeVisible();
    await page.getByRole("button", { name: "Invite regular" }).click();
    await expect(page.getByText(/not accepting invitations/)).toBeVisible();
    await page.reload();
    await page.getByRole("tab", { name: "Recruitment" }).click();
    await expect(page.getByText("No Players match these filters.")).toBeVisible();
    for (const p of [first, second]) {
      await p.getByRole("link", { name: "Find leagues" }).click();
      await p.getByLabel("Location").fill("Maple");
      await expect(p.getByText("Sunrise singles", { exact: true }).first()).toBeVisible();
      await assertNoHorizontalOverflow(p, "Discovery");
      await p.getByRole("button", { name: "Join league", exact: true }).click();
      await expect(p.getByRole("button", { name: "Leave league" })).toBeVisible();
    }
    await page.reload();
    await page.getByRole("tab", { name: "Recruitment" }).click();
    await expect(page.getByText("Alex", { exact: true })).toBeVisible();
    await expect(page.getByText("Lynn", { exact: true })).toBeVisible();
    await expect(page.getByText("alex@example.org")).toHaveCount(0);

    await page.getByRole("tab", { name: /League Days/ }).click();

    for (const p of [first, second]) {
      await p.getByRole("link", { name: "Home", exact: true }).click();
      const available = p.getByRole("button", { name: "Available", exact: true }).first();
      await expect(available).toBeVisible();
      await available.click();
      await expect(available).toHaveAttribute("aria-pressed", "true");
    }

    await page.reload();
    await page.getByRole("tab", { name: /League Days/ }).click();
    await page
      .getByRole("link", { name: /Lineup & Availability/i })
      .first()
      .click();
    await expect(page.getByRole("heading", { name: "Availability Roster" })).toBeVisible();
    await page.getByRole("button", { name: "Auto-suggest" }).click();
    await expect(page.getByText(/Auto-suggest populated a draft Lineup/)).toBeVisible();
    await page.getByRole("button", { name: "Publish Lineup" }).click();
    const publishDialog = page.getByRole("dialog", { name: /Publish Lineup for/ });
    await expect(publishDialog).toBeVisible();
    await publishDialog.getByRole("button", { name: "Publish & Notify" }).click();
    await expect(publishDialog).toBeHidden();
    await expect(page.getByText(/Lineup published: 2 scheduled/)).toBeVisible();

    await first.reload();
    await expect(first.getByRole("heading", { name: "Upcoming matches" })).toBeVisible();
    await assertNoHorizontalOverflow(first, "Upcoming matches");
    await page.getByRole("button", { name: "Record score" }).first().click();
    const scoreDialog = page.getByRole("dialog", { name: "Record Match Score" });
    await expect(scoreDialog).toBeVisible();
    await scoreDialog
      .getByLabel(/^Set 1 .* games$/)
      .first()
      .fill("6");
    await scoreDialog
      .getByLabel(/^Set 1 .* games$/)
      .nth(1)
      .fill("3");
    await scoreDialog
      .getByLabel(/^Set 2 .* games$/)
      .first()
      .fill("6");
    await scoreDialog
      .getByLabel(/^Set 2 .* games$/)
      .nth(1)
      .fill("4");
    await scoreDialog.getByRole("button", { name: "Submit score" }).click();
    await expect(scoreDialog).toBeHidden();
    await expect(page.getByText("6-3, 6-4").first()).toBeVisible();

    for (const [p, opponent, expectedScore] of [
      [first, "Lynn", /6-3.*6-4/],
      [second, "Alex", /3-6.*4-6/],
    ] as const) {
      await p.reload();
      await expect(p.getByText(expectedScore).first()).toBeVisible();
      await assertNoHorizontalOverflow(p, "Results");
      await p.getByRole("link", { name: "Performance", exact: true }).click();
      await expect(p.getByRole("heading", { name: "Performance", exact: true })).toBeVisible();
      await expect(p.getByText("1 played · 0 as sub")).toBeVisible();
      await expect(p.getByRole("row", { name: new RegExp(opponent) })).toBeVisible();
      await assertNoHorizontalOverflow(p, "Performance");
      const filter = p.getByRole("combobox", { name: "Performance by league or season" });
      await filter.press("Enter");
      await p.keyboard.press("ArrowDown");
      await p.keyboard.press("Enter");
      await expect(p.getByText("1 played · 0 as sub")).toBeVisible();
    }
  } finally {
    await first.close();
    await second.close();
  }
});

test("a private claim is confirmed once and can be unlinked", async ({ page, browser }) => {
  await signUpOrganizer(page, {
    name: "Kai",
    email: "claim-organizer@example.org",
    password: "claim-organizer-pass",
  });
  await page.getByRole("link", { name: "Create your first League" }).click();
  await page.getByLabel("League name").fill("Monday social");
  await page.getByLabel("Default venue").fill("Cedar courts");
  await page.getByRole("button", { name: "Create League" }).click();
  await page.getByRole("link", { name: "Players & Sub List", exact: true }).click();
  await page.getByRole("button", { name: "Add Player", exact: true }).click();
  const add = page.getByRole("dialog", { name: "Add Player" });
  await add.getByLabel("Name").fill("River");
  await add.getByLabel("Email").fill("river-league@example.org");
  await add.getByRole("button", { name: "Add Player" }).click();
  await page.getByRole("button", { name: "Generate claim link for River" }).click();
  const link = await page.getByLabel("Private claim link for River").inputValue();
  const p = await browser.newPage({ viewport: { width: 360, height: 800 } });
  try {
    await register(p, "River");
    await p.goto(link);
    await expect(p.getByLabel("Claim code or link")).not.toHaveValue("");
    await p.getByRole("button", { name: "Link Player", exact: true }).click();
    await expect(p.getByText(/Linked to River in Monday social/)).toBeVisible();
    await assertNoHorizontalOverflow(p, "Linked Players");
    await p.getByRole("button", { name: "Unlink", exact: true }).click();
    await p.getByRole("button", { name: "Unlink Player" }).click();
    await expect(p.getByText(/Unlinked from River/)).toBeVisible();
    await p.goto(link);
    await p.getByRole("button", { name: "Link Player", exact: true }).click();
    await expect(p.getByText(/invalid, revoked or has already been used/)).toBeVisible();
  } finally {
    await p.close();
  }
});

test("an invitation creates a membership that can be withdrawn from the inbox", async ({
  page,
  browser,
}) => {
  await createListing(page, "invitations@example.org");
  const p = await browser.newPage({
    viewport: { width: 320, height: 740 },
    colorScheme: "dark",
    reducedMotion: "reduce",
  });
  try {
    await register(p, "Morgan");
    await expect(p.getByRole("link", { name: "Browse leagues" })).toBeVisible();
    await assertNoHorizontalOverflow(p, "Empty home");
    await p.getByRole("link", { name: "Profile", exact: true }).press("Enter");
    await p.getByLabel("Display name").fill("Aleksandra Wiśniewska-Kowalczyk");
    await p.getByRole("checkbox", { name: "Looking for a regular league spot" }).click();
    await p.getByRole("checkbox", { name: "Show my profile in player search" }).click();
    await p.getByRole("button", { name: "Save profile" }).click();
    await expect(p.getByText(/Profile saved/)).toBeVisible();
    await page.reload();
    await page.getByRole("tab", { name: "Recruitment" }).click();
    await page.getByRole("button", { name: "Invite regular" }).click();
    await expect(page.getByText(/Invitation sent to Aleksandra/)).toBeVisible();
    await p.reload();
    await expect(p.getByRole("link", { name: "Inbox (1)" })).toBeVisible();
    await p.getByRole("checkbox", { name: "In-app alerts" }).click();
    await p.getByRole("button", { name: "Save profile" }).click();
    await expect(p.getByText(/Profile saved/)).toBeVisible();
    await p.getByRole("link", { name: "Home", exact: true }).click();
    await expect(p.getByText(/Sunrise singles.*Regular spot invitation/)).toBeVisible();
    await expect(p.getByRole("link", { name: "Inbox", exact: true })).toBeVisible();
    await assertNoHorizontalOverflow(p, "Muted invitations");
    await p.getByRole("link", { name: "Review in Inbox" }).press("Enter");
    const accept = p.getByRole("button", { name: "Accept Sunrise singles invitation" });
    await expect(accept).toBeVisible();
    await assertNoHorizontalOverflow(p, "Inbox");
    await accept.press("Enter");
    await expect(p.getByText(/Invitation accepted/)).toBeVisible();
    await expect(p.getByText("Joined", { exact: true })).toBeVisible();
    await p.getByRole("link", { name: "Home", exact: true }).click();
    await expect(p.getByRole("heading", { name: "My leagues" })).toBeVisible();
    await assertNoHorizontalOverflow(p, "Joined home");
    await p.getByRole("link", { name: "Inbox", exact: true }).click();
    await p.getByRole("button", { name: /Withdraw/ }).click();
    await expect(p.getByText("Withdrawn", { exact: true })).toBeVisible();
  } finally {
    await p.close();
  }
});
