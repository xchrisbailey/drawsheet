# Transactional email via Nightmail HTTP API

Drawsheet sends **Organizer** password resets and accountless **Player** and **Sub** notifications behind `NotificationTransport`. Rather than bundling SMTP libraries (unavailable on edge runtimes like Cloudflare Workers) or taking on a multi-tier vendor subscription, Drawsheet wires [Nightmail](https://nightmail.dev) over `fetch` (`POST /v1/emails/send`) with `kind: "transactional"` and `tracking: false` (so capability-token magic links are never rewritten through click trackers). When `NIGHTMAIL_API_KEY` and `NIGHTMAIL_FROM` are unset, or in `DRAWSHEET_E2E_TEST_MODE=1`, `getNotificationTransport()` falls back to the in-memory sink.

## Considered Options

- **SMTP (`nodemailer`):** Works on Node servers, but relies on raw TCP sockets incompatible with edge/Worker deployments.
- **Nightmail TypeScript SDK (`@nightmail/sdk`) vs direct `fetch`:** Nightmail's REST send endpoint is a single `POST` call; direct `fetch` avoids adding a dependency and works identically on Node and Workers behind `NotificationTransport`.
- **SMS + Email together upfront:** Nightmail covers `"email"` only; `"sms"` remains a separate future adapter behind the same `NotificationTransport` interface.

## Consequences

- Enabling production email requires only `NIGHTMAIL_API_KEY` and a verified-domain `NIGHTMAIL_FROM` environment variable.
- Suppressed/unsubscribed recipient responses (`422 RECIPIENT_INELIGIBLE`) map to `"opted_out"` without throwing across batch **Availability** and **Lineup** dispatches.
- Swapping email providers or adding an SMS adapter later touches only `src/server/notifications.ts` and a small transport module.
