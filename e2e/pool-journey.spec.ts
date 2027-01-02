import { expect, test } from "@playwright/test";
import {
  clearCapturedNotifications,
  extractNotificationPath,
  getCapturedNotifications,
  signUpOrganizer,
} from "./helpers.ts";

test.describe("Pool League full end-to-end journey", () => {
  test("Organizer creates Pool League & Season, imports Players, collects Availability, publishes Auto-suggest Lineup, handles dropout & 1-to-1 Sub invite, and Player score updates Standings", async ({
    browser,
    page,
    request,
  }) => {
    await clearCapturedNotifications(request);

    // Confirm E2E notification capture endpoint rejects unauthenticated requests with 404.
    const unauthRes = await request.get("/api/test/notifications");
    expect(unauthRes.status()).toBe(404);

    // 1. Organizer signs up
    const organizerEmail = "pool-organizer@example.com";
    await signUpOrganizer(page, {
      name: "Pat Organizer",
      email: organizerEmail,
      password: "tennis-league-password",
    });
    await expect(page.getByText("No Leagues yet")).toBeVisible();

    // 2. Creates a Pool Doubles League
    await page.getByRole("link", { name: "Create your first League" }).click();
    await expect(page.getByRole("heading", { name: "Create a League" })).toBeVisible();

    await page.getByLabel("League name").fill("Tuesday Pool Doubles");
    await page.getByRole("radio", { name: "Doubles" }).click();
    await page.getByRole("radio", { name: "Pool" }).click();
    await page.getByLabel("Default venue").fill("Oakridge Tennis Center");
    await page.getByRole("button", { name: "Create League" }).click();

    await expect(page.getByRole("heading", { name: "Tuesday Pool Doubles" })).toBeVisible();

    // 3. Bulk-imports 4 regular Players and adds 1 Sub List Player
    await page.getByRole("link", { name: "Players & Sub List", exact: true }).click();
    await expect(page.getByRole("heading", { name: /Players & Sub List/i })).toBeVisible();

    await page.getByRole("button", { name: "Bulk import" }).click();
    const importDialog = page.getByRole("dialog", { name: "Bulk import Players" });
    await expect(importDialog).toBeVisible();

    const csvRows = [
      "Name, Email, Phone, Skill",
      "Alice Mercer, alice.pool@example.com, 555-201-0001, 4.0",
      "Bob Carter, bob.pool@example.com, 555-201-0002, 4.0",
      "Cara Diaz, cara.pool@example.com, 555-201-0003, 3.5",
      "Dan Evans, dan.pool@example.com, 555-201-0004, 3.5",
    ].join("\n");
    await importDialog.getByRole("textbox").fill(csvRows);
    await importDialog.getByRole("button", { name: "Preview rows" }).click();
    await expect(importDialog.getByText("4 ready")).toBeVisible();
    await importDialog.getByRole("button", { name: "Import 4 Players" }).click();
    await expect(importDialog).toBeHidden();
    await expect(page.getByRole("button", { name: "Actions for Alice Mercer" })).toBeVisible();

    await page.getByRole("tab", { name: /Sub List/i }).click();
    await page.getByRole("button", { name: "Add Player" }).click();
    const addDialog = page.getByRole("dialog", { name: "Add Player" });
    await expect(addDialog).toBeVisible();
    await addDialog.getByLabel("Name").fill("Sam Sub");
    await addDialog.getByLabel("Email").fill("sam.sub@example.com");
    await addDialog.getByLabel("Skill label (optional)").fill("4.0");
    await addDialog.getByRole("button", { name: "Add Player" }).click();
    await expect(addDialog).toBeHidden();
    await expect(page.getByRole("button", { name: "Actions for Sam Sub" })).toBeVisible();

    // 4. Creates a Season with recurring League Days and captures read-only Season path
    await page.getByRole("link", { name: "Seasons", exact: true }).click();
    await page.getByRole("button", { name: "Create first Season" }).click();
    const seasonDialog = page.getByRole("dialog", { name: "New Season" });
    await expect(seasonDialog).toBeVisible();
    await seasonDialog.getByLabel("Season name").fill("Spring Pool 2026");
    await seasonDialog.getByRole("button", { name: "Create Season" }).click();
    await expect(seasonDialog).toBeHidden();

    await expect(page.getByRole("heading", { name: "Spring Pool 2026" })).toBeVisible();
    const sharePathText = await page.getByText(/^\/s\/[A-Za-z0-9_-]+$/).textContent();
    expect(sharePathText).toBeTruthy();
    const seasonSharePath = sharePathText!.trim();

    // Enroll all 4 regular Players in the Player Pool and confirm Sam Sub is in the Season Sub List
    await page.getByRole("tab", { name: /Player Pool & Sub List/i }).click();
    await page.getByRole("button", { name: /Enroll all \(4\)/ }).click();
    await expect(page.getByText("Player Pool (4)")).toBeVisible();
    await expect(page.getByText("Sub List (1)")).toBeVisible();
    await expect(page.getByText("Sam Sub")).toBeVisible();

    // 5. Open League Day 1 Lineup & Availability workspace and send Availability asks
    await page.getByRole("tab", { name: /League Days/i }).click();
    await page
      .getByRole("link", { name: /Lineup & Availability/i })
      .first()
      .click();
    await expect(page.getByRole("heading", { name: "Availability Roster" })).toBeVisible();

    await page.getByRole("button", { name: "Send ask now" }).click();
    await expect(page.getByText(/Availability ask: 4 Players targeted/)).toBeVisible();

    const askMessages = await getCapturedNotifications(request, { type: "availability_ask" });
    const emailAsks = askMessages.filter((m) => m.channel === "email");
    expect(emailAsks).toHaveLength(4);
    expect(askMessages.some((m) => m.to === "sam.sub@example.com")).toBe(false);

    const playerMagicLinks = new Map<string, string>();
    for (const msg of emailAsks) {
      playerMagicLinks.set(msg.to, extractNotificationPath(msg, "/p/"));
    }

    // 6. All 4 Players respond "Yes" via their personal magic links in an accountless browser context
    const playerContext = await browser.newContext();
    try {
      for (const email of [
        "alice.pool@example.com",
        "bob.pool@example.com",
        "cara.pool@example.com",
        "dan.pool@example.com",
      ]) {
        const magicPath = playerMagicLinks.get(email);
        expect(magicPath).toBeTruthy();
        const playerPage = await playerContext.newPage();
        await playerPage.goto(magicPath!);
        await playerPage.getByRole("button", { name: "Yes" }).first().click();
        await expect(playerPage.getByText(/Saved Yes for/)).toBeVisible();
        await playerPage.close();
      }
    } finally {
      await playerContext.close();
    }

    // 7. Organizer refreshes, runs Auto-suggest, and publishes the Lineup
    await page.reload();
    await expect(page.getByText("4 regular Players")).toBeVisible();
    await page.getByRole("button", { name: "Auto-suggest" }).click();
    await expect(page.getByText(/Auto-suggest populated a draft Lineup/)).toBeVisible();

    await page.getByRole("button", { name: "Publish Lineup" }).click();
    const publishDialog = page.getByRole("dialog", { name: /Publish Lineup for/ });
    await expect(publishDialog).toBeVisible();
    await publishDialog.getByRole("button", { name: "Publish & Notify" }).click();
    await expect(publishDialog).toBeHidden();
    await expect(page.getByText(/Lineup published: 4 scheduled Players notified/)).toBeVisible();

    // 8. Alice drops out via her personal magic link, triggering Needs Sub + organizer alert
    const aliceContext = await browser.newContext();
    try {
      const alicePage = await aliceContext.newPage();
      await alicePage.goto(playerMagicLinks.get("alice.pool@example.com")!);
      await expect(alicePage.getByText("Your Published Lineup")).toBeVisible();
      await alicePage.getByRole("button", { name: "No" }).first().click();
      await expect(
        alicePage.getByText(/Your published Lineup slot has been marked Needs Sub/),
      ).toBeVisible();
      await alicePage.close();
    } finally {
      await aliceContext.close();
    }

    const dropoutAlerts = await getCapturedNotifications(request, {
      to: organizerEmail,
      type: "dropout_alert",
    });
    expect(dropoutAlerts.length).toBeGreaterThanOrEqual(1);

    // 9. Organizer reloads, sees Needs Sub alert, and sends a 1-to-1 invite to Sam Sub
    await page.reload();
    await expect(page.getByText(/1 slot needs a Sub after dropout/)).toBeVisible();
    await page.getByRole("button", { name: "Find Sub" }).click();

    const subDialog = page.getByRole("dialog", { name: "Fill Spot with Sub" });
    await expect(subDialog).toBeVisible();
    await subDialog.getByRole("radio", { name: /Sam Sub/ }).click();
    await subDialog
      .getByRole("radio", { name: /Send 1-to-1 Accept \/ Decline invite link/ })
      .click();
    await subDialog.getByRole("button", { name: "Send 1-to-1 Invite" }).click();
    await expect(subDialog).toBeHidden();
    await expect(page.getByText(/Sent 1-to-1 Sub invite to Sam Sub/)).toBeVisible();

    // 10. Sam Sub accepts the 1-to-1 invite via /sub/<token>
    const subInvites = await getCapturedNotifications(request, {
      to: "sam.sub@example.com",
      type: "sub_invite",
    });
    expect(subInvites).toHaveLength(1);
    const subInvite = subInvites[0];
    if (!subInvite) {
      throw new Error("Expected sub_invite notification");
    }
    const subPath = extractNotificationPath(subInvite, "/sub/");

    const subContext = await browser.newContext();
    try {
      const subPage = await subContext.newPage();
      await subPage.goto(subPath);
      await expect(subPage.getByRole("heading", { name: "Hi, Sam Sub" })).toBeVisible();
      await subPage.getByRole("button", { name: "Accept Sub Spot" }).click();
      await expect(
        subPage.getByRole("heading", { name: /You're in as Sub, Sam Sub/ }),
      ).toBeVisible();
      await subPage.close();
    } finally {
      await subContext.close();
    }

    // 11. Bob opens his personal magic link, sees Sam Sub filled in, and enters a Match score
    const bobContext = await browser.newContext();
    try {
      const bobPage = await bobContext.newPage();
      await bobPage.goto(playerMagicLinks.get("bob.pool@example.com")!);
      await expect(bobPage.getByText("Your Published Lineup")).toBeVisible();
      await expect(bobPage.getByText(/Sam Sub/).first()).toBeVisible();

      await bobPage.getByRole("button", { name: "Enter score" }).first().click();
      const scoreDialog = bobPage.getByRole("dialog", { name: "Record Match Score" });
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
      await expect(
        bobPage.getByText("Match score saved and Season standings updated."),
      ).toBeVisible();

      // Personal Season standings updated
      await expect(
        bobPage.getByRole("heading", { name: "Spring Pool 2026 Standings" }),
      ).toBeVisible();
      await expect(bobPage.getByText("6-3, 6-4").first()).toBeVisible();
      await expect(bobPage.getByText("1 Match scored")).toBeVisible();
      await bobPage.close();
    } finally {
      await bobContext.close();
    }

    // 12. Read-only Season link shows published Lineup, score, and updated Standings with zero PII
    const publicContext = await browser.newContext();
    try {
      const publicPage = await publicContext.newPage();
      await publicPage.goto(seasonSharePath);
      await expect(publicPage.getByRole("heading", { name: "Spring Pool 2026" })).toBeVisible();
      await expect(publicPage.getByRole("heading", { name: "Season Standings" })).toBeVisible();
      await expect(publicPage.getByText("6-3, 6-4").first()).toBeVisible();
      await expect(publicPage.getByText("1 Match scored")).toBeVisible();
      await expect(publicPage.getByText("Bob Carter").first()).toBeVisible();

      const bodyText = await publicPage.evaluate(() => document.body.innerText);
      expect(bodyText).not.toContain("@example.com");
      await publicPage.close();
    } finally {
      await publicContext.close();
    }
  });
});
