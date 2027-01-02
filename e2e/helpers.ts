import type { APIRequestContext, Page } from "@playwright/test";
import { expect } from "@playwright/test";
import { z } from "zod";
import type { CreateOrganizerInviteInput } from "#/features/auth/organizer-invites.schema.ts";
import { createOrganizerInvite } from "#/features/auth/organizer-invites.server.ts";
import { systemClock } from "#/server/clock.ts";
import { createDb, dbPath, openSqlite } from "#/server/db.ts";

const notificationMessageSchema = z.object({
  id: z.string(),
  to: z.string(),
  channel: z.enum(["email", "sms"]),
  type: z.string(),
  subject: z.string().optional(),
  body: z.string(),
  status: z.enum(["sent", "failed", "opted_out"]),
  links: z
    .array(
      z.object({
        label: z.string(),
        url: z.string(),
      }),
    )
    .optional(),
});

export type CapturedNotification = z.infer<typeof notificationMessageSchema>;

const notificationsResponseSchema = z.object({
  messages: z.array(notificationMessageSchema),
});

export function e2eSecretHeader() {
  const secret = process.env.DRAWSHEET_E2E_TEST_SECRET;
  if (!secret) {
    throw new Error("DRAWSHEET_E2E_TEST_SECRET is not set (see e2e/global-setup.ts)");
  }
  return { "x-e2e-test-secret": secret };
}

export async function getCapturedNotifications(
  request: APIRequestContext,
  filter?: { to?: string; type?: string },
): Promise<Array<CapturedNotification>> {
  const params = new URLSearchParams();
  if (filter?.to) {
    params.set("to", filter.to);
  }
  if (filter?.type) {
    params.set("type", filter.type);
  }
  const query = params.toString();
  const url = query ? `/api/test/notifications?${query}` : "/api/test/notifications";
  const res = await request.get(url, { headers: e2eSecretHeader() });
  expect(res.status()).toBe(200);
  const parsed = notificationsResponseSchema.parse(await res.json());
  return parsed.messages;
}

export async function clearCapturedNotifications(request: APIRequestContext): Promise<void> {
  const res = await request.delete("/api/test/notifications", { headers: e2eSecretHeader() });
  expect(res.status()).toBe(200);
}

export function extractNotificationPath(
  message: CapturedNotification,
  expectedPrefix: "/p/" | "/sub/",
): string {
  const linkUrl = message.links?.[0]?.url;
  if (linkUrl) {
    const parsed = new URL(linkUrl);
    if (parsed.pathname.startsWith(expectedPrefix)) {
      return parsed.pathname;
    }
  }
  const escaped = expectedPrefix.replaceAll("/", String.raw`\/`);
  const match = new RegExp(`(${escaped}[A-Za-z0-9_-]+)`).exec(message.body);
  if (!match?.[1]) {
    throw new Error(
      `Could not extract ${expectedPrefix} path from notification to ${message.to}: ${message.body}`,
    );
  }
  return match[1];
}

export function e2eDataDir(): string {
  const dir = process.env.DRAWSHEET_E2E_DATA_DIR;
  if (!dir) {
    throw new Error("DRAWSHEET_E2E_DATA_DIR is not set (see e2e/global-setup.ts)");
  }
  return dir;
}

export async function mintOrganizerInvite(input: CreateOrganizerInviteInput = {}): Promise<{
  token: string;
  invitePath: string;
  inviteUrl: string;
}> {
  const sqlite = openSqlite(dbPath(e2eDataDir()));
  try {
    const db = createDb(sqlite);
    const created = await createOrganizerInvite(db, systemClock, input, "http://localhost:3100");
    return {
      token: created.token,
      invitePath: created.invitePath,
      inviteUrl: created.inviteUrl,
    };
  } finally {
    sqlite.close();
  }
}

export async function signUpOrganizer(
  page: Page,
  input: { name: string; email: string; password: string },
): Promise<void> {
  const invite = await mintOrganizerInvite({ email: input.email });
  await page.goto(invite.invitePath);
  await page.getByLabel("Name").fill(input.name);
  await page.getByLabel("Password", { exact: true }).fill(input.password);
  await page.getByRole("button", { name: "Create organizer account" }).click();
  await expect(page.getByRole("heading", { name: "Leagues", exact: true })).toBeVisible();
}

export async function assertNoHorizontalOverflow(page: Page, contextLabel: string): Promise<void> {
  const metrics = await page.evaluate(() => {
    const clientWidth = document.documentElement.clientWidth;
    const scrollWidth = document.documentElement.scrollWidth;
    const offenders: Array<string> = [];
    if (scrollWidth > clientWidth) {
      for (const el of document.querySelectorAll("*")) {
        let clipped = false;
        let p = el.parentElement;
        while (p && p !== document.documentElement) {
          const ox = getComputedStyle(p).overflowX;
          if (ox === "auto" || ox === "scroll" || ox === "hidden" || ox === "clip") {
            clipped = true;
            break;
          }
          p = p.parentElement;
        }
        if (clipped) {
          continue;
        }
        const rect = el.getBoundingClientRect();
        if (rect.width > clientWidth + 1 || rect.right > clientWidth + 1) {
          const text = (el.textContent ?? "").trim().slice(0, 40);
          offenders.push(
            `${el.tagName.toLowerCase()}.${el.className.toString().slice(0, 40)} (w=${Math.round(rect.width)}, r=${Math.round(rect.right)}, sw=${el.scrollWidth}): "${text}"`,
          );
          if (offenders.length >= 8) {
            break;
          }
        }
      }
    }
    return { scrollWidth, clientWidth, offenders };
  });
  expect(
    metrics.scrollWidth,
    `${contextLabel}: horizontal overflow detected (scrollWidth=${String(metrics.scrollWidth)} > clientWidth=${String(metrics.clientWidth)}): ${metrics.offenders.join(" | ")}`,
  ).toBeLessThanOrEqual(metrics.clientWidth);
}

export function addDaysIso(isoDate: string, days: number): string {
  const baseMs = Date.parse(`${isoDate}T00:00:00Z`);
  return new Date(baseMs + days * 86_400_000).toISOString().slice(0, 10);
}
