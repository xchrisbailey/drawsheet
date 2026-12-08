import { expect, test } from "@playwright/test";
import {
  addDaysIso,
  clearCapturedNotifications,
  extractNotificationPath,
  getCapturedNotifications,
  signUpOrganizer,
} from "./helpers.ts";

test.describe("Team League full end-to-end journey", () => {
  test("Organizer creates Team League, sets up Teams & round-robin schedule, collects Availability, publishes Lineup, rainout-reschedules League Day, enters scores, and updates Team Standings", async ({
    browser,
    page,
    request,
  }) => {
    await clearCapturedNotifications(request);

    // 1. Organizer signs up
    await signUpOrganizer(page, {
      name: "Taylor Captain",
      email: "team-organizer@example.com",
      password: "tennis-league-password",
    });

    // 2. Creates a Doubles Team League with 2 Lines per Team Match
    await page.getByRole("link", { name: "Create your first League" }).click();
    await page.getByLabel("League name").fill("Thursday Team Doubles");
    await page.getByRole("radio", { name: "Doubles" }).click();
    await page.getByRole("radio", { name: "Team", exact: true }).click();
    await page.getByRole("textbox", { name: "Lines per Team Match" }).fill("2");
    await page.getByRole("radio", { name: "Team Match wins" }).click();
    await page.getByLabel("Default venue").fill("Pinehurst Club");
    await page.getByRole("button", { name: "Create League" }).click();

    await expect(page.getByRole("heading", { name: "Thursday Team Doubles" })).toBeVisible();

    // 3. Bulk-imports 4 regular Players (2 per Team)
    await page.getByRole("link", { name: "Players & Sub List", exact: true }).click();
    await page.getByRole("button", { name: "Bulk import" }).click();
    const importDialog = page.getByRole("dialog", { name: "Bulk import Players" });
    await importDialog
      .getByRole("textbox")
      .fill(
        [
          "Name, Email, Phone, Skill",
          "Nina Ace, nina.team@example.com, 555-301-0001, 4.0",
          "Owen Ace, owen.team@example.com, 555-301-0002, 4.0",
          "Maya Net, maya.team@example.com, 555-301-0003, 4.0",
          "Liam Net, liam.team@example.com, 555-301-0004, 4.0",
        ].join("\n"),
      );
    await importDialog.getByRole("button", { name: "Preview rows" }).click();
    await expect(importDialog.getByText("4 ready")).toBeVisible();
    await importDialog.getByRole("button", { name: "Import 4 Players" }).click();
    await expect(importDialog).toBeHidden();

    // 4. Creates a Season with recurring League Days and records read-only Season link
    await page.getByRole("link", { name: "Seasons", exact: true }).click();
    await page.getByRole("button", { name: "Create first Season" }).click();
    const seasonDialog = page.getByRole("dialog", { name: "New Season" });
    await seasonDialog.getByLabel("Season name").fill("Summer Team 2026");
    await seasonDialog.getByRole("button", { name: "Create Season" }).click();
    await expect(seasonDialog).toBeHidden();

    await expect(page.getByRole("heading", { name: "Summer Team 2026" })).toBeVisible();
    const sharePathText = await page.getByText(/^\/s\/[A-Za-z0-9_-]+$/).textContent();
    expect(sharePathText).toBeTruthy();
    const seasonSharePath = sharePathText!.trim();

    // 5. Creates 2 Teams and assigns 2 Players to each
    await page.getByRole("tab", { name: /Teams & Sub List/i }).click();

    await page.getByLabel("New Team name").fill("Baseline Aces");
    await page.getByRole("button", { name: "Add Team" }).click();
    await expect(page.getByRole("heading", { name: "Baseline Aces" })).toBeVisible();

    await page.getByLabel("New Team name").fill("Net Ninjas");
    await page.getByRole("button", { name: "Add Team" }).click();
    await expect(page.getByRole("heading", { name: "Net Ninjas" })).toBeVisible();

    // Assign Nina & Owen to Baseline Aces (2 clicks using the per-team assign button)
    const acesCard = page
      .locator("section")
      .filter({ has: page.getByRole("heading", { name: "Baseline Aces" }) });
    await acesCard.getByRole("button", { name: "Assign" }).click();
    await expect(acesCard.getByText("1 Player")).toBeVisible();
    await acesCard.getByRole("button", { name: "Assign" }).click();
    await expect(acesCard.getByText("2 Players")).toBeVisible();

    // Assign Maya & Liam to Net Ninjas
    const ninjasCard = page
      .locator("section")
      .filter({ has: page.getByRole("heading", { name: "Net Ninjas" }) });
    await ninjasCard.getByRole("button", { name: "Assign" }).click();
    await expect(ninjasCard.getByText("1 Player")).toBeVisible();
    await ninjasCard.getByRole("button", { name: "Assign" }).click();
    await expect(ninjasCard.getByText("2 Players")).toBeVisible();

    // 6. Generates round-robin Team Match schedule
    await page.getByRole("tab", { name: /Team Matches/i }).click();
    await page.getByRole("button", { name: "Generate round-robin" }).click();
    await expect(page.getByText(/Round-robin Team Match schedule generated\./)).toBeVisible();
    await expect(page.getByText("Baseline Aces").first()).toBeVisible();
    await expect(page.getByText("Net Ninjas").first()).toBeVisible();

    // 7. Opens League Day 1, sends Availability ask, and Players respond Yes via magic links
    await page.getByRole("tab", { name: /League Days/i }).click();
    await page
      .getByRole("link", { name: /Lineup & Availability/i })
      .first()
      .click();
    await expect(page.getByRole("heading", { name: "Team Match Lineups" })).toBeVisible();

    await page.getByRole("button", { name: "Send ask now" }).click();
    await expect(page.getByText(/Availability ask: 4 Players targeted/)).toBeVisible();

    const askMessages = await getCapturedNotifications(request, { type: "availability_ask" });
    const emailAsks = askMessages.filter((m) => m.channel === "email");
    expect(emailAsks).toHaveLength(4);
    const playerMagicLinks = new Map<string, string>();
    for (const msg of emailAsks) {
      playerMagicLinks.set(msg.to, extractNotificationPath(msg, "/p/"));
    }

    const playerContext = await browser.newContext();
    try {
      for (const email of [
        "nina.team@example.com",
        "owen.team@example.com",
        "maya.team@example.com",
        "liam.team@example.com",
      ]) {
        const pPage = await playerContext.newPage();
        await pPage.goto(playerMagicLinks.get(email)!);
        await pPage.getByRole("button", { name: "Yes" }).first().click();
        await expect(pPage.getByText(/Saved Yes for/)).toBeVisible();
        await pPage.close();
      }
    } finally {
      await playerContext.close();
    }

    // 8. Organizer reloads, runs Auto-suggest (fills Line 1 for 2v2 Doubles), and publishes Lineup
    await page.reload();
    await page.getByRole("button", { name: "Auto-suggest" }).click();
    await expect(page.getByText(/Auto-suggest populated a draft Lineup/)).toBeVisible();

    await page.getByRole("button", { name: "Publish Lineup" }).click();
    const publishDialog = page.getByRole("dialog", { name: /Publish Lineup for/ });
    await publishDialog.getByRole("button", { name: "Publish & Notify" }).click();
    await expect(publishDialog).toBeHidden();
    await expect(page.getByText(/Lineup published: \d+ scheduled/)).toBeVisible();

    // 9. Rainout Reschedule the League Day (+1 day, indoor backup venue)
    await clearCapturedNotifications(request);
    await page.getByRole("button", { name: /Rainout \/ Reschedule/ }).click();
    const rainoutDialog = page.getByRole("dialog", { name: "Rainout & Reschedule" });
    await expect(rainoutDialog).toBeVisible();
    await rainoutDialog.getByRole("radio", { name: "Reschedule" }).click();

    const dateInput = rainoutDialog.getByLabel("New date");
    const currentDate = await dateInput.inputValue();
    const nextDate = addDaysIso(currentDate, 1);
    await dateInput.fill(nextDate);
    await rainoutDialog.getByLabel("Venue").fill("Pinehurst Indoor Bubble");
    await rainoutDialog.getByLabel("Notes (optional)").fill("Moved indoors due to rainout");
    await rainoutDialog.getByRole("button", { name: "Reschedule & Notify" }).click();
    await expect(rainoutDialog).toBeHidden();

    await expect(page.getByText(/Rescheduled League Day to/)).toBeVisible();
    await expect(page.getByText(/Pinehurst Indoor Bubble/).first()).toBeVisible();

    const rescheduleNotices = await getCapturedNotifications(request, {
      type: "league_day_rescheduled",
    });
    expect(rescheduleNotices.length).toBeGreaterThanOrEqual(4);

    // 10. Player submits Line 1 Match score via magic link, and Standings update on both portals
    const ninaContext = await browser.newContext();
    try {
      const ninaPage = await ninaContext.newPage();
      await ninaPage.goto(playerMagicLinks.get("nina.team@example.com")!);
      await expect(ninaPage.getByText(/Rescheduled/).first()).toBeVisible();
      await expect(ninaPage.getByText("Pinehurst Indoor Bubble").first()).toBeVisible();

      await ninaPage.getByRole("button", { name: "Enter score" }).first().click();
      const scoreDialog = ninaPage.getByRole("dialog", { name: "Record Match Score" });
      await expect(scoreDialog).toBeVisible();
      await scoreDialog
        .getByLabel(/^Set 1 .* games$/)
        .first()
        .fill("6");
      await scoreDialog
        .getByLabel(/^Set 1 .* games$/)
        .nth(1)
        .fill("2");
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
        ninaPage.getByText("Match score saved and Season standings updated."),
      ).toBeVisible();
      await expect(
        ninaPage.getByRole("heading", { name: "Summer Team 2026 Standings" }),
      ).toBeVisible();
      await expect(ninaPage.getByText("1 Line scored")).toBeVisible();
      await ninaPage.close();
    } finally {
      await ninaContext.close();
    }

    // 11. Read-only Season link reflects rescheduled League Day, score, and Team Standings
    const publicContext = await browser.newContext();
    try {
      const publicPage = await publicContext.newPage();
      await publicPage.goto(seasonSharePath);
      await expect(publicPage.getByRole("heading", { name: "Summer Team 2026" })).toBeVisible();
      await expect(publicPage.getByRole("heading", { name: "Season Standings" })).toBeVisible();
      await expect(publicPage.getByText("1 Line scored")).toBeVisible();
      await expect(publicPage.getByText("6-2, 6-4").first()).toBeVisible();
      await expect(publicPage.getByText(/Rescheduled/).first()).toBeVisible();
      await expect(publicPage.getByText("Pinehurst Indoor Bubble").first()).toBeVisible();

      const bodyText = await publicPage.evaluate(() => document.body.innerText);
      expect(bodyText).not.toContain("@example.com");
      await publicPage.close();
    } finally {
      await publicContext.close();
    }
  });
});
