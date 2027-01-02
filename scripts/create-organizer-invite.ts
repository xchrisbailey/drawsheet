import { mkdirSync } from "node:fs";
import { resolve } from "node:path";
import { parseArgs } from "node:util";
import { createOrganizerInvite } from "#/features/auth/organizer-invites.server.ts";
import { systemClock } from "#/server/clock.ts";
import { createDb, dbPath, openSqlite } from "#/server/db.ts";
import { baseUrl, dataDir } from "#/server/env.ts";
import { AppError, toAppError } from "#/server/errors.ts";
import { runMigrations } from "#/server/migrate.ts";

const MIGRATIONS_FOLDER = resolve(import.meta.dirname, "../drizzle");

export type CliOptions = {
  email?: string;
  expiresInDays?: number;
  note?: string;
  baseURL?: string;
  dataDir?: string;
  json: boolean;
  help: boolean;
};

const USAGE_TEXT = [
  "Usage: node scripts/create-organizer-invite.ts [options]",
  "",
  "Mint a single-use platform Organizer invite link.",
  "",
  "Options:",
  "  --email <address>     Restrict the invite to a specific email address",
  "  --expires-days <n>    Days until expiry (integer 1-90, default: 7)",
  "  --note <text>         Optional internal note (max 240 chars)",
  "  --base-url <url>      Base URL for the printed invite link (defaults to BETTER_AUTH_URL)",
  "  --data-dir <path>     SQLite data directory (defaults to DRAWSHEET_DATA_DIR or ./data)",
  "  --json                Output invite metadata as JSON",
  "  -h, --help            Show this help text",
  "",
].join("\n");

export function parseCreateOrganizerInviteArgs(argv: ReadonlyArray<string>): CliOptions {
  // pnpm forwards a literal leading "--" when invoked as `pnpm organizer:invite -- --email ...`.
  const args = argv[0] === "--" ? argv.slice(1) : [...argv];
  const parsed = parseArgs({
    args,
    options: {
      email: { type: "string" },
      "expires-days": { type: "string" },
      note: { type: "string" },
      "base-url": { type: "string" },
      "data-dir": { type: "string" },
      json: { type: "boolean", default: false },
      help: { type: "boolean", short: "h", default: false },
    },
    strict: true,
    allowPositionals: false,
  });

  const { values } = parsed;
  let email: string | undefined;
  if (values.email !== undefined) {
    const trimmed = values.email.trim();
    if (trimmed.length === 0) {
      throw new Error("--email cannot be empty.");
    }
    email = trimmed;
  }

  let expiresInDays: number | undefined;
  if (values["expires-days"] !== undefined) {
    const raw = values["expires-days"].trim();
    if (!/^\d+$/.test(raw)) {
      throw new Error("--expires-days must be a whole number between 1 and 90.");
    }
    const n = Number.parseInt(raw, 10);
    if (!Number.isSafeInteger(n) || n < 1 || n > 90) {
      throw new Error("--expires-days must be a whole number between 1 and 90.");
    }
    expiresInDays = n;
  }

  let resolvedBaseURL: string | undefined;
  if (values["base-url"] !== undefined) {
    const raw = values["base-url"].trim();
    if (raw.length === 0) {
      throw new Error("--base-url cannot be empty.");
    }
    let url: URL;
    try {
      url = new URL(raw);
    } catch {
      throw new Error(`Invalid --base-url: ${raw}`);
    }
    if (url.protocol !== "http:" && url.protocol !== "https:") {
      throw new Error(`--base-url must use http:// or https://: ${raw}`);
    }
    resolvedBaseURL = url.origin;
  }

  let resolvedDataDir: string | undefined;
  if (values["data-dir"] !== undefined) {
    const trimmed = values["data-dir"].trim();
    if (trimmed.length === 0) {
      throw new Error("--data-dir cannot be empty.");
    }
    resolvedDataDir = trimmed;
  }

  return {
    email,
    expiresInDays,
    note: values.note?.trim() || undefined,
    baseURL: resolvedBaseURL,
    dataDir: resolvedDataDir,
    json: values.json === true,
    help: values.help === true,
  };
}

function formatCliError(error: unknown): string {
  if (error instanceof AppError) {
    return toAppError(error).message;
  }
  if (error instanceof Error) {
    return error.message;
  }
  return String(error);
}

export async function runCreateOrganizerInviteCli(
  argv: ReadonlyArray<string>,
  io: {
    stdout: (chunk: string) => void;
    stderr: (chunk: string) => void;
    env?: NodeJS.ProcessEnv;
  } = {
    stdout: (chunk) => {
      process.stdout.write(chunk);
    },
    stderr: (chunk) => {
      process.stderr.write(chunk);
    },
    env: process.env,
  },
): Promise<number> {
  let options: CliOptions;
  try {
    options = parseCreateOrganizerInviteArgs(argv);
  } catch (error) {
    io.stderr(`${error instanceof Error ? error.message : String(error)}\n\n${USAGE_TEXT}`);
    return 1;
  }

  if (options.help) {
    io.stdout(USAGE_TEXT);
    return 0;
  }

  let sqlite: ReturnType<typeof openSqlite> | undefined;
  try {
    const env = io.env ?? process.env;
    const resolvedDataDir = options.dataDir ? resolve(options.dataDir) : dataDir(env);
    const resolvedBaseURL = options.baseURL ?? baseUrl(env);

    mkdirSync(resolvedDataDir, { recursive: true });
    sqlite = openSqlite(dbPath(resolvedDataDir));
    const db = createDb(sqlite);

    runMigrations(sqlite, db, { migrationsFolder: MIGRATIONS_FOLDER });
    const created = await createOrganizerInvite(
      db,
      systemClock,
      {
        email: options.email,
        expiresInDays: options.expiresInDays,
        note: options.note,
      },
      resolvedBaseURL,
    );

    if (options.json) {
      io.stdout(
        `${JSON.stringify({
          id: created.invite.id,
          inviteUrl: created.inviteUrl,
          invitePath: created.invitePath,
          email: created.invite.email,
          note: created.invite.note,
          expiresAt: created.invite.expiresAt.toISOString(),
        })}\n`,
      );
    } else {
      const lines = [
        "Organizer invite created (single-use):",
        `  URL:     ${created.inviteUrl}`,
        `  Expires: ${created.invite.expiresAt.toISOString()}`,
      ];
      if (created.invite.email) {
        lines.push(`  Email:   ${created.invite.email}`);
      }
      if (created.invite.note) {
        lines.push(`  Note:    ${created.invite.note}`);
      }
      io.stdout(`${lines.join("\n")}\n`);
    }
    return 0;
  } catch (error) {
    io.stderr(`${formatCliError(error)}\n`);
    return 1;
  } finally {
    sqlite?.close();
  }
}

const isMain =
  typeof process.argv[1] === "string" && resolve(process.argv[1]) === import.meta.filename;

if (isMain) {
  process.exitCode = await runCreateOrganizerInviteCli(process.argv.slice(2));
}
