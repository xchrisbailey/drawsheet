import { afterEach, describe, expect, it } from "vite-plus/test";
import { z } from "zod";
import { createFakeClock } from "./clock.ts";
import { handleE2eNotificationsRequest } from "./e2e-notifications.ts";
import { createMemoryNotificationTransport } from "./notifications.ts";

describe("E2E notification capture endpoint", () => {
  const originalMode = process.env.DRAWSHEET_E2E_TEST_MODE;
  const originalSecret = process.env.DRAWSHEET_E2E_TEST_SECRET;

  afterEach(() => {
    if (originalMode === undefined) {
      delete process.env.DRAWSHEET_E2E_TEST_MODE;
    } else {
      process.env.DRAWSHEET_E2E_TEST_MODE = originalMode;
    }

    if (originalSecret === undefined) {
      delete process.env.DRAWSHEET_E2E_TEST_SECRET;
    } else {
      process.env.DRAWSHEET_E2E_TEST_SECRET = originalSecret;
    }
  });

  it("returns 404 when E2E test mode is disabled or secret is missing/invalid", async () => {
    const transport = createMemoryNotificationTransport(createFakeClock("2026-05-01T10:00:00Z"));
    await transport.send({
      to: "alice@example.com",
      channel: "email",
      type: "availability_ask",
      body: "Secret magic link",
      links: [{ label: "Respond", url: "http://localhost:3100/p/secret-token" }],
    });

    delete process.env.DRAWSHEET_E2E_TEST_MODE;
    delete process.env.DRAWSHEET_E2E_TEST_SECRET;
    const disabledRes = await handleE2eNotificationsRequest(
      new Request("http://localhost:3100/api/test/notifications"),
      transport,
    );
    expect(disabledRes.status).toBe(404);

    process.env.DRAWSHEET_E2E_TEST_MODE = "1";
    process.env.DRAWSHEET_E2E_TEST_SECRET = "test-secret-0123456789abcdef";

    const missingHeaderRes = await handleE2eNotificationsRequest(
      new Request("http://localhost:3100/api/test/notifications"),
      transport,
    );
    expect(missingHeaderRes.status).toBe(404);

    const wrongHeaderRes = await handleE2eNotificationsRequest(
      new Request("http://localhost:3100/api/test/notifications", {
        headers: { "x-e2e-test-secret": "wrong-secret" },
      }),
      transport,
    );
    expect(wrongHeaderRes.status).toBe(404);
  });

  it("returns filtered notifications and clears them when authorized in E2E test mode", async () => {
    const clock = createFakeClock("2026-05-01T10:00:00Z");
    const transport = createMemoryNotificationTransport(clock);
    const secret = "e2e-secret-token-0123456789abcdef";

    process.env.DRAWSHEET_E2E_TEST_MODE = "1";
    process.env.DRAWSHEET_E2E_TEST_SECRET = secret;

    await transport.send({
      to: "alice@example.com",
      channel: "email",
      type: "availability_ask",
      body: "Hi Alice",
      links: [{ label: "Respond", url: "http://localhost:3100/p/alice-token" }],
    });
    await transport.send({
      to: "sub@example.com",
      channel: "email",
      type: "sub_invite",
      body: "Sub invite",
      links: [{ label: "Respond", url: "http://localhost:3100/sub/sub-token" }],
    });

    const listRes = await handleE2eNotificationsRequest(
      new Request("http://localhost:3100/api/test/notifications?type=sub_invite", {
        headers: { "x-e2e-test-secret": secret },
      }),
      transport,
    );
    expect(listRes.status).toBe(200);
    const payload = z
      .object({
        messages: z.array(
          z.object({
            to: z.string(),
            type: z.string(),
            links: z.array(z.object({ url: z.string() })).optional(),
          }),
        ),
      })
      .parse(await listRes.json());
    expect(payload.messages).toHaveLength(1);
    expect(payload.messages[0]?.to).toBe("sub@example.com");
    expect(payload.messages[0]?.links?.[0]?.url).toBe("http://localhost:3100/sub/sub-token");

    const clearRes = await handleE2eNotificationsRequest(
      new Request("http://localhost:3100/api/test/notifications", {
        method: "DELETE",
        headers: { "x-e2e-test-secret": secret },
      }),
      transport,
    );
    expect(clearRes.status).toBe(200);
    expect(transport.messages).toHaveLength(0);
  });
});
