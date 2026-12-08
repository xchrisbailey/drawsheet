import { createFileRoute } from "@tanstack/react-router";
import { handleE2eNotificationsRequest } from "#/server/e2e-notifications.ts";
import { getNotificationTransport } from "#/server/notifications.ts";

export const Route = createFileRoute("/api/test/notifications")({
  server: {
    handlers: {
      GET: ({ request }) => handleE2eNotificationsRequest(request, getNotificationTransport()),
      DELETE: ({ request }) => handleE2eNotificationsRequest(request, getNotificationTransport()),
    },
  },
});
