import type { NotificationChannel } from "#/server/notifications.ts";
import type { PlayerNotificationChannel } from "#/server/schema.ts";

export function getPreferredChannels(
  preferredChannel: PlayerNotificationChannel,
): Array<NotificationChannel> {
  if (preferredChannel === "both") {
    return ["sms", "email"];
  }
  return [preferredChannel];
}
