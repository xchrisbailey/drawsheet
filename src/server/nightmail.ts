import { randomUUID } from "node:crypto";
import type { NightmailConfig } from "./env.ts";
import type {
  NotificationDeliveryResult,
  NotificationLink,
  NotificationMessage,
  NotificationTransport,
  NotificationType,
} from "./notifications.ts";

export type NightmailTransportOptions = NightmailConfig & {
  fetch?: typeof globalThis.fetch;
  timeoutMs?: number;
  generateIdempotencyKey?: () => string;
};

export type RenderedNotificationEmail = {
  subject: string;
  text: string;
  html: string;
};

type NightmailSendPayload = {
  from: string;
  to: string;
  kind: "transactional";
  tracking: false;
  subject: string;
  text: string;
  html: string;
  replyTo?: Array<string>;
};

type NightmailSendResponse = {
  id?: string;
  errorCode?: string;
  errorMessage?: string;
};

const DEFAULT_TIMEOUT_MS = 10_000;

const DEFAULT_EMAIL_SUBJECTS: Record<NotificationType, string> = {
  password_reset: "Reset your Drawsheet password",
  availability_ask: "Drawsheet: Availability check",
  availability_reminder: "Drawsheet: Availability reminder",
  lineup_published: "Drawsheet: Lineup published",
  lineup_changed: "Drawsheet: Lineup updated",
  dropout_alert: "Drawsheet: Player dropout alert",
  sub_invite: "Drawsheet: Sub invite",
  sub_invite_accepted: "Drawsheet: Sub invite accepted",
  sub_invite_declined: "Drawsheet: Sub invite declined",
  league_day_cancelled: "Drawsheet: League Day cancelled",
  league_day_rescheduled: "Drawsheet: League Day rescheduled",
};

function escapeHtml(value: string): string {
  return value
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;")
    .replaceAll('"', "&quot;")
    .replaceAll("'", "&#39;");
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
      // Drop malformed URLs rather than failing notification rendering.
    }
  }
  return valid;
}

/** Renders a notification message into subject, plain text, and safe HTML for transactional email. */
export function renderNotificationEmail(message: NotificationMessage): RenderedNotificationEmail {
  const subject = message.subject?.trim() || DEFAULT_EMAIL_SUBJECTS[message.type];
  const trimmedBody = message.body.trim();
  const validLinks = filterValidHttpLinks(message.links);

  const appendedTextLinks = validLinks
    .filter((link) => !trimmedBody.includes(link.url))
    .map((link) => `${link.label}: ${link.url}`);
  const text =
    appendedTextLinks.length > 0
      ? `${trimmedBody}\n\n${appendedTextLinks.join("\n")}`
      : trimmedBody;

  const paragraphHtml = trimmedBody
    .split(/\n{2,}/)
    .filter((paragraph) => paragraph.length > 0)
    .map((paragraph) => `<p>${escapeHtml(paragraph).replaceAll("\n", "<br />")}</p>`)
    .join("");

  const linksHtml = validLinks
    .map(
      (link) =>
        `<p><a href="${escapeHtml(link.url)}" rel="noopener noreferrer">${escapeHtml(link.label)}</a></p>`,
    )
    .join("");

  const html = `<!doctype html><html><body><div style="font-family: -apple-system, BlinkMacSystemFont, 'Segoe UI', sans-serif; line-height: 1.5; max-width: 600px; margin: 0 auto; padding: 16px;">${paragraphHtml}${linksHtml}</div></body></html>`;

  return { subject, text, html };
}

function parseNightmailResponse(raw: string): NightmailSendResponse | null {
  if (!raw) {
    return null;
  }
  try {
    const parsed: unknown = JSON.parse(raw);
    if (typeof parsed !== "object" || parsed === null) {
      return null;
    }

    const result: NightmailSendResponse = {};
    if ("id" in parsed && typeof parsed.id === "string") {
      result.id = parsed.id;
    }
    if ("error" in parsed && typeof parsed.error === "object" && parsed.error !== null) {
      if ("code" in parsed.error && typeof parsed.error.code === "string") {
        result.errorCode = parsed.error.code;
      }
      if ("message" in parsed.error && typeof parsed.error.message === "string") {
        result.errorMessage = parsed.error.message;
      }
    }
    return result;
  } catch {
    return null;
  }
}

function formatNightmailError(status: number, parsed: NightmailSendResponse | null): string {
  const code = parsed?.errorCode ?? null;
  const detail = parsed?.errorMessage ?? null;
  if (code && detail) {
    return `Nightmail ${status} (${code}): ${detail}`;
  }
  if (detail) {
    return `Nightmail ${status}: ${detail}`;
  }
  if (code) {
    return `Nightmail ${status} (${code})`;
  }
  return `Nightmail request failed with HTTP ${status}`;
}

/** Sends transactional emails through Nightmail's REST API behind NotificationTransport. */
export function createNightmailTransport(
  options: NightmailTransportOptions,
): NotificationTransport {
  const fetchFn = options.fetch ?? globalThis.fetch;
  const timeoutMs = options.timeoutMs ?? DEFAULT_TIMEOUT_MS;
  const generateIdempotencyKey = options.generateIdempotencyKey ?? randomUUID;
  const endpoint = `${options.baseUrl}/v1/emails/send`;

  return {
    async send(message: NotificationMessage): Promise<NotificationDeliveryResult> {
      if (message.channel !== "email") {
        return {
          status: "failed",
          error: "SMS delivery is not configured (Nightmail supports email only)",
        };
      }

      const { subject, text, html } = renderNotificationEmail(message);
      const idempotencyKey = message.idempotencyKey ?? generateIdempotencyKey();

      const payload: NightmailSendPayload = {
        from: options.from,
        to: message.to,
        kind: "transactional",
        tracking: false,
        subject,
        text,
        html,
      };

      if (options.replyTo) {
        payload.replyTo = [options.replyTo];
      }

      try {
        const response = await fetchFn(endpoint, {
          method: "POST",
          headers: {
            Authorization: `Bearer ${options.apiKey}`,
            "Content-Type": "application/json",
            Accept: "application/json",
            "Idempotency-Key": idempotencyKey,
          },
          body: JSON.stringify(payload),
          signal: AbortSignal.timeout(timeoutMs),
        });

        const rawBody = await response.text();
        const parsed = parseNightmailResponse(rawBody);

        if (response.ok) {
          const providerMessageId = parsed?.id;
          return providerMessageId ? { status: "sent", providerMessageId } : { status: "sent" };
        }

        const formatted = formatNightmailError(response.status, parsed);
        if (response.status === 422 && parsed?.errorCode === "RECIPIENT_INELIGIBLE") {
          return { status: "opted_out", error: formatted };
        }

        return { status: "failed", error: formatted };
      } catch (error) {
        const detail = error instanceof Error ? error.message : "Unknown network error";
        return {
          status: "failed",
          error: `Nightmail request failed: ${detail}`,
        };
      }
    },
  };
}
