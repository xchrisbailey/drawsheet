import { createFileRoute } from "@tanstack/react-router";
import { handleE2eNotificationsRequest } from "#/server/e2e-notifications.ts";
import { getMemoryNotificationTransport } from "#/server/notifications.ts";

export const Route = createFileRoute("/api/test/notifications")({
  server: {
    handlers: {
      GET: ({ request }) =>
        handleE2eNotificationsRequest(request, getMemoryNotificationTransport()),
      DELETE: ({ request }) =>
        handleE2eNotificationsRequest(request, getMemoryNotificationTransport()),
    },
  },
});
