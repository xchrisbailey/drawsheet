import { createHmac, timingSafeEqual } from "node:crypto";
import { eq } from "drizzle-orm";
import { normalizePhoneKey } from "#/features/players/players.schema.ts";
import type { Clock } from "./clock.ts";
import type { Db } from "./db.ts";
import type { TwilioConfig } from "./env.ts";
import { player } from "./schema.ts";

const STOP_KEYWORDS = new Set(["STOP", "STOPALL", "UNSUBSCRIBE", "CANCEL", "END", "QUIT"]);
const START_KEYWORDS = new Set(["START", "UNSTOP", "YES"]);

function compareUtf16Keys(a: string, b: string): number {
  if (a < b) {
    return -1;
  }
  if (a > b) {
    return 1;
  }
  return 0;
}

/** Computes Twilio's X-Twilio-Signature HMAC-SHA1 over a request URL and sorted form params. */
export function computeTwilioSignature(
  authToken: string,
  url: string,
  params: ReadonlyArray<readonly [string, string]>,
): string {
  const sorted = [...params].sort(([aKey], [bKey]) => compareUtf16Keys(aKey, bKey));
  let payload = url;
  for (const [key, value] of sorted) {
    payload += `${key}${value}`;
  }
  return createHmac("sha1", authToken).update(payload, "utf8").digest("base64");
}

/** Verifies X-Twilio-Signature using constant-time byte comparison. */
export function verifyTwilioSignature(
  authToken: string,
  url: string,
  params: ReadonlyArray<readonly [string, string]>,
  signature: string | null,
): boolean {
  if (!signature) {
    return false;
  }

  const expected = computeTwilioSignature(authToken, url, params);
  const expectedBuf = Buffer.from(expected, "utf8");
  const actualBuf = Buffer.from(signature, "utf8");
  if (expectedBuf.length !== actualBuf.length) {
    return false;
  }
  return timingSafeEqual(expectedBuf, actualBuf);
}

type TwilioWebhookDeps = {
  db: Db;
  clock: Clock;
  twilioConfig: TwilioConfig | null;
  appBaseUrl: string;
};

/** Handles signed Twilio inbound SMS STOP/START webhooks and updates player.smsOptedOut. */
export async function handleTwilioInboundWebhook(
  request: Request,
  deps: TwilioWebhookDeps,
): Promise<Response> {
  if (!deps.twilioConfig) {
    return new Response("Not found", { status: 404 });
  }

  const rawBody = await request.text();
  const searchParams = new URLSearchParams(rawBody);
  const entries = Array.from(searchParams.entries());

  const parsedRequestUrl = new URL(request.url);
  const canonicalUrl = `${deps.appBaseUrl}${parsedRequestUrl.pathname}${parsedRequestUrl.search}`;
  const signature = request.headers.get("x-twilio-signature");

  if (!verifyTwilioSignature(deps.twilioConfig.authToken, canonicalUrl, entries, signature)) {
    return new Response("Forbidden", { status: 403 });
  }

  const fromRaw = searchParams.get("From") ?? "";
  const optOutType = (searchParams.get("OptOutType") ?? "").trim().toUpperCase();
  const keyword = (searchParams.get("Body") ?? "").trim().toUpperCase();

  const normalizedPhone = normalizePhoneKey(fromRaw);
  if (normalizedPhone) {
    const now = deps.clock.now();
    if (optOutType === "STOP" || STOP_KEYWORDS.has(keyword)) {
      await deps.db
        .update(player)
        .set({ smsOptedOut: true, updatedAt: now })
        .where(eq(player.phoneNormalized, normalizedPhone));
    } else if (optOutType === "START" || START_KEYWORDS.has(keyword)) {
      await deps.db
        .update(player)
        .set({ smsOptedOut: false, updatedAt: now })
        .where(eq(player.phoneNormalized, normalizedPhone));
    }
  }

  return new Response("<Response></Response>", {
    status: 200,
    headers: { "Content-Type": "text/xml; charset=utf-8" },
  });
}
