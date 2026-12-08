import { resolve } from "node:path";
import type {
  ForgotPasswordInput,
  ResetPasswordInput,
  SignInInput,
  SignUpInput,
} from "#/features/auth/auth.schema.ts";
import {
  forgotPasswordSchema,
  resetPasswordSchema,
  signInSchema,
  signUpSchema,
} from "#/features/auth/auth.schema.ts";
import type { OrganizerSession } from "#/features/auth/auth.server.ts";
import {
  getSessionOrganizer,
  requestOrganizerPasswordReset,
  requireOrganizer,
  resetOrganizerPassword,
  signInOrganizer,
  signOutOrganizer,
  signUpOrganizer,
} from "#/features/auth/auth.server.ts";
import type { FakeClock } from "./clock.ts";
import { createFakeClock } from "./clock.ts";
import type { Auth } from "./create-auth.ts";
import { createAuth } from "./create-auth.ts";
import type { Db, Sqlite } from "./db.ts";
import { createDb, openSqlite } from "./db.ts";
import { runMigrations } from "./migrate.ts";
import type { MemoryNotificationTransport } from "./notifications.ts";
import { createMemoryNotificationTransport } from "./notifications.ts";

const MIGRATIONS_FOLDER = resolve(import.meta.dirname, "../../drizzle");
const TEST_AUTH_SECRET = "drawsheet-test-secret-key-at-least-32-chars";

class CookieJar {
  private readonly cookies = new Map<string, string>();

  applyFromHeaders(responseHeaders: Headers): void {
    const setCookies = responseHeaders.getSetCookie();
    const entries =
      setCookies.length > 0
        ? setCookies
        : responseHeaders.get("set-cookie")
          ? [responseHeaders.get("set-cookie") ?? ""]
          : [];

    for (const raw of entries) {
      const firstPart = raw.split(";")[0]?.trim();
      if (!firstPart) {
        continue;
      }
      const eqIndex = firstPart.indexOf("=");
      if (eqIndex <= 0) {
        continue;
      }
      const name = firstPart.slice(0, eqIndex).trim();
      const value = firstPart.slice(eqIndex + 1).trim();
      if (value === "" || raw.toLowerCase().includes("max-age=0")) {
        this.cookies.delete(name);
      } else {
        this.cookies.set(name, value);
      }
    }
  }

  toHeaders(): Headers {
    const headers = new Headers();
    if (this.cookies.size > 0) {
      const serialized = Array.from(this.cookies.entries())
        .map(([k, v]) => `${k}=${v}`)
        .join("; ");
      headers.set("cookie", serialized);
    }
    return headers;
  }
}

export type TestVisitor = {
  getSessionOrganizer(): Promise<OrganizerSession | null>;
  requireOrganizer(): Promise<OrganizerSession>;
  signUp(input: SignUpInput): Promise<{ organizer: OrganizerSession }>;
  signIn(input: SignInInput): Promise<{ organizer: OrganizerSession }>;
  signOut(): Promise<void>;
  requestPasswordReset(input: ForgotPasswordInput): Promise<void>;
  resetPassword(input: ResetPasswordInput): Promise<void>;
};

export type TestHarness = TestVisitor & {
  readonly db: Db;
  readonly sqlite: Sqlite;
  readonly auth: Auth;
  readonly clock: FakeClock;
  readonly notifications: MemoryNotificationTransport;
  createVisitor(): TestVisitor;
  close(): void;
};

function createVisitor(auth: Auth): TestVisitor {
  const jar = new CookieJar();

  return {
    getSessionOrganizer: () => getSessionOrganizer(auth, jar.toHeaders()),
    requireOrganizer: () => requireOrganizer(auth, jar.toHeaders()),
    async signUp(input: SignUpInput) {
      const parsed = signUpSchema.parse(input);
      const result = await signUpOrganizer(auth, parsed, jar.toHeaders());
      jar.applyFromHeaders(result.headers);
      return { organizer: result.organizer };
    },
    async signIn(input: SignInInput) {
      const parsed = signInSchema.parse(input);
      const result = await signInOrganizer(auth, parsed, jar.toHeaders());
      jar.applyFromHeaders(result.headers);
      return { organizer: result.organizer };
    },
    async signOut() {
      const result = await signOutOrganizer(auth, jar.toHeaders());
      jar.applyFromHeaders(result.headers);
    },
    async requestPasswordReset(input: ForgotPasswordInput) {
      const parsed = forgotPasswordSchema.parse(input);
      await requestOrganizerPasswordReset(auth, parsed);
    },
    async resetPassword(input: ResetPasswordInput) {
      const parsed = resetPasswordSchema.parse(input);
      await resetOrganizerPassword(auth, parsed);
    },
  };
}

export function createTestHarness(options?: {
  now?: Date | string;
  baseURL?: string;
}): TestHarness {
  const sqlite = openSqlite(":memory:");
  const db = createDb(sqlite);
  runMigrations(sqlite, db, { migrationsFolder: MIGRATIONS_FOLDER });

  const clock = createFakeClock(options?.now ?? "2026-04-01T12:00:00.000Z");
  const notifications = createMemoryNotificationTransport(clock);
  const auth = createAuth({
    db,
    baseURL: options?.baseURL ?? "http://localhost:3000",
    secret: TEST_AUTH_SECRET,
    notifications,
    clock,
  });

  const primary = createVisitor(auth);

  return {
    db,
    sqlite,
    auth,
    clock,
    notifications,
    ...primary,
    createVisitor: () => createVisitor(auth),
    close: () => sqlite.close(),
  };
}
