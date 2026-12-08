import { tanstackStartCookies } from "better-auth/tanstack-start";
import { systemClock } from "./clock.ts";
import type { Auth } from "./create-auth.ts";
import { createAuth } from "./create-auth.ts";
import { getDatabase } from "./db.ts";
import {
  authSecret,
  baseUrl,
  dataDir,
  ipAddressHeadersFromEnv,
  trustedOriginsFromEnv,
  trustedProxiesFromEnv,
} from "./env.ts";
import { getNotificationTransport } from "./notifications.ts";

export { createAuth } from "./create-auth.ts";
export type { Auth } from "./create-auth.ts";

const KEY = Symbol.for("drawsheet.auth");
const store = globalThis as Record<symbol, Auth | undefined>;

export function getAuth(): Auth {
  let auth = store[KEY];
  if (!auth) {
    auth = createAuth({
      db: getDatabase().db,
      baseURL: baseUrl(),
      secret: authSecret(dataDir()),
      notifications: getNotificationTransport(),
      clock: systemClock,
      trustedOrigins: trustedOriginsFromEnv(),
      ipAddressHeaders: ipAddressHeadersFromEnv(),
      trustedProxies: trustedProxiesFromEnv(),
      // Must remain the final plugin so TanStack Start cookie writes happen after auth hooks.
      plugins: [tanstackStartCookies()],
    });
    store[KEY] = auth;
  }
  return auth;
}
