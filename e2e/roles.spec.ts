import { expect, test } from "@playwright/test";
import { assertNoHorizontalOverflow } from "./helpers.ts";

test("player access requires adult confirmation and organizer access is opt-in", async ({
  page,
}) => {
  await page.setViewportSize({ width: 360, height: 760 });
  await page.goto("/sign-up?role=player");
  await page.getByLabel("Name").fill("Riley");
  await page.getByLabel("Email").fill("riley-player@example.org");
  await page.getByLabel("Password", { exact: true }).fill("player-account-pass");
  const submit = page.getByRole("button", { name: "Create player account" });
  await submit.click();
  await expect(page.getByRole("alert")).toContainText("18");
  await page.getByRole("checkbox").press("Space");
  await submit.click();
  await expect(page).toHaveURL(/\/play/);
  await page.goto("/leagues/new");
  await expect(page).toHaveURL(/\/play/);
  await assertNoHorizontalOverflow(page, "Player home");
  await page.getByRole("button", { name: "Add organizer role" }).click();
  await page.getByRole("link", { name: "Organizer dashboard" }).click();
  await page.getByRole("button", { name: "Organizer menu for Riley" }).click();
  await page.getByRole("menuitem", { name: "Player home" }).click();
  await expect(page).toHaveURL(/\/play/);
  await page.getByRole("button", { name: "Sign out" }).click();
  await expect(page).toHaveURL(/\/sign-in/);
});
