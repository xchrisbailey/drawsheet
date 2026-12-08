import type { Clock } from "./clock.ts";
import { systemClock } from "./clock.ts";
import { ipAddressHeadersFromEnv, trustedProxiesFromEnv } from "./env.ts";
import { AppError } from "./errors.ts";

export type RateLimitBucket = {
  count: number;
  resetAtMs: number;
};

export type RateLimiterOptions = {
  clock?: Clock;
  maxEntries?: number;
};

export type RateLimitRule = {
  windowMs: number;
  maxAttempts: number;
};

export type RateLimitConsumeResult = {
  allowed: boolean;
  retryAfterSeconds: number;
};

/**
 * Simple in-memory fixed-window rate limiter with bounded bucket storage and
 * injectable clock for deterministic testing.
 */
export class RateLimiter {
  private readonly buckets = new Map<string, RateLimitBucket>();
  private readonly clock: Clock;
  private readonly maxEntries: number;

  constructor(options: RateLimiterOptions = {}) {
    this.clock = options.clock ?? systemClock;
    this.maxEntries = options.maxEntries ?? 10_000;
  }

  consume(key: string, rule: RateLimitRule): RateLimitConsumeResult {
    const nowMs = this.clock.now().getTime();
    const existing = this.buckets.get(key);

    if (!existing || nowMs >= existing.resetAtMs) {
      if (this.buckets.size >= this.maxEntries) {
        this.pruneExpired(nowMs);
      }
      if (this.buckets.size >= this.maxEntries) {
        const oldestKey = this.buckets.keys().next().value;
        if (oldestKey !== undefined) {
          this.buckets.delete(oldestKey);
        }
      }
      this.buckets.set(key, { count: 1, resetAtMs: nowMs + rule.windowMs });
      return { allowed: true, retryAfterSeconds: Math.ceil(rule.windowMs / 1000) };
    }

    if (existing.count >= rule.maxAttempts) {
      const retryAfterSeconds = Math.max(1, Math.ceil((existing.resetAtMs - nowMs) / 1000));
      return { allowed: false, retryAfterSeconds };
    }

    existing.count += 1;
    return {
      allowed: true,
      retryAfterSeconds: Math.max(1, Math.ceil((existing.resetAtMs - nowMs) / 1000)),
    };
  }

  assertAllowed(key: string, rule: RateLimitRule, message?: string): void {
    const outcome = this.consume(key, rule);
    if (!outcome.allowed) {
      throw new AppError(
        "TOO_MANY_REQUESTS",
        message ??
          `Too many attempts. Try again in ${outcome.retryAfterSeconds} second${outcome.retryAfterSeconds === 1 ? "" : "s"}.`,
      );
    }
  }

  clear(): void {
    this.buckets.clear();
  }

  private pruneExpired(nowMs: number): void {
    for (const [key, bucket] of this.buckets) {
      if (nowMs >= bucket.resetAtMs) {
        this.buckets.delete(key);
      }
    }
  }
}

export function resolveRateLimitClientIp(
  headers: Headers,
  env: NodeJS.ProcessEnv = process.env,
): string {
  const trustedProxies = trustedProxiesFromEnv(env);
  if (trustedProxies.length === 0) {
    return "direct";
  }
  const configuredHeaders = ipAddressHeadersFromEnv(env);
  const candidates = configuredHeaders.length > 0 ? configuredHeaders : ["x-forwarded-for"];
  for (const headerName of candidates) {
    const raw = headers.get(headerName);
    if (!raw) {
      continue;
    }
    const first = raw.split(",")[0]?.trim();
    if (first) {
      return first;
    }
  }
  return "direct";
}

export type AuthRateLimitAction =
  | "sign_in"
  | "sign_up"
  | "password_reset_request"
  | "password_reset";

const AUTH_RATE_LIMITS: Record<
  AuthRateLimitAction,
  { ipRule: RateLimitRule; targetRule?: RateLimitRule }
> = {
  sign_in: {
    ipRule: { windowMs: 60_000, maxAttempts: 20 },
    targetRule: { windowMs: 60_000, maxAttempts: 8 },
  },
  sign_up: {
    ipRule: { windowMs: 60_000, maxAttempts: 12 },
    targetRule: { windowMs: 60_000, maxAttempts: 5 },
  },
  password_reset_request: {
    ipRule: { windowMs: 60_000, maxAttempts: 10 },
    targetRule: { windowMs: 60_000, maxAttempts: 4 },
  },
  password_reset: {
    ipRule: { windowMs: 60_000, maxAttempts: 10 },
  },
};

export function enforceAuthRateLimit(
  limiter: RateLimiter,
  action: AuthRateLimitAction,
  headers: Headers,
  targetIdentifier?: string,
  env: NodeJS.ProcessEnv = process.env,
): void {
  const config = AUTH_RATE_LIMITS[action];
  const clientIp = resolveRateLimitClientIp(headers, env);
  limiter.assertAllowed(`${action}:ip:${clientIp}`, config.ipRule);
  if (config.targetRule && targetIdentifier) {
    limiter.assertAllowed(
      `${action}:target:${targetIdentifier.trim().toLowerCase()}`,
      config.targetRule,
    );
  }
}

const AUTH_LIMITER_KEY = Symbol.for("drawsheet.authRateLimiter");
const globalStore = globalThis as Record<symbol, RateLimiter | undefined>;

export function getAuthRateLimiter(): RateLimiter {
  let limiter = globalStore[AUTH_LIMITER_KEY];
  if (!limiter) {
    limiter = new RateLimiter({ clock: systemClock });
    globalStore[AUTH_LIMITER_KEY] = limiter;
  }
  return limiter;
}
