# Twilio SMS transport and signed STOP/START opt-out webhooks

Drawsheet delivers **Availability** asks, reminders, **Lineup** notifications, and **Sub** invites to **Players** whose preferred notification channel includes SMS behind `NotificationTransport`. Rather than bundling Twilio's full Node SDK (which adds dependencies and node-specific HTTP agents ahead of a future move to Cloudflare Workers), Drawsheet calls Twilio's Messages REST endpoint over `fetch` (`src/server/twilio.ts`) alongside [Nightmail](0003-nightmail-transactional-email.md) through a multi-channel router in `src/server/notifications.ts`.

Inbound SMS replies (`STOP` / `START` keywords) are verified against `X-Twilio-Signature` (HMAC-SHA1 using `TWILIO_AUTH_TOKEN` against the server's configured `BETTER_AUTH_URL`) at `/api/webhooks/twilio` and update `player.smsOptedOut` in SQLite immediately.

## Considered Options

- **`twilio` official Node SDK:** Convenient helpers, but unnecessary bundle size for one `Messages.json` POST endpoint and webhook signature verification, and less portable to edge runtimes.
- **Direct REST `fetch` + `node:crypto` HMAC verification:** Zero added runtime dependencies, works on Node servers and Cloudflare Workers, and maps Twilio's unsubscribed error code (`21610`) directly to `"opted_out"`.

## Consequences

- Configuring `NIGHTMAIL_*` and `TWILIO_*` independently enables email-only, SMS-only, or dual-channel production delivery without code changes.
- Local development and `DRAWSHEET_E2E_TEST_MODE=1` continue routing both channels into the shared in-memory notification sink.
- Outbound SMS opt-outs (`21610`) and inbound Twilio `STOP`/`START` webhooks keep `player.smsOptedOut` synchronized with Twilio's suppression state.
