import { expect, test } from "@playwright/test";
import {
  assertNoHorizontalOverflow,
  clearCapturedNotifications,
  extractNotificationPath,
  getCapturedNotifications,
  signUpOrganizer,
} from "./helpers.ts";

test.describe("Bedrock UI polish, break-ui worst case, dark mode, and keyboard navigation", () => {
  test("survives worst-case data, 320px mobile & 1280px desktop viewports, light/dark schemes, and keyboard focus navigation", async ({
    browser,
    page,
    request,
  }) => {
    await clearCapturedNotifications(request);

    const externalFontRequests: Array<string> = [];
    const selfHostedFontStatuses = new Map<string, number>();
    page.on("request", (req) => {
      if (req.url().includes("katagami.kevinliu.studio")) {
        externalFontRequests.push(req.url());
      }
    });
    page.on("response", (res) => {
      const { pathname } = new URL(res.url());
      if (pathname.startsWith("/fonts/katagami/")) {
        selfHostedFontStatuses.set(pathname, res.status());
      }
    });

    // 1. Auth screen at 320px mobile & keyboard focus test
    await page.setViewportSize({ width: 320, height: 640 });
    await page.goto("/sign-in");
    await page.evaluate(() => document.fonts.ready);
    expect(externalFontRequests).toHaveLength(0);
    expect(selfHostedFontStatuses.get("/fonts/katagami/KatagamiSans.woff2")).toBe(200);
    const katagamiSansLoaded = await page.evaluate(() =>
      [...document.fonts].some(
        (font) => font.family.replaceAll('"', "") === "Katagami Sans" && font.status === "loaded",
      ),
    );
    expect(katagamiSansLoaded).toBe(true);

    const monoResponse = await request.get("/fonts/katagami/KatagamiMono.woff2");
    expect(monoResponse.status()).toBe(200);
    expect(monoResponse.headers()["content-type"]).toMatch(/woff2/);
    expect((await monoResponse.body()).byteLength).toBeGreaterThan(0);

    await assertNoHorizontalOverflow(page, "sign-in @320px");

    // Verify ThemeSwitcher keyboard Tab focus ring -> Enter open -> Escape -> focus return + Light/Dark switch
    const themeTrigger = page.getByRole("button", { name: "Theme" });
    await page.keyboard.press("Tab"); // Drawsheet logo link
    await page.keyboard.press("Tab"); // Theme button
    await expect(themeTrigger).toBeFocused();
    const triggerFocusOutline = await themeTrigger.evaluate(
      (el) => getComputedStyle(el).outlineStyle,
    );
    expect(triggerFocusOutline).not.toBe("none");

    await page.keyboard.press("Enter");
    await expect(page.getByRole("menu")).toBeVisible();
    await page.keyboard.press("Escape");
    await expect(page.getByRole("menu")).toBeHidden();
    await expect(themeTrigger).toBeFocused();

    // Switch to Dark mode and verify background token swaps
    await themeTrigger.click();
    await expect(page.getByRole("menu")).toBeVisible();
    await page.getByRole("menuitemradio", { name: "Dark" }).click();
    await expect(page.locator("html")).toHaveAttribute("data-color-scheme", "dark");
    const darkBg = await page.evaluate(() => getComputedStyle(document.body).backgroundColor);

    await page.getByRole("menuitemradio", { name: "Light" }).click();
    await page.keyboard.press("Escape");
    await expect(page.getByRole("menu")).toBeHidden();
    await expect(page.locator("html")).toHaveAttribute("data-color-scheme", "light");
    const lightBg = await page.evaluate(() => getComputedStyle(document.body).backgroundColor);
    expect(darkBg).not.toBe(lightBg);

    // 2. Sign up with emoji-leading name (verifies grapheme-safe initial avatar)
    await signUpOrganizer(page, {
      name: "🦊 Fox",
      email: "polish-organizer@example.com",
      password: "tennis-league-password",
    });
    await assertNoHorizontalOverflow(page, "organizer empty home @320px");
    await expect(page.getByRole("button", { name: /Organizer menu for 🦊 Fox/ })).toContainText(
      "🦊",
    );

    // 3. Create League with long realistic name & venue; check SegmentedControl keyboard arrows
    await page.getByRole("link", { name: "Create your first League" }).click();
    await assertNoHorizontalOverflow(page, "new league form @320px");

    await page
      .getByLabel("League name")
      .fill("Northshore Championship Recreation Singles & Doubles League");
    const singlesRadio = page.getByRole("radio", { name: "Singles" });
    const doublesRadio = page.getByRole("radio", { name: "Doubles" });
    await singlesRadio.focus();
    await page.keyboard.press("ArrowRight");
    await expect(doublesRadio).toHaveAttribute("aria-checked", "true");

    await page.getByRole("radio", { name: "Pool" }).click();
    await page
      .getByLabel("Default venue")
      .fill("Oberhauser-Wettstein Municipal Racquet & Sports Complex");
    await page.getByRole("button", { name: "Create League" }).click();
    await expect(
      page.getByRole("heading", {
        name: "Northshore Championship Recreation Singles & Doubles League",
      }),
    ).toBeVisible();
    await assertNoHorizontalOverflow(page, "league overview @320px");

    // 4. Bulk import worst-case Players (long hyphenated/diacritic names, unbreakable email, 1-letter name, 24 total rows)
    await page.getByRole("link", { name: "Players & Sub List", exact: true }).click();
    await page.getByRole("button", { name: "Bulk import" }).click();
    const importDialog = page.getByRole("dialog", { name: "Bulk import Players" });

    const worstCaseLines = [
      "Name, Email, Phone, Skill",
      "Aleksandra Wiśniewska-Kowalczyk, bartholomew.fitzgerald@northwind-industries-holdings.example.com, 555-401-0001, 4.5+",
      "Christopher Alexander Montgomery III, chris.montgomery+league-updates@example.com, 555-401-0002, Intermediate",
      "Đặng Thị Ngọc Hân, dang.han@sub.department.region.example.test, 555-401-0003, 4.0",
      "J, a@b.test, , 3.0",
    ];
    for (let i = 5; i <= 24; i += 1) {
      worstCaseLines.push(`Player ${i}, player${i}.polish@example.com, , 3.5`);
    }

    await importDialog.getByRole("textbox").fill(worstCaseLines.join("\n"));
    await importDialog.getByRole("button", { name: "Preview rows" }).click();
    await expect(importDialog.getByText("24 ready")).toBeVisible();
    await importDialog.getByRole("button", { name: "Import 24 Players" }).click();
    await expect(importDialog).toBeHidden();

    // Check 320px mobile overflow with long email + long names + 24 items, in both light & dark
    await assertNoHorizontalOverflow(page, "players panel worst-case @320px light");
    await page.getByRole("button", { name: "Theme" }).click();
    await expect(page.getByRole("menu")).toBeVisible();
    await page.getByRole("menuitemradio", { name: "Dark" }).click();
    await page.keyboard.press("Escape");
    await expect(page.getByRole("menu")).toBeHidden();
    await assertNoHorizontalOverflow(page, "players panel worst-case @320px dark");

    // Test Tabs keyboard navigation (ArrowRight) & Dialog Escape close
    const rosterTab = page.getByRole("tab", { name: /Regular Roster/i });
    const subListTab = page.getByRole("tab", { name: /Sub List/i });
    await rosterTab.focus();
    await page.keyboard.press("ArrowRight");
    await expect(subListTab).toHaveAttribute("aria-selected", "true");
    await page.keyboard.press("ArrowLeft");
    await expect(rosterTab).toHaveAttribute("aria-selected", "true");

    await page.getByRole("button", { name: "Add Player" }).click();
    await expect(page.getByRole("dialog", { name: "Add Player" })).toBeVisible();
    await page.keyboard.press("Escape");
    await expect(page.getByRole("dialog", { name: "Add Player" })).toBeHidden();

    // 5. Create Season, enroll 24 Players, check Season tabs & Lineup Workspace at 320px and 1280px
    await page.getByRole("link", { name: "Seasons", exact: true }).click();
    await page.getByRole("button", { name: "Create first Season" }).click();
    const seasonDialog = page.getByRole("dialog", { name: "New Season" });
    await seasonDialog
      .getByLabel("Season name")
      .fill("Autumn Invitational & Championship Season 2026");
    await seasonDialog.getByRole("button", { name: "Create Season" }).click();
    await expect(seasonDialog).toBeHidden();

    const sharePath = (await page.getByText(/^\/s\/[A-Za-z0-9_-]+$/).textContent())!.trim();
    await assertNoHorizontalOverflow(page, "season detail @320px");

    await page.getByRole("tab", { name: /Player Pool & Sub List/i }).click();
    await assertNoHorizontalOverflow(page, "season roster empty @320px");
    await page.getByRole("button", { name: /Enroll all \(24\)/ }).click();
    await expect(page.getByText("Player Pool (24)")).toBeVisible();
    await assertNoHorizontalOverflow(page, "season roster 24 players @320px");

    await page.getByRole("tab", { name: /League Days/i }).click();
    await page
      .getByRole("link", { name: /Lineup & Availability/i })
      .first()
      .click();
    await expect(page.getByRole("heading", { name: "Availability Roster" })).toBeVisible();
    await assertNoHorizontalOverflow(page, "lineup workspace @320px");

    await page.getByRole("button", { name: "Send ask now" }).click();
    await expect(page.getByText(/Availability ask: 24 Players targeted/)).toBeVisible();

    // Desktop 1280px check
    await page.setViewportSize({ width: 1280, height: 800 });
    await assertNoHorizontalOverflow(page, "lineup workspace @1280px");

    // 6. Player portal with worst-case long name at 320px mobile (Yes/Maybe/No fits & keyboard ToggleGroup works)
    const askMessages = (
      await getCapturedNotifications(request, {
        to: "bartholomew.fitzgerald@northwind-industries-holdings.example.com",
        type: "availability_ask",
      })
    ).filter((m) => m.channel === "email");
    expect(askMessages).toHaveLength(1);
    const askMessage = askMessages[0];
    if (!askMessage) {
      throw new Error("Expected availability_ask notification");
    }
    const playerPath = extractNotificationPath(askMessage, "/p/");

    const playerContext = await browser.newContext({
      viewport: { width: 320, height: 640 },
      reducedMotion: "reduce",
    });
    try {
      const pPage = await playerContext.newPage();
      const response = await pPage.goto(playerPath);
      expect(response?.headers()["cache-control"]).toBe("private, no-store");
      expect(response?.headers()["referrer-policy"]).toBe("no-referrer");
      expect(response?.headers()["x-frame-options"]).toBe("DENY");
      expect(response?.headers()["content-security-policy"]).toBe("frame-ancestors 'none'");
      expect(response?.headers()["x-content-type-options"]).toBe("nosniff");
      await expect(
        pPage.getByRole("heading", { name: /Aleksandra Wiśniewska-Kowalczyk/ }),
      ).toBeVisible();
      await assertNoHorizontalOverflow(pPage, "player portal @320px");

      // Keyboard arrow + Space on Availability ToggleGroup
      const yesToggle = pPage.getByRole("button", { name: "Yes" }).first();
      const maybeToggle = pPage.getByRole("button", { name: "Maybe" }).first();
      await yesToggle.focus();
      await pPage.keyboard.press("ArrowRight");
      await expect(maybeToggle).toBeFocused();
      await pPage.keyboard.press(" ");
      await expect(pPage.getByText(/Saved Maybe \(Unconfirmed\)/)).toBeVisible();

      // Check Dark mode on Player portal at 320px
      await pPage.getByRole("button", { name: "Theme" }).click();
      await expect(pPage.getByRole("menu")).toBeVisible();
      await pPage.getByRole("menuitemradio", { name: "Dark" }).click();
      await pPage.keyboard.press("Escape");
      await expect(pPage.getByRole("menu")).toBeHidden();
      await expect(pPage.locator("html")).toHaveAttribute("data-color-scheme", "dark");
      await assertNoHorizontalOverflow(pPage, "player portal @320px dark");

      // Check public read-only Season link at 320px & 1280px
      await pPage.goto(sharePath);
      await assertNoHorizontalOverflow(pPage, "public season @320px");
      await pPage.setViewportSize({ width: 1280, height: 800 });
      await assertNoHorizontalOverflow(pPage, "public season @1280px");
      await pPage.close();
    } finally {
      await playerContext.close();
    }
  });
});
