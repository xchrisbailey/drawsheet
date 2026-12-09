import { createFileRoute } from "@tanstack/react-router";
import { systemClock } from "#/server/clock.ts";
import { getDatabase } from "#/server/db.ts";
import { baseUrl, twilioConfigFromEnv } from "#/server/env.ts";
import { handleTwilioInboundWebhook } from "#/server/twilio-webhook.ts";

export const Route = createFileRoute("/api/webhooks/twilio")({
  server: {
    handlers: {
      POST: ({ request }) =>
        handleTwilioInboundWebhook(request, {
          db: getDatabase().db,
          clock: systemClock,
          twilioConfig: twilioConfigFromEnv(),
          appBaseUrl: baseUrl(),
        }),
    },
  },
});
