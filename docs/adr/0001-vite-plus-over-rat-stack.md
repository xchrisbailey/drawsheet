# Use Vite+ with TanStack Start and SQLite instead of Rat Stack

Bedrock defaults full-stack web apps with a database, auth, and durable state to Rat Stack (Cloudflare Workers, Durable Objects, Foldkit, and Effect UI). We chose **Vite+ with TanStack Start, React, ui-sdk, Drizzle ORM on SQLite, and Better Auth** instead, because it keeps the moving parts small, aligns with the React + TanStack + ui-sdk stack used across our other web projects, and lets us defer the deployment target while keeping Cloudflare (via Alchemy and D1) open.

## Considered Options

- **Rat Stack (Cloudflare Workers / Durable Objects / Foldkit / Effect UI):** Strong built-in fit for Cloudflare hosting and durable per-league-day reminder timers, but introduces Foldkit, Effect UI, and monorepo overhead we don't want for v1.
- **Vite+ with Postgres:** Familiar from other self-hosted VPS projects, but commits earlier to a Postgres host instead of keeping SQLite/D1 portability open while deployment is undecided.

## Consequences

- UI components use Bedrock tokens (`bedrock/design.css`, `bedrock/design.tailwind.css`) with `@ui-sdk/react` wrappers in `src/components/ui/` and the **Katagami** font set.
- Database schemas and migrations stay SQLite-compatible via Drizzle ORM so moving from local `better-sqlite3` to Cloudflare D1 later only requires swapping the async driver and batch adapter rather than rewriting the schema.
