import { expect, test } from "@playwright/test";

// Use a dedicated forwarded IP so this spec's sign-ups stay in an isolated rate-limit bucket.
const SUB_LIST_E2E_HEADERS = { "x-forwarded-for": "10.0.0.5" };
test.use({ extraHTTPHeaders: SUB_LIST_E2E_HEADERS });
import type { APIRequestContext, Browser, Page } from "@playwright/test";
import {
  assertNoHorizontalOverflow,
  clearCapturedNotifications,
  extractNotificationPath,
  getCapturedNotifications,
  signUpOrganizer,
} from "./helpers.ts";

async function configureSeasonRecruitment(
  page: Page,
  config: { schedule: string; capacity: string },
) {
  await page.getByRole("tab", { name: "Recruitment" }).click();
  await page.getByRole("button", { name: "Configure recruitment" }).click();
  const dialog = page.getByRole("dialog", { name: "Recruitment listing" });
  await dialog.getByText("Publish recruitment listing").click();
  await dialog.getByLabel("Schedule").fill(config.schedule);
  await dialog.getByLabel("Rating expectations").fill("3.5 to 4.5");
  await dialog.getByLabel("Regular roster capacity").fill(config.capacity);
  await dialog.getByText("Instant entry", { exact: true }).click();
  await dialog.getByText("Open Sub List to new Subs").click();
  await dialog.getByRole("button", { name: "Save recruitment" }).click();
  await expect(page.getByRole("button", { name: "Edit listing" })).toBeVisible();
}

async function registerPlayer(page: Page, name: string, email: string) {
  await page.goto("/sign-up?role=player");
  await page.getByLabel("Name").fill(name);
  await page.getByLabel("Email").fill(email);
  await page.getByLabel("Password", { exact: true }).fill("serve-and-volley-21");
  await page.getByRole("checkbox").press("Space");
  await page.getByRole("button", { name: "Create player account" }).click();
  await expect(page).toHaveURL(/\/play/);
}

/**
 * Publishes Day 1 with two regular Players (Avery & Blake) and has Avery drop out
 * via her personal magic link so a published Needs Sub slot opens cleanly.
 */
async function publishLineupAndOpenSubSlot(
  page: Page,
  browser: Browser,
  request: APIRequestContext,
  emails: [string, string],
) {
  await clearCapturedNotifications(request);
  await page.getByRole("tab", { name: /League Days/ }).click();
  await page
    .getByRole("link", { name: /Lineup & Availability/i })
    .first()
    .click();
  await expect(page.getByRole("heading", { name: "Availability Roster" })).toBeVisible();

  await page.getByRole("button", { name: "Send ask now" }).click();
  await expect(page.getByText(/Availability ask:/)).toBeVisible();

  const askMessages = await getCapturedNotifications(request, { type: "availability_ask" });
  const magicLinks = new Map<string, string>();
  for (const msg of askMessages.filter((m) => m.channel === "email")) {
    magicLinks.set(msg.to, extractNotificationPath(msg, "/p/"));
  }

  const regularCtx = await browser.newContext();
  try {
    for (const email of emails) {
      const path = magicLinks.get(email);
      expect(path).toBeTruthy();
      const p = await regularCtx.newPage();
      await p.goto(path!);
      await p.getByRole("button", { name: "Yes" }).first().click();
      await expect(p.getByText(/Saved Yes for/)).toBeVisible();
      await p.close();
    }
  } finally {
    await regularCtx.close();
  }

  await page.reload();
  await page.getByRole("button", { name: "Auto-suggest" }).click();
  await expect(page.getByText(/Auto-suggest populated a draft Lineup/)).toBeVisible();
  await page.getByRole("button", { name: "Publish Lineup" }).click();
  const publishDialog = page.getByRole("dialog", { name: /Publish Lineup for/ });
  await expect(publishDialog).toBeVisible();
  await publishDialog.getByRole("button", { name: "Publish & Notify" }).click();
  await expect(publishDialog).toBeHidden();
  await expect(page.getByText(/Lineup published: 2 scheduled/)).toBeVisible();

  const dropoutCtx = await browser.newContext();
  try {
    const averyPage = await dropoutCtx.newPage();
    await averyPage.goto(magicLinks.get(emails[0])!);
    await expect(averyPage.getByText("Your Published Lineup")).toBeVisible();
    await averyPage.getByRole("button", { name: "No" }).first().click();
    await expect(
      averyPage.getByText(/Your published Lineup slot has been marked Needs Sub/),
    ).toBeVisible();
    await averyPage.close();
  } finally {
    await dropoutCtx.close();
  }
}

test("Sub List enrollment requires organizer approval before Match offers, preserves regular roster, supports accepting offers and clean withdrawal", async ({
  browser,
  page,
  request,
}) => {
  const averyEmail = "avery-sublist@example.org";
  const blakeEmail = "blake-sublist@example.org";

  // 1. Organizer sets up a Pool Singles League with two regular Players.
  await signUpOrganizer(page, {
    name: "Jordan Organizer",
    email: "sublist-organizer@example.org",
    password: "sublist-organizer-pass",
  });
  await page.getByRole("link", { name: "Create your first League" }).click();
  await page.getByLabel("League name").fill("Harborview Singles");
  await page.getByRole("radio", { name: "Singles", exact: true }).click();
  await page.getByRole("radio", { name: "Pool", exact: true }).click();
  await page.getByLabel("Default venue").fill("Harborview Courts");
  await page.getByRole("button", { name: "Create League" }).click();
  await expect(page.getByRole("heading", { name: "Harborview Singles" })).toBeVisible();

  await page.getByRole("link", { name: "Players & Sub List", exact: true }).click();
  await page.getByRole("button", { name: "Bulk import" }).click();
  const importDialog = page.getByRole("dialog", { name: "Bulk import Players" });
  await importDialog
    .getByRole("textbox")
    .fill(
      [
        "Name, Email, Phone, Skill",
        `Avery Regular, ${averyEmail}, 555-301-0001, 4.0`,
        `Blake Regular, ${blakeEmail}, 555-301-0002, 4.0`,
      ].join("\n"),
    );
  await importDialog.getByRole("button", { name: "Preview rows" }).click();
  await expect(importDialog.getByText("2 ready")).toBeVisible();
  await importDialog.getByRole("button", { name: "Import 2 Players" }).click();
  await expect(importDialog).toBeHidden();

  // Create Season 1, enroll regular Players, open Recruitment + Sub List, and open a Needs Sub slot.
  await page.getByRole("link", { name: "Seasons", exact: true }).click();
  await page.getByRole("button", { name: "Create first Season" }).click();
  const seasonDialog = page.getByRole("dialog", { name: "New Season" });
  await seasonDialog.getByLabel("Season name").fill("Summer Sub Series");
  await seasonDialog.getByRole("button", { name: "Create Season" }).click();
  await expect(page.getByRole("heading", { name: "Summer Sub Series" })).toBeVisible();

  await page.getByRole("tab", { name: /Player Pool & Sub List/i }).click();
  await page.getByRole("button", { name: /Enroll all \(2\)/ }).click();
  await expect(page.getByText("Player Pool (2)")).toBeVisible();

  await configureSeasonRecruitment(page, { schedule: "Thursday evenings", capacity: "3" });
  await publishLineupAndOpenSubSlot(page, browser, request, [averyEmail, blakeEmail]);

  const casey = await browser.newPage({
    viewport: { width: 375, height: 812 },
    colorScheme: "dark",
    extraHTTPHeaders: SUB_LIST_E2E_HEADERS,
  });

  try {
    // 2. Casey signs up as a Player and volunteers for Summer Sub Series' Sub List.
    await registerPlayer(casey, "Casey Volunteer", "casey-sublist@example.org");
    await casey.getByRole("link", { name: "Find leagues" }).click();
    await casey.getByLabel("Location").fill("Harborview");
    await expect(casey.getByText("Harborview Singles", { exact: true }).first()).toBeVisible();
    await casey.getByRole("button", { name: "Join Sub List", exact: true }).click();
    await expect(
      casey.getByText(/An organizer must approve you before match offers/),
    ).toBeVisible();
    await expect(casey.getByText("Pending approval", { exact: true })).toBeVisible();
    await assertNoHorizontalOverflow(casey, "Sub List discovery enrollment");

    // Before approval, Casey sees Pending approval on Home and no Match offers in Inbox.
    await casey.getByRole("link", { name: "Home", exact: true }).click();
    await expect(casey.getByRole("heading", { name: "My Sub Lists" })).toBeVisible();
    await expect(casey.getByText("Harborview Singles · Summer Sub Series")).toBeVisible();
    await expect(casey.getByText("Pending approval", { exact: true })).toBeVisible();
    await casey.getByRole("link", { name: "Inbox", exact: true }).click();
    await expect(casey.getByText("No pending Match offers.")).toBeVisible();
    await expect(casey.getByText("Pending approval", { exact: true })).toBeVisible();

    // 3. Organizer sees Needs Sub, and Casey is NOT eligible for Match offers before approval.
    await page.reload();
    await expect(page.getByText(/1 slot needs a Sub after dropout/)).toBeVisible();
    await page.getByRole("button", { name: "Find Sub" }).click();
    const blockedDialog = page.getByRole("dialog", { name: "Fill Spot with Sub" });
    await expect(blockedDialog).toBeVisible();
    await blockedDialog.getByRole("tab", { name: "Sub List (0)" }).click();
    await expect(
      blockedDialog.getByText(/No unscheduled Sub List Players are available/),
    ).toBeVisible();
    await blockedDialog.getByRole("button", { name: "Cancel" }).click();
    await expect(blockedDialog).toBeHidden();

    // 4. Organizer verifies regular roster is untouched, approves Casey, and checks roster again.
    await page.getByRole("link", { name: "Back to Summer Sub Series" }).click();
    await expect(page.getByRole("heading", { name: "Summer Sub Series" })).toBeVisible();
    await page.getByRole("tab", { name: /Player Pool & Sub List/i }).click();
    await expect(page.getByText("Player Pool (2)")).toBeVisible();

    await page.getByRole("tab", { name: "Recruitment" }).click();
    await expect(page.getByRole("heading", { name: "Sub List volunteers" })).toBeVisible();
    await expect(page.getByText("Casey Volunteer", { exact: true })).toBeVisible();
    await page.getByRole("button", { name: "Approve", exact: true }).click();
    await expect(page.getByText("Volunteer approved for match offers.")).toBeVisible();
    await expect(page.getByRole("button", { name: "Revoke approval" })).toBeVisible();

    await page.getByRole("tab", { name: /Player Pool & Sub List/i }).click();
    await expect(page.getByText("Player Pool (2)")).toBeVisible();

    // 5. Organizer navigates directly back to Day 1 and sends a 1-to-1 Match offer to Casey.
    await page.getByRole("tab", { name: /League Days/ }).click();
    await page
      .getByRole("link", { name: /Lineup & Availability/i })
      .first()
      .click();
    await page.getByRole("button", { name: "Find Sub" }).click();
    const subDialog = page.getByRole("dialog", { name: "Fill Spot with Sub" });
    await expect(subDialog).toBeVisible();
    await expect(subDialog.getByRole("tab", { name: "Sub List (1)" })).toBeVisible();
    await subDialog.getByRole("radio", { name: /Casey Volunteer/ }).click();
    await subDialog
      .getByRole("radio", { name: /Send 1-to-1 Accept \/ Decline invite link/ })
      .click();
    await subDialog.getByRole("button", { name: "Send 1-to-1 Invite" }).click();
    await expect(subDialog).toBeHidden();
    await expect(page.getByText(/Sent 1-to-1 Sub invite to Casey Volunteer/)).toBeVisible();

    // 6. Casey receives the in-app Match offer in Inbox and accepts it.
    await casey.reload();
    await expect(casey.getByRole("link", { name: "Inbox (1)" })).toBeVisible();
    await casey.getByRole("link", { name: "Inbox (1)" }).click();
    await expect(casey.getByText("Sub offer for Casey Volunteer")).toBeVisible();
    await expect(casey.getByText(/Blake Regular/)).toBeVisible();
    await assertNoHorizontalOverflow(casey, "Match offer inbox");
    await casey.getByRole("button", { name: "Accept", exact: true }).click();
    await expect(casey.getByText("No pending Match offers.")).toBeVisible();

    await casey.getByRole("link", { name: "Home", exact: true }).click();
    await expect(casey.getByRole("heading", { name: "Upcoming matches" })).toBeVisible();
    await expect(casey.getByText(/Summer Sub Series · Substitute/)).toBeVisible();

    await page.reload();
    await expect(page.getByText(/slot needs a Sub after dropout/)).toHaveCount(0);
    await expect(page.getByText("Casey Volunteer [Sub]")).toBeVisible();
    await expect(page.getByText("Sub-filled")).toBeVisible();

    // 7. Second League: Casey joins the regular roster AND volunteers for the Sub List,
    // preserving regular roster assignment through approval and clean Sub List withdrawal.
    const danaEmail = "dana-sublist@example.org";
    const eliEmail = "eli-sublist@example.org";
    await page.getByRole("link", { name: "New League", exact: true }).click();
    await page.getByLabel("League name").fill("Cedar Creek Singles");
    await page.getByRole("radio", { name: "Singles", exact: true }).click();
    await page.getByRole("radio", { name: "Pool", exact: true }).click();
    await page.getByLabel("Default venue").fill("Cedar Creek Courts");
    await page.getByRole("button", { name: "Create League" }).click();
    await expect(page.getByRole("heading", { name: "Cedar Creek Singles" })).toBeVisible();

    await page.getByRole("link", { name: "Players & Sub List", exact: true }).click();
    await page.getByRole("button", { name: "Bulk import" }).click();
    const import2Dialog = page.getByRole("dialog", { name: "Bulk import Players" });
    await import2Dialog
      .getByRole("textbox")
      .fill(
        [
          "Name, Email, Phone, Skill",
          `Dana Regular, ${danaEmail}, 555-302-0001, 4.0`,
          `Eli Regular, ${eliEmail}, 555-302-0002, 4.0`,
        ].join("\n"),
      );
    await import2Dialog.getByRole("button", { name: "Preview rows" }).click();
    await expect(import2Dialog.getByText("2 ready")).toBeVisible();
    await import2Dialog.getByRole("button", { name: "Import 2 Players" }).click();
    await expect(import2Dialog).toBeHidden();

    await page.getByRole("link", { name: "Seasons", exact: true }).click();
    await page.getByRole("button", { name: "Create first Season" }).click();
    const season2Dialog = page.getByRole("dialog", { name: "New Season" });
    await season2Dialog.getByLabel("Season name").fill("Autumn Sub Series");
    await season2Dialog.getByRole("button", { name: "Create Season" }).click();
    await expect(page.getByRole("heading", { name: "Autumn Sub Series" })).toBeVisible();

    await page.getByRole("tab", { name: /Player Pool & Sub List/i }).click();
    await page.getByRole("button", { name: /Enroll all \(2\)/ }).click();
    await expect(page.getByText("Player Pool (2)")).toBeVisible();

    await configureSeasonRecruitment(page, { schedule: "Friday evenings", capacity: "4" });

    // Casey joins Cedar Creek's regular roster AND volunteers for its Sub List.
    await casey.getByRole("link", { name: "Find leagues" }).click();
    await casey.getByLabel("Location").fill("Cedar Creek");
    await expect(casey.getByText("Cedar Creek Singles", { exact: true }).first()).toBeVisible();
    await casey.getByRole("button", { name: "Join league", exact: true }).click();
    await expect(casey.getByRole("button", { name: "Leave league" })).toBeVisible();
    await casey.getByRole("button", { name: "Join Sub List", exact: true }).click();
    await expect(casey.getByText("Pending approval", { exact: true })).toBeVisible();
    await expect(casey.getByRole("button", { name: "Leave league" })).toBeVisible();

    // Publish Cedar Creek Day 1 (Dana vs Eli; Casey is idle regular) and have Dana drop out.
    await page.reload();
    await page.getByRole("tab", { name: /Player Pool & Sub List/i }).click();
    await expect(page.getByText("Player Pool (3)")).toBeVisible();
    await expect(page.getByText("Casey Volunteer", { exact: true })).toBeVisible();

    await publishLineupAndOpenSubSlot(page, browser, request, [danaEmail, eliEmail]);

    // While pending approval, Casey is NOT offered in Sub List or Idle Regular.
    await page.reload();
    await expect(page.getByText(/1 slot needs a Sub after dropout/)).toBeVisible();
    await page.getByRole("button", { name: "Find Sub" }).click();
    const s2Blocked = page.getByRole("dialog", { name: "Fill Spot with Sub" });
    await expect(s2Blocked.getByRole("tab", { name: "Sub List (0)" })).toBeVisible();
    await expect(s2Blocked.getByRole("tab", { name: "Idle Regular (0)" })).toBeVisible();
    await s2Blocked.getByRole("button", { name: "Cancel" }).click();

    // Organizer approves Casey; Player Pool (3) still preserves Casey's regular spot.
    await page.getByRole("link", { name: "Back to Autumn Sub Series" }).click();
    await page.getByRole("tab", { name: "Recruitment" }).click();
    const volunteerRow = page
      .locator("li")
      .filter({ hasText: "Casey Volunteer" })
      .filter({ has: page.getByRole("button", { name: "Approve", exact: true }) });
    await expect(volunteerRow).toBeVisible();
    await volunteerRow.getByRole("button", { name: "Approve", exact: true }).click();
    await expect(page.getByText("Volunteer approved for match offers.")).toBeVisible();

    await page.getByRole("tab", { name: /Player Pool & Sub List/i }).click();
    await expect(page.getByText("Player Pool (3)")).toBeVisible();
    await expect(page.getByText("Casey Volunteer", { exact: true })).toBeVisible();

    // Organizer sends a 1-to-1 Match offer to Casey for Cedar Creek Singles.
    await page.getByRole("tab", { name: /League Days/ }).click();
    await page
      .getByRole("link", { name: /Lineup & Availability/i })
      .first()
      .click();
    await page.getByRole("button", { name: "Find Sub" }).click();
    const s2SubDialog = page.getByRole("dialog", { name: "Fill Spot with Sub" });
    await expect(s2SubDialog.getByRole("tab", { name: "Sub List (1)" })).toBeVisible();
    await s2SubDialog.getByRole("radio", { name: /Casey Volunteer/ }).click();
    await s2SubDialog
      .getByRole("radio", { name: /Send 1-to-1 Accept \/ Decline invite link/ })
      .click();
    await s2SubDialog.getByRole("button", { name: "Send 1-to-1 Invite" }).click();
    await expect(s2SubDialog).toBeHidden();

    // Casey sees the Match offer in Inbox, then withdraws from Cedar Creek's Sub List.
    await casey.reload();
    await expect(casey.getByRole("link", { name: "Inbox (1)" })).toBeVisible();
    await casey.getByRole("link", { name: "Inbox (1)" }).click();
    await expect(casey.getByText("Sub offer for Casey Volunteer")).toBeVisible();
    const autumnSubRow = casey.locator("li").filter({ hasText: "Autumn Sub Series" });
    await autumnSubRow.getByRole("button", { name: /Leave Sub List/ }).click();
    await expect(casey.getByText("You left the Sub List.")).toBeVisible();
    await expect(autumnSubRow.getByText("Withdrawn", { exact: true })).toBeVisible();
    await expect(casey.getByText("No pending Match offers.")).toBeVisible();

    // Casey's regular Cedar Creek roster assignment is still preserved on Home and for the organizer.
    await casey.getByRole("link", { name: "Home", exact: true }).click();
    await expect(casey.getByRole("heading", { name: "My leagues" })).toBeVisible();
    await expect(casey.getByText("Cedar Creek Singles · Autumn Sub Series")).toBeVisible();

    await page.reload();
    await expect(page.getByRole("button", { name: "Find Sub" })).toBeVisible();
    await page.getByRole("button", { name: "Find Sub" }).click();
    const s2AfterWithdraw = page.getByRole("dialog", { name: "Fill Spot with Sub" });
    await expect(s2AfterWithdraw.getByRole("tab", { name: "Sub List (0)" })).toBeVisible();
    await expect(s2AfterWithdraw.getByRole("tab", { name: "Idle Regular (0)" })).toBeVisible();
    await s2AfterWithdraw.getByRole("button", { name: "Cancel" }).click();
  } finally {
    await casey.close();
  }
});
