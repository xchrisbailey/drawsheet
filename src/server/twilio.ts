import type { TwilioConfig } from "./env.ts";
import type {
  NotificationDeliveryResult,
  NotificationLink,
  NotificationMessage,
  NotificationTransport,
} from "./notifications.ts";

export type TwilioTransportOptions = TwilioConfig & {
  fetch?: typeof globalThis.fetch;
  timeoutMs?: number;
};

type TwilioMessageResponse = {
  sid?: string;
  code?: number;
  message?: string;
};

const DEFAULT_TIMEOUT_MS = 10_000;
const TWILIO_UNSUBSCRIBED_ERROR_CODE = 21_610;

/** Normalizes a phone string into E.164 format (+[country][number]) or returns null if ambiguous. */
export function formatE164Phone(raw: string, defaultCountryCode = "+1"): string | null {
  const trimmed = raw.trim();
  if (!trimmed) {
    return null;
  }

  const digits = trimmed.replaceAll(/\D/g, "");
  if (digits.length < 7 || digits.length > 15) {
    return null;
  }

  if (trimmed.startsWith("+")) {
    return `+${digits}`;
  }

  if (defaultCountryCode === "+1" && digits.length === 11 && digits.startsWith("1")) {
    return `+${digits}`;
  }

  if (digits.length === 10) {
    return `${defaultCountryCode}${digits}`;
  }

  return null;
}

function filterValidHttpLinks(links: Array<NotificationLink> | undefined): Array<NotificationLink> {
  if (!links || links.length === 0) {
    return [];
  }

  const valid: Array<NotificationLink> = [];
  for (const link of links) {
    try {
      const parsed = new URL(link.url);
      if (parsed.protocol === "http:" || parsed.protocol === "https:") {
        valid.push({ label: link.label, url: parsed.toString() });
      }
    } catch {
      // Drop malformed URLs rather than blocking notification delivery.
    }
  }
  return valid;
}

/** Renders a concise SMS body with valid action links appended when not already present. */
export function renderNotificationSms(message: NotificationMessage): string {
  const trimmedBody = message.body.trim();
  const validLinks = filterValidHttpLinks(message.links);
  const appendedLinks = validLinks
    .filter((link) => !trimmedBody.includes(link.url))
    .map((link) => `${link.label}: ${link.url}`);

  if (appendedLinks.length === 0) {
    return trimmedBody;
  }
  if (!trimmedBody) {
    return appendedLinks.join("\n");
  }
  return `${trimmedBody}\n${appendedLinks.join("\n")}`;
}

function parseTwilioResponse(raw: string): TwilioMessageResponse | null {
  if (!raw) {
    return null;
  }
  try {
    const parsed: unknown = JSON.parse(raw);
    if (typeof parsed !== "object" || parsed === null) {
      return null;
    }

    const result: TwilioMessageResponse = {};
    if ("sid" in parsed && typeof parsed.sid === "string") {
      result.sid = parsed.sid;
    }
    if ("code" in parsed && typeof parsed.code === "number") {
      result.code = parsed.code;
    }
    if ("message" in parsed && typeof parsed.message === "string") {
      result.message = parsed.message;
    }
    return result;
  } catch {
    return null;
  }
}

function formatTwilioError(status: number, parsed: TwilioMessageResponse | null): string {
  const code = parsed?.code ?? null;
  const detail = parsed?.message ?? null;
  if (code !== null && detail) {
    return `Twilio ${status} (${code}): ${detail}`;
  }
  if (detail) {
    return `Twilio ${status}: ${detail}`;
  }
  if (code !== null) {
    return `Twilio ${status} (${code})`;
  }
  return `Twilio request failed with HTTP ${status}`;
}

/** Sends SMS messages via Twilio's REST Messages API behind NotificationTransport. */
export function createTwilioTransport(options: TwilioTransportOptions): NotificationTransport {
  const fetchFn = options.fetch ?? globalThis.fetch;
  const timeoutMs = options.timeoutMs ?? DEFAULT_TIMEOUT_MS;
  const endpoint = `${options.baseUrl}/2010-04-01/Accounts/${encodeURIComponent(options.accountSid)}/Messages.json`;
  const basicAuth = Buffer.from(`${options.accountSid}:${options.authToken}`).toString("base64");

  return {
    async send(message: NotificationMessage): Promise<NotificationDeliveryResult> {
      if (message.channel !== "sms") {
        return {
          status: "failed",
          error: "Email delivery is not configured (Twilio supports SMS only)",
        };
      }

      const toNumber = formatE164Phone(message.to, options.defaultCountryCode);
      if (!toNumber) {
        return {
          status: "failed",
          error: "Invalid SMS recipient phone number",
        };
      }

      const body = renderNotificationSms(message);
      const form = new URLSearchParams();
      form.set("To", toNumber);
      form.set("Body", body);
      if (options.messagingServiceSid) {
        form.set("MessagingServiceSid", options.messagingServiceSid);
      } else if (options.fromNumber) {
        form.set("From", options.fromNumber);
      }

      try {
        const response = await fetchFn(endpoint, {
          method: "POST",
          headers: {
            Authorization: `Basic ${basicAuth}`,
            "Content-Type": "application/x-www-form-urlencoded",
            Accept: "application/json",
          },
          body: form.toString(),
          signal: AbortSignal.timeout(timeoutMs),
        });

        const rawBody = await response.text();
        const parsed = parseTwilioResponse(rawBody);

        if (response.ok) {
          const providerMessageId = parsed?.sid;
          return providerMessageId ? { status: "sent", providerMessageId } : { status: "sent" };
        }

        const formatted = formatTwilioError(response.status, parsed);
        if (parsed?.code === TWILIO_UNSUBSCRIBED_ERROR_CODE) {
          return { status: "opted_out", error: formatted };
        }

        return { status: "failed", error: formatted };
      } catch (error) {
        const detail = error instanceof Error ? error.message : "Unknown network error";
        return {
          status: "failed",
          error: `Twilio request failed: ${detail}`,
        };
      }
    },
  };
}
