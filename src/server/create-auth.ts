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
  trustedOrigins?: Array<string>;
  ipAddressHeaders?: Array<string>;
  trustedProxies?: Array<string>;
  rateLimitEnabled?: boolean;
  /** Extra plugins; runtime app adds `tanstackStartCookies()` last. */
  plugins?: Array<BetterAuthPlugin>;
};

export function createAuth({
  db,
  baseURL,
  secret,
  notifications,
  clock = systemClock,
  trustedOrigins = [],
  ipAddressHeaders = [],
  trustedProxies = [],
  rateLimitEnabled = true,
  plugins = [],
}: CreateAuthOptions) {
  const configuredTrustedOrigins = Array.from(new Set([baseURL, ...trustedOrigins]));
  const advanced: NonNullable<Parameters<typeof betterAuth>[0]["advanced"]> = {
    useSecureCookies:
      baseURL.startsWith("https://") ||
      (process.env.NODE_ENV === "production" &&
        process.env.DRAWSHEET_E2E_TEST_MODE !== "1" &&
        process.env.DRAWSHEET_ALLOW_INSECURE_HTTP !== "1"),
  };
  if (ipAddressHeaders.length > 0 || trustedProxies.length > 0) {
    const ipAddressConfig: NonNullable<typeof advanced.ipAddress> = {};
    if (ipAddressHeaders.length > 0) {
      ipAddressConfig.ipAddressHeaders = ipAddressHeaders;
    }
    if (trustedProxies.length > 0) {
      ipAddressConfig.trustedProxies = trustedProxies;
    }
    advanced.ipAddress = ipAddressConfig;
  }

  return betterAuth({
    appName: "Drawsheet",
    baseURL,
    secret,
    trustedOrigins: configuredTrustedOrigins,
    database: drizzleAdapter(db, { provider: "sqlite", schema }),
    user: {
      additionalFields: {
        // Server-only roles: never accepted from client requests. New
        // accounts start without roles and receive them from trusted server
        // code after sign-up or an explicit activation.
        isOrganizer: {
          type: "boolean",
          required: true,
          defaultValue: false,
          input: false,
        },
        isPlayer: {
          type: "boolean",
          required: true,
          defaultValue: false,
          input: false,
        },
      },
    },
    emailAndPassword: {
      enabled: true,
      requireEmailVerification: false,
      minPasswordLength: 8,
      revokeSessionsOnPasswordReset: true,
      async sendResetPassword({ user, url }) {
        await notifications.send({
          to: user.email,
          channel: "email",
          type: "password_reset",
          subject: "Reset your Drawsheet password",
          body: `Reset your Drawsheet password by opening this link: ${url}`,
          links: [{ label: "Reset password", url }],
          metadata: {
            userId: user.id,
            dispatchedAt: clock.now().toISOString(),
          },
        });
      },
    },
    verification: {
      storeIdentifier: "hashed",
    },
    session: {
      expiresIn: 60 * 60 * 24 * 30,
      updateAge: 60 * 60 * 24,
    },
    rateLimit: {
      enabled: rateLimitEnabled,
      storage: "memory",
    },
    advanced,
    plugins,
  });
}

export type Auth = ReturnType<typeof createAuth>;
