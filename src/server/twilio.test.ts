import { randomUUID } from "node:crypto";
import { resolve } from "node:path";
import { eq } from "drizzle-orm";
import { afterEach, describe, expect, it, vi } from "vite-plus/test";
import { normalizePhoneKey } from "#/features/players/players.schema.ts";
import { createFakeClock } from "./clock.ts";
import { createDb, openSqlite } from "./db.ts";
import { twilioConfigFromEnv } from "./env.ts";
import { runMigrations } from "./migrate.ts";
import {
  getMemoryNotificationTransport,
  getNotificationTransport,
  resetNotificationTransportForTests,
} from "./notifications.ts";
import { league, player } from "./schema.ts";
import { createTwilioTransport, formatE164Phone, renderNotificationSms } from "./twilio.ts";
import {
  computeTwilioSignature,
  handleTwilioInboundWebhook,
  verifyTwilioSignature,
} from "./twilio-webhook.ts";

const MIGRATIONS_FOLDER = resolve(import.meta.dirname, "../../drizzle");

const fetchUnsubscribedMock: typeof globalThis.fetch = async () =>
  new Response(
    JSON.stringify({
      code: 21_610,
      message: "Attempt to send to unsubscribed recipient",
    }),
    { status: 400, headers: { "content-type": "application/json" } },
  );

const fetchRateLimitedMock: typeof globalThis.fetch = async () =>
  new Response(
    JSON.stringify({
      code: 20_429,
      message: "Too Many Requests",
    }),
    { status: 429, headers: { "content-type": "application/json" } },
  );

const fetchNetworkFailureMock: typeof globalThis.fetch = async () => {
  throw new Error("ETIMEDOUT");
};

describe("twilioConfigFromEnv", () => {
  it("returns null when Twilio env vars are unset or E2E mode is active", () => {
    expect(twilioConfigFromEnv({})).toBeNull();
    expect(
      twilioConfigFromEnv({
        DRAWSHEET_E2E_TEST_MODE: "1",
        TWILIO_ACCOUNT_SID: "AC123",
        TWILIO_AUTH_TOKEN: "auth-secret",
        TWILIO_FROM_NUMBER: "+15555550100",
      }),
    ).toBeNull();
  });

  it("throws when partially configured", () => {
    expect(() => twilioConfigFromEnv({ TWILIO_ACCOUNT_SID: "AC123" })).toThrow(
      "TWILIO_ACCOUNT_SID, TWILIO_AUTH_TOKEN",
    );
    expect(() =>
      twilioConfigFromEnv({
        TWILIO_ACCOUNT_SID: "AC123",
        TWILIO_AUTH_TOKEN: "auth-secret",
      }),
    ).toThrow("TWILIO_MESSAGING_SERVICE_SID or TWILIO_FROM_NUMBER");
  });

  it("validates base URL and default country code cleanly", () => {
    expect(() =>
      twilioConfigFromEnv({
        NODE_ENV: "production",
        TWILIO_ACCOUNT_SID: "AC123",
        TWILIO_AUTH_TOKEN: "auth-secret",
        TWILIO_FROM_NUMBER: "+15555550100",
        TWILIO_BASE_URL: "http://twilio-proxy.local",
      }),
    ).toThrow("https://");

    expect(() =>
      twilioConfigFromEnv({
        TWILIO_ACCOUNT_SID: "AC123",
        TWILIO_AUTH_TOKEN: "auth-secret",
        TWILIO_FROM_NUMBER: "+15555550100",
        TWILIO_DEFAULT_COUNTRY_CODE: "1",
      }),
    ).toThrow("TWILIO_DEFAULT_COUNTRY_CODE");

    expect(
      twilioConfigFromEnv({
        TWILIO_ACCOUNT_SID: " AC123 ",
        TWILIO_AUTH_TOKEN: " auth-secret ",
        TWILIO_MESSAGING_SERVICE_SID: " MG999 ",
        TWILIO_BASE_URL: "https://api.twilio.com///",
      }),
    ).toEqual({
      accountSid: "AC123",
      authToken: "auth-secret",
      messagingServiceSid: "MG999",
      baseUrl: "https://api.twilio.com",
      defaultCountryCode: "+1",
    });
  });
});

describe("formatE164Phone & renderNotificationSms", () => {
  it("normalizes 10-digit US, 11-digit +1, and explicit +E.164 numbers", () => {
    expect(formatE164Phone("(555) 234-5678")).toBe("+15552345678");
    expect(formatE164Phone("1-555-234-5678")).toBe("+15552345678");
    expect(formatE164Phone("+44 20 7946 0958")).toBe("+442079460958");
    expect(formatE164Phone("abc")).toBeNull();
    expect(formatE164Phone("12345")).toBeNull();
  });

  it("appends valid http(s) links and drops unsafe protocols", () => {
    expect(
      renderNotificationSms({
        to: "(555) 234-5678",
        channel: "sms",
        type: "availability_ask",
        body: "Can you play Sunday?",
        links: [
          { label: "Respond", url: "https://drawsheet.test/p/tok1" },
          { label: "Ignore", url: "javascript:alert(1)" },
        ],
      }),
    ).toBe("Can you play Sunday?\nRespond: https://drawsheet.test/p/tok1");

    expect(
      renderNotificationSms({
        to: "(555) 234-5678",
        channel: "sms",
        type: "availability_ask",
        body: "Respond at https://drawsheet.test/p/tok1",
        links: [{ label: "Respond", url: "https://drawsheet.test/p/tok1" }],
      }),
    ).toBe("Respond at https://drawsheet.test/p/tok1");
  });
});

describe("createTwilioTransport", () => {
  it("sends form-urlencoded request with Basic auth and maps 201 response", async () => {
    const calls: Array<{ url: string; init: RequestInit | undefined }> = [];
    const fetchMock: typeof globalThis.fetch = async (input, init) => {
      calls.push({ url: String(input), init });
      return new Response(JSON.stringify({ sid: "SM000123", status: "queued" }), {
        status: 201,
        headers: { "content-type": "application/json" },
      });
    };

    const transport = createTwilioTransport({
      accountSid: "AC123",
      authToken: "secret-token",
      messagingServiceSid: "MG456",
      baseUrl: "https://api.twilio.com",
      defaultCountryCode: "+1",
      fetch: fetchMock,
    });

    const result = await transport.send({
      to: "(555) 234-5678",
      channel: "sms",
      type: "lineup_published",
      body: "Lineup posted for Court 2.",
      links: [{ label: "View", url: "https://drawsheet.test/p/tok1" }],
    });

    expect(result).toEqual({ status: "sent", providerMessageId: "SM000123" });
    expect(calls).toHaveLength(1);
    expect(calls[0]?.url).toBe("https://api.twilio.com/2010-04-01/Accounts/AC123/Messages.json");
    expect(calls[0]?.init?.method).toBe("POST");
    expect(calls[0]?.init?.headers).toEqual({
      Authorization: `Basic ${Buffer.from("AC123:secret-token").toString("base64")}`,
      "Content-Type": "application/x-www-form-urlencoded",
      Accept: "application/json",
    });

    const params = new URLSearchParams(String(calls[0]?.init?.body));
    expect(params.get("To")).toBe("+15552345678");
    expect(params.get("MessagingServiceSid")).toBe("MG456");
    expect(params.get("From")).toBeNull();
    expect(params.get("Body")).toBe(
      "Lineup posted for Court 2.\nView: https://drawsheet.test/p/tok1",
    );
  });

  it("uses From when configured without MessagingServiceSid and handles 21610/429/network errors", async () => {
    const sentForms: Array<URLSearchParams> = [];
    const fromTransport = createTwilioTransport({
      accountSid: "AC123",
      authToken: "secret-token",
      fromNumber: "+15550009999",
      baseUrl: "https://api.twilio.com",
      defaultCountryCode: "+1",
      fetch: async (_input, init) => {
        sentForms.push(new URLSearchParams(String(init?.body)));
        return new Response(JSON.stringify({ sid: "SM000999" }), { status: 201 });
      },
    });

    const fromRes = await fromTransport.send({
      to: "+15551112222",
      channel: "sms",
      type: "sub_invite",
      body: "Need a sub tonight",
    });
    expect(fromRes).toEqual({ status: "sent", providerMessageId: "SM000999" });
    expect(sentForms[0]?.get("From")).toBe("+15550009999");

    const unsubscribed = createTwilioTransport({
      accountSid: "AC123",
      authToken: "secret-token",
      fromNumber: "+15550009999",
      baseUrl: "https://api.twilio.com",
      defaultCountryCode: "+1",
      fetch: fetchUnsubscribedMock,
    });
    expect(
      await unsubscribed.send({
        to: "+15551112222",
        channel: "sms",
        type: "availability_ask",
        body: "Hello",
      }),
    ).toMatchObject({ status: "opted_out" });

    const rateLimited = createTwilioTransport({
      accountSid: "AC123",
      authToken: "secret-token",
      fromNumber: "+15550009999",
      baseUrl: "https://api.twilio.com",
      defaultCountryCode: "+1",
      fetch: fetchRateLimitedMock,
    });
    expect(
      await rateLimited.send({
        to: "+15551112222",
        channel: "sms",
        type: "availability_ask",
        body: "Hello",
      }),
    ).toEqual({
      status: "failed",
      error: "Twilio 429 (20429): Too Many Requests",
    });

    const networkErr = createTwilioTransport({
      accountSid: "AC123",
      authToken: "secret-token",
      fromNumber: "+15550009999",
      baseUrl: "https://api.twilio.com",
      defaultCountryCode: "+1",
      fetch: fetchNetworkFailureMock,
    });
    expect(
      await networkErr.send({
        to: "+15551112222",
        channel: "sms",
        type: "availability_ask",
        body: "Hello",
      }),
    ).toEqual({
      status: "failed",
      error: "Twilio request failed: ETIMEDOUT",
    });
  });

  it("rejects email channel or invalid phone numbers without calling fetch", async () => {
    const fetchSpy = vi.fn<typeof globalThis.fetch>();
    const transport = createTwilioTransport({
      accountSid: "AC123",
      authToken: "secret-token",
      fromNumber: "+15550009999",
      baseUrl: "https://api.twilio.com",
      defaultCountryCode: "+1",
      fetch: fetchSpy,
    });

    const emailRes = await transport.send({
      to: "alice@example.com",
      channel: "email",
      type: "availability_ask",
      body: "Hi",
    });
    expect(emailRes.status).toBe("failed");

    const invalidPhoneRes = await transport.send({
      to: "not-a-phone",
      channel: "sms",
      type: "availability_ask",
      body: "Hi",
    });
    expect(invalidPhoneRes.status).toBe("failed");
    expect(fetchSpy).not.toHaveBeenCalled();
  });
});

describe("Twilio inbound STOP/START webhook", () => {
  it("verifies HMAC signatures and updates player.smsOptedOut on STOP and START", async () => {
    const sqlite = openSqlite(":memory:");
    const db = createDb(sqlite);
    const clock = createFakeClock("2026-05-01T10:00:00.000Z");

    try {
      runMigrations(sqlite, db, { migrationsFolder: MIGRATIONS_FOLDER });

      const now = clock.now();
      const leagueId = randomUUID();
      await db.insert(league).values({
        id: leagueId,
        name: "SMS Webhook League",
        discipline: "doubles",
        format: "pool",
        timezone: "America/New_York",
        defaultVenue: "Courts",
        defaultCourtSlots: [{ court: "Court 1", startTime: "18:00" }],
        defaultAskDaysBefore: 5,
        defaultReminderDaysBefore: 2,
        createdAt: now,
        updatedAt: now,
      });

      const playerId = randomUUID();
      await db.insert(player).values({
        id: playerId,
        leagueId,
        name: "SMS Player",
        email: null,
        emailNormalized: null,
        phone: "(555) 234-5678",
        phoneNormalized: normalizePhoneKey("(555) 234-5678"),
        preferredChannel: "sms",
        skillLabel: "4.0",
        isSubList: false,
        isGuest: false,
        active: true,
        smsOptedOut: false,
        emailOptedOut: false,
        createdAt: now,
        updatedAt: now,
      });

      const twilioConfig = {
        accountSid: "AC123",
        authToken: "webhook-secret-token",
        fromNumber: "+15550009999",
        baseUrl: "https://api.twilio.com",
        defaultCountryCode: "+1",
      };
      const webhookUrl = "https://drawsheet.example.com/api/webhooks/twilio";

      // 404 when unconfigured
      const unconfigured = await handleTwilioInboundWebhook(
        new Request(webhookUrl, { method: "POST", body: "From=%2B15552345678&Body=STOP" }),
        { db, clock, twilioConfig: null, appBaseUrl: "https://drawsheet.example.com" },
      );
      expect(unconfigured.status).toBe(404);

      // 403 on bad signature
      const badSig = await handleTwilioInboundWebhook(
        new Request("https://spoofed.host/api/webhooks/twilio", {
          method: "POST",
          headers: { "x-twilio-signature": "invalid-sig" },
          body: "From=%2B15552345678&Body=STOP",
        }),
        { db, clock, twilioConfig, appBaseUrl: "https://drawsheet.example.com" },
      );
      expect(badSig.status).toBe(403);
      expect(verifyTwilioSignature("webhook-secret-token", webhookUrl, [], null)).toBe(false);

      // Valid STOP
      const stopForm = new URLSearchParams({
        From: "+15552345678",
        Body: "stop",
        OptOutType: "STOP",
      });
      const stopSig = computeTwilioSignature(
        twilioConfig.authToken,
        webhookUrl,
        Array.from(stopForm.entries()),
      );
      const stopRes = await handleTwilioInboundWebhook(
        new Request("http://internal.worker/api/webhooks/twilio", {
          method: "POST",
          headers: {
            "content-type": "application/x-www-form-urlencoded",
            "x-twilio-signature": stopSig,
          },
          body: stopForm.toString(),
        }),
        { db, clock, twilioConfig, appBaseUrl: "https://drawsheet.example.com" },
      );
      expect(stopRes.status).toBe(200);
      expect(await stopRes.text()).toBe("<Response></Response>");

      const [afterStop] = db.select().from(player).where(eq(player.id, playerId)).all();
      expect(afterStop?.smsOptedOut).toBe(true);

      // Valid START clears smsOptedOut
      const startForm = new URLSearchParams({
        From: "+15552345678",
        Body: "START",
        OptOutType: "START",
      });
      const startSig = computeTwilioSignature(
        twilioConfig.authToken,
        webhookUrl,
        Array.from(startForm.entries()),
      );
      const startRes = await handleTwilioInboundWebhook(
        new Request("http://internal.worker/api/webhooks/twilio", {
          method: "POST",
          headers: {
            "content-type": "application/x-www-form-urlencoded",
            "x-twilio-signature": startSig,
          },
          body: startForm.toString(),
        }),
        { db, clock, twilioConfig, appBaseUrl: "https://drawsheet.example.com" },
      );
      expect(startRes.status).toBe(200);

      const [afterStart] = db.select().from(player).where(eq(player.id, playerId)).all();
      expect(afterStart?.smsOptedOut).toBe(false);
    } finally {
      sqlite.close();
    }
  });
});

describe("getNotificationTransport multi-channel routing", () => {
  const envBackup = {
    DRAWSHEET_E2E_TEST_MODE: process.env.DRAWSHEET_E2E_TEST_MODE,
    NIGHTMAIL_API_KEY: process.env.NIGHTMAIL_API_KEY,
    NIGHTMAIL_FROM: process.env.NIGHTMAIL_FROM,
    TWILIO_ACCOUNT_SID: process.env.TWILIO_ACCOUNT_SID,
    TWILIO_AUTH_TOKEN: process.env.TWILIO_AUTH_TOKEN,
    TWILIO_FROM_NUMBER: process.env.TWILIO_FROM_NUMBER,
    TWILIO_MESSAGING_SERVICE_SID: process.env.TWILIO_MESSAGING_SERVICE_SID,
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

  it("routes sms when only Twilio is configured and fails unconfigured email gracefully", async () => {
    delete process.env.DRAWSHEET_E2E_TEST_MODE;
    delete process.env.NIGHTMAIL_API_KEY;
    delete process.env.NIGHTMAIL_FROM;
    process.env.TWILIO_ACCOUNT_SID = "AC123";
    process.env.TWILIO_AUTH_TOKEN = "auth-secret";
    process.env.TWILIO_FROM_NUMBER = "+15550009999";
    resetNotificationTransportForTests();

    const transport = getNotificationTransport();
    expect(transport).not.toBe(getMemoryNotificationTransport());

    const emailRes = await transport.send({
      to: "alice@example.com",
      channel: "email",
      type: "availability_ask",
      body: "Hi",
    });
    expect(emailRes).toEqual({
      status: "failed",
      error: "Email delivery is not configured",
    });
  });

  it("uses memory sink in E2E mode even if Twilio and Nightmail env vars are both set", () => {
    process.env.DRAWSHEET_E2E_TEST_MODE = "1";
    process.env.NIGHTMAIL_API_KEY = "nm_live";
    process.env.NIGHTMAIL_FROM = "noreply@example.com";
    process.env.TWILIO_ACCOUNT_SID = "AC123";
    process.env.TWILIO_AUTH_TOKEN = "auth-secret";
    process.env.TWILIO_FROM_NUMBER = "+15550009999";
    resetNotificationTransportForTests();

    expect(getNotificationTransport()).toBe(getMemoryNotificationTransport());
  });
});
