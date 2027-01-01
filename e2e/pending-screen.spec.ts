import { expect, test } from "@playwright/test";
import { signUpOrganizer } from "./helpers.ts";

test.describe("Route pending state", () => {
  test("shows a pending screen instead of a blank page while a route loads", async ({ page }) => {
    await signUpOrganizer(page, {
      name: "Pending Organizer",
      email: "pending-organizer@example.com",
      password: "tennis-league-password",
    });

    // Sign out so signing back in transitions from the sign-in layout to the organizer shell.
    await page.getByRole("button", { name: /Organizer menu for Pending Organizer/ }).click();
    await page.getByRole("menuitem", { name: "Sign out" }).click();
    await expect(page.getByRole("heading", { name: "Organizer sign in" })).toBeVisible();

    // Hold server function responses so the route load stays pending long enough to observe.
    await page.route("**/_serverFn/**", async (route) => {
      await new Promise<void>((resolve) => {
        setTimeout(resolve, 400);
      });
      await route.continue();
    });

    await page.getByLabel("Email").fill("pending-organizer@example.com");
    await page.getByLabel("Password", { exact: true }).fill("tennis-league-password");
    await page.getByRole("button", { name: "Sign in" }).click();

    const pending = page.getByRole("status");
    await expect(pending).toBeVisible();
    await expect(pending).toContainText("Loading…");
    const bodyText = await page.evaluate(() => (document.body?.innerText ?? "").trim());
    expect(bodyText.length).toBeGreaterThan(0);

    await expect(page.getByRole("heading", { name: "Leagues", exact: true })).toBeVisible();
    await page.unroute("**/_serverFn/**");
  });
});
