import { afterEach, describe, expect, it, vi } from "vite-plus/test";
import { z } from "zod";
import { nightmailConfigFromEnv } from "./env.ts";
import { createNightmailTransport, renderNotificationEmail } from "./nightmail.ts";
import {
  getMemoryNotificationTransport,
  getNotificationTransport,
  resetNotificationTransportForTests,
} from "./notifications.ts";

describe("nightmailConfigFromEnv", () => {
  it("returns null when Nightmail credentials are unset", () => {
    expect(nightmailConfigFromEnv({})).toBeNull();
  });

  it("returns null in E2E test mode even if credentials are present", () => {
    expect(
      nightmailConfigFromEnv({
        DRAWSHEET_E2E_TEST_MODE: "1",
        NIGHTMAIL_API_KEY: "nm_live_test",
        NIGHTMAIL_FROM: "Drawsheet <noreply@example.com>",
      }),
    ).toBeNull();
  });

  it("throws when only one of NIGHTMAIL_API_KEY or NIGHTMAIL_FROM is set", () => {
    expect(() => nightmailConfigFromEnv({ NIGHTMAIL_API_KEY: "nm_live_only" })).toThrow(
      "NIGHTMAIL_API_KEY and NIGHTMAIL_FROM",
    );
    expect(() => nightmailConfigFromEnv({ NIGHTMAIL_FROM: "noreply@example.com" })).toThrow(
      "NIGHTMAIL_API_KEY and NIGHTMAIL_FROM",
    );
  });

  it("rejects insecure http base URL in strict production unless explicitly allowed", () => {
    expect(() =>
      nightmailConfigFromEnv({
        NODE_ENV: "production",
        NIGHTMAIL_API_KEY: "nm_live_test",
        NIGHTMAIL_FROM: "noreply@example.com",
        NIGHTMAIL_BASE_URL: "http://internal-relay.local",
      }),
    ).toThrow("https://");

    expect(
      nightmailConfigFromEnv({
        NODE_ENV: "production",
        DRAWSHEET_ALLOW_INSECURE_HTTP: "1",
        NIGHTMAIL_API_KEY: "nm_live_test",
        NIGHTMAIL_FROM: "noreply@example.com",
        NIGHTMAIL_BASE_URL: "http://internal-relay.local/",
      }),
    ).toEqual({
      apiKey: "nm_live_test",
      from: "noreply@example.com",
      baseUrl: "http://internal-relay.local",
    });
  });

  it("normalizes trailing slashes and reads optional NIGHTMAIL_REPLY_TO", () => {
    expect(
      nightmailConfigFromEnv({
        NIGHTMAIL_API_KEY: "  nm_live_test  ",
        NIGHTMAIL_FROM: "  Drawsheet <noreply@example.com> ",
        NIGHTMAIL_BASE_URL: "https://nightmail.dev///",
        NIGHTMAIL_REPLY_TO: "  organizers@example.com ",
      }),
    ).toEqual({
      apiKey: "nm_live_test",
      from: "Drawsheet <noreply@example.com>",
      baseUrl: "https://nightmail.dev",
      replyTo: "organizers@example.com",
    });
  });
});

describe("renderNotificationEmail", () => {
  it("escapes HTML special characters, drops non-http links, and avoids duplicate URLs in plain text", () => {
    const rendered = renderNotificationEmail({
      to: "alice@example.com",
      channel: "email",
      type: "availability_ask",
      body: "Hi <Alice>,\nPlease respond:\nhttps://drawsheet.test/p/abc\n\nThanks & see you there!",
      links: [
        { label: "Respond <Now>", url: "https://drawsheet.test/p/abc" },
        { label: "Bad JS Link", url: "javascript:alert(1)" },
        { label: "Team Schedule", url: "https://drawsheet.test/s/xyz" },
      ],
    });

    expect(rendered.subject).toBe("Drawsheet: Availability check");
    expect(rendered.text).toBe(
      "Hi <Alice>,\nPlease respond:\nhttps://drawsheet.test/p/abc\n\nThanks & see you there!\n\nTeam Schedule: https://drawsheet.test/s/xyz",
    );
    expect(rendered.html).toContain("&lt;Alice&gt;");
    expect(rendered.html).toContain("Thanks &amp; see you there!");
    expect(rendered.html).toContain('href="https://drawsheet.test/p/abc"');
    expect(rendered.html).toContain("Respond &lt;Now&gt;");
    expect(rendered.html).toContain('href="https://drawsheet.test/s/xyz"');
    expect(rendered.html).not.toContain("javascript:");
  });
});

const ParsedSendBodySchema = z.object({
  from: z.string(),
  to: z.string(),
  replyTo: z.array(z.string()),
  kind: z.string(),
  tracking: z.boolean(),
  subject: z.string(),
  text: z.string(),
});

const fetchIneligibleMock: typeof globalThis.fetch = async () =>
  new Response(
    JSON.stringify({
      error: {
        code: "RECIPIENT_INELIGIBLE",
        message: "Recipient is suppressed due to hard bounce.",
        requestId: "req_1",
        retryable: false,
      },
    }),
    { status: 422, headers: { "content-type": "application/json" } },
  );

describe("createNightmailTransport", () => {
  it("sends transactional payload with bearer auth and maps 202 response", async () => {
    const calls: Array<{ url: string; init: RequestInit | undefined }> = [];
    const fetchMock: typeof globalThis.fetch = async (input, init) => {
      calls.push({ url: String(input), init });
      return new Response(
        JSON.stringify({ id: "em_01JTEST", status: "queued", simulated: false }),
        {
          status: 202,
          headers: { "content-type": "application/json" },
        },
      );
    };

    const transport = createNightmailTransport({
      apiKey: "nm_live_secret",
      from: "Drawsheet <noreply@example.com>",
      baseUrl: "https://nightmail.dev",
      replyTo: "captain@example.com",
      fetch: fetchMock,
      generateIdempotencyKey: () => "idem-fixed-123",
    });

    const result = await transport.send({
      to: "player@example.com",
      channel: "email",
      type: "lineup_published",
      subject: "Week 3 Lineup",
      body: "You are on Court 2 at 6:30pm.",
      links: [{ label: "View Lineup", url: "https://drawsheet.test/p/token-1" }],
    });

    expect(result).toEqual({ status: "sent", providerMessageId: "em_01JTEST" });
    expect(calls).toHaveLength(1);
    expect(calls[0]?.url).toBe("https://nightmail.dev/v1/emails/send");
    expect(calls[0]?.init?.method).toBe("POST");
    expect(calls[0]?.init?.headers).toEqual({
      Authorization: "Bearer nm_live_secret",
      "Content-Type": "application/json",
      Accept: "application/json",
      "Idempotency-Key": "idem-fixed-123",
    });

    const body = ParsedSendBodySchema.parse(JSON.parse(String(calls[0]?.init?.body)));
    expect(body).toMatchObject({
      from: "Drawsheet <noreply@example.com>",
      to: "player@example.com",
      replyTo: ["captain@example.com"],
      kind: "transactional",
      tracking: false,
      subject: "Week 3 Lineup",
    });
    expect(body.text).toContain("View Lineup: https://drawsheet.test/p/token-1");
  });

  it("maps 422 RECIPIENT_INELIGIBLE to opted_out", async () => {
    const transport = createNightmailTransport({
      apiKey: "nm_live_secret",
      from: "noreply@example.com",
      baseUrl: "https://nightmail.dev",
      fetch: fetchIneligibleMock,
    });

    const result = await transport.send({
      to: "bounced@example.com",
      channel: "email",
      type: "availability_ask",
      body: "Can you play?",
    });

    expect(result.status).toBe("opted_out");
    expect(result.error).toContain("RECIPIENT_INELIGIBLE");
  });

  it("maps 429/500 responses and network errors to failed without throwing", async () => {
    const rateLimited = createNightmailTransport({
      apiKey: "nm_live_secret",
      from: "noreply@example.com",
      baseUrl: "https://nightmail.dev",
      fetch: async () =>
        new Response(
          JSON.stringify({
            error: {
              code: "RATE_LIMIT",
              message: "Slow down",
              requestId: "req_2",
              retryable: true,
            },
          }),
          { status: 429 },
        ),
    });

    const rateResult = await rateLimited.send({
      to: "player@example.com",
      channel: "email",
      type: "sub_invite",
      body: "Can you sub?",
    });
    expect(rateResult).toEqual({
      status: "failed",
      error: "Nightmail 429 (RATE_LIMIT): Slow down",
    });

    const networkError = createNightmailTransport({
      apiKey: "nm_live_secret",
      from: "noreply@example.com",
      baseUrl: "https://nightmail.dev",
      fetch: async () => {
        throw new Error("ECONNRESET");
      },
    });

    const networkResult = await networkError.send({
      to: "player@example.com",
      channel: "email",
      type: "password_reset",
      body: "Reset link",
    });
    expect(networkResult).toEqual({
      status: "failed",
      error: "Nightmail request failed: ECONNRESET",
    });
  });

  it("rejects sms channel without calling fetch", async () => {
    const fetchSpy = vi.fn<typeof globalThis.fetch>();
    const transport = createNightmailTransport({
      apiKey: "nm_live_secret",
      from: "noreply@example.com",
      baseUrl: "https://nightmail.dev",
      fetch: fetchSpy,
    });

    const result = await transport.send({
      to: "+15551234567",
      channel: "sms",
      type: "availability_ask",
      body: "Can you play?",
    });

    expect(result.status).toBe("failed");
    expect(result.error).toContain("SMS delivery is not configured");
    expect(fetchSpy).not.toHaveBeenCalled();
  });
});

describe("getNotificationTransport selection", () => {
  const envBackup = {
    DRAWSHEET_E2E_TEST_MODE: process.env.DRAWSHEET_E2E_TEST_MODE,
    NIGHTMAIL_API_KEY: process.env.NIGHTMAIL_API_KEY,
    NIGHTMAIL_FROM: process.env.NIGHTMAIL_FROM,
    NIGHTMAIL_BASE_URL: process.env.NIGHTMAIL_BASE_URL,
    TWILIO_ACCOUNT_SID: process.env.TWILIO_ACCOUNT_SID,
    TWILIO_AUTH_TOKEN: process.env.TWILIO_AUTH_TOKEN,
    TWILIO_MESSAGING_SERVICE_SID: process.env.TWILIO_MESSAGING_SERVICE_SID,
    TWILIO_FROM_NUMBER: process.env.TWILIO_FROM_NUMBER,
  };

  afterEach(() => {
    for (const [key, value] of Object.entries(envBackup)) {
      if (value === undefined) {
        delete process.env[key];
      } else {
        process.env[key] = value;
      }
    }
    resetNotificationTransportForTests();
  });

  it("uses the shared memory sink when Nightmail env vars are absent or E2E mode is active", () => {
    delete process.env.DRAWSHEET_E2E_TEST_MODE;
    delete process.env.NIGHTMAIL_API_KEY;
    delete process.env.NIGHTMAIL_FROM;
    delete process.env.TWILIO_ACCOUNT_SID;
    delete process.env.TWILIO_AUTH_TOKEN;
    delete process.env.TWILIO_MESSAGING_SERVICE_SID;
    delete process.env.TWILIO_FROM_NUMBER;
    resetNotificationTransportForTests();

    expect(getNotificationTransport()).toBe(getMemoryNotificationTransport());

    process.env.DRAWSHEET_E2E_TEST_MODE = "1";
    process.env.NIGHTMAIL_API_KEY = "nm_live_secret";
    process.env.NIGHTMAIL_FROM = "noreply@example.com";
    resetNotificationTransportForTests();

    expect(getNotificationTransport()).toBe(getMemoryNotificationTransport());
  });

  it("selects Nightmail transport when NIGHTMAIL_API_KEY and NIGHTMAIL_FROM are set", () => {
    delete process.env.DRAWSHEET_E2E_TEST_MODE;
    process.env.NIGHTMAIL_API_KEY = "nm_live_secret";
    process.env.NIGHTMAIL_FROM = "Drawsheet <noreply@example.com>";
    resetNotificationTransportForTests();

    expect(getNotificationTransport()).not.toBe(getMemoryNotificationTransport());
  });
});
