import { randomUUID } from "node:crypto";
import type { Clock } from "./clock.ts";
import { systemClock } from "./clock.ts";
import { nightmailConfigFromEnv } from "./env.ts";
import { createNightmailTransport } from "./nightmail.ts";

export type NotificationChannel = "email" | "sms";

export type NotificationType =
  | "password_reset"
  | "availability_ask"
  | "availability_reminder"
  | "lineup_published"
  | "lineup_changed"
  | "dropout_alert"
  | "sub_invite"
  | "sub_invite_accepted"
  | "sub_invite_declined"
  | "league_day_cancelled"
  | "league_day_rescheduled";

export type NotificationLink = {
  label: string;
  url: string;
};

export type NotificationMessage = {
  to: string;
  channel: NotificationChannel;
  type: NotificationType;
  subject?: string;
  body: string;
  links?: Array<NotificationLink>;
  metadata?: Record<string, string>;
  idempotencyKey?: string;
};

export type NotificationDeliveryStatus = "sent" | "failed" | "opted_out";

export type NotificationDeliveryResult = {
  status: NotificationDeliveryStatus;
  providerMessageId?: string;
  error?: string;
};

export interface NotificationTransport {
  send(message: NotificationMessage): Promise<NotificationDeliveryResult>;
}

export type RecordedNotification = NotificationMessage & {
  id: string;
  status: NotificationDeliveryStatus;
  sentAt: Date;
  error?: string;
};

export interface MemoryNotificationTransport extends NotificationTransport {
  readonly messages: Array<RecordedNotification>;
  failFor(recipientOrPredicate: string | ((message: NotificationMessage) => boolean)): void;
  optOut(recipient: string): void;
  clear(): void;
}

export function createMemoryNotificationTransport(
  clock: Clock = systemClock,
): MemoryNotificationTransport {
  const messages: Array<RecordedNotification> = [];
  const optedOutRecipients = new Set<string>();
  const failurePredicates: Array<(message: NotificationMessage) => boolean> = [];

  return {
    get messages() {
      return messages;
    },
    failFor(recipientOrPredicate) {
      if (typeof recipientOrPredicate === "string") {
        const target = recipientOrPredicate.toLowerCase();
        failurePredicates.push((m) => m.to.toLowerCase() === target);
      } else {
        failurePredicates.push(recipientOrPredicate);
      }
    },
    optOut(recipient) {
      optedOutRecipients.add(recipient.toLowerCase());
    },
    clear() {
      messages.length = 0;
      optedOutRecipients.clear();
      failurePredicates.length = 0;
    },
    async send(message) {
      const id = randomUUID();
      const sentAt = clock.now();

      if (optedOutRecipients.has(message.to.toLowerCase())) {
        const record: RecordedNotification = {
          ...message,
          id,
          status: "opted_out",
          sentAt,
          error: "Recipient opted out (STOP)",
        };
        messages.push(record);
        return { status: "opted_out", error: record.error };
      }

      if (failurePredicates.some((predicate) => predicate(message))) {
        const record: RecordedNotification = {
          ...message,
          id,
          status: "failed",
          sentAt,
          error: "Simulated delivery failure",
        };
        messages.push(record);
        return { status: "failed", error: record.error };
      }

      const record: RecordedNotification = {
        ...message,
        id,
        status: "sent",
        sentAt,
      };
      messages.push(record);
      return { status: "sent", providerMessageId: id };
    },
  };
}

const KEY = Symbol.for("drawsheet.notifications");
const MEMORY_KEY = Symbol.for("drawsheet.notifications.memory");
const transportStore = globalThis as Record<symbol, NotificationTransport | undefined>;
const memoryStore = globalThis as Record<symbol, MemoryNotificationTransport | undefined>;

/** Shared in-memory notification sink for tests, E2E inspection, and local dev fallback. */
export function getMemoryNotificationTransport(): MemoryNotificationTransport {
  let transport = memoryStore[MEMORY_KEY];
  if (!transport) {
    transport = createMemoryNotificationTransport();
    memoryStore[MEMORY_KEY] = transport;
  }
  return transport;
}

/** Shared app notification transport: uses Nightmail when configured, otherwise falls back to memory. */
export function getNotificationTransport(): NotificationTransport {
  let transport = transportStore[KEY];
  if (!transport) {
    const nightmail = nightmailConfigFromEnv();
    transport = nightmail ? createNightmailTransport(nightmail) : getMemoryNotificationTransport();
    transportStore[KEY] = transport;
  }
  return transport;
}

export function resetNotificationTransportForTests(): void {
  delete transportStore[KEY];
  delete memoryStore[MEMORY_KEY];
}
