import { drizzleAdapter } from "@better-auth/drizzle-adapter";
import type { BetterAuthPlugin } from "better-auth";
import { betterAuth } from "better-auth";
import type { Clock } from "./clock.ts";
import { systemClock } from "./clock.ts";
import type { Db } from "./db.ts";
import type { NotificationTransport } from "./notifications.ts";
import { schema } from "./schema.ts";

export type CreateAuthOptions = {
  db: Db;
  baseURL: string;
  secret: string;
  notifications: NotificationTransport;
  clock?: Clock;
  /** Extra plugins; runtime app adds `tanstackStartCookies()` last. */
  plugins?: Array<BetterAuthPlugin>;
};

export function createAuth({
  db,
  baseURL,
  secret,
  notifications,
  clock = systemClock,
  plugins = [],
}: CreateAuthOptions) {
  return betterAuth({
    baseURL,
    secret,
    database: drizzleAdapter(db, { provider: "sqlite", schema }),
    emailAndPassword: {
      enabled: true,
      requireEmailVerification: false,
      minPasswordLength: 8,
      async sendResetPassword({ user, url, token }) {
        await notifications.send({
          to: user.email,
          channel: "email",
          type: "password_reset",
          subject: "Reset your Drawsheet password",
          body: `Reset your Drawsheet password by opening this link: ${url}`,
          links: [{ label: "Reset password", url }],
          metadata: {
            userId: user.id,
            token,
            dispatchedAt: clock.now().toISOString(),
          },
        });
      },
    },
    session: {
      expiresIn: 60 * 60 * 24 * 30,
      updateAge: 60 * 60 * 24,
    },
    advanced: {
      useSecureCookies: baseURL.startsWith("https://"),
    },
    plugins,
  });
}

export type Auth = ReturnType<typeof createAuth>;
