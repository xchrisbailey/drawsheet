import { randomBytes } from "node:crypto";
import { existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { join, resolve } from "node:path";

const MIN_AUTH_SECRET_LENGTH = 32;

function isStrictProduction(env: NodeJS.ProcessEnv): boolean {
  return env.NODE_ENV === "production" && env.DRAWSHEET_E2E_TEST_MODE !== "1";
}

export function parseCsvEnv(raw: string | undefined): Array<string> {
  if (!raw) {
    return [];
  }
  return raw
    .split(",")
    .map((item) => item.trim())
    .filter((item) => item.length > 0);
}

export function dataDir(env: NodeJS.ProcessEnv = process.env): string {
  return resolve(env.DRAWSHEET_DATA_DIR || "./data");
}

export function baseUrl(env: NodeJS.ProcessEnv = process.env): string {
  const configured = (env.BETTER_AUTH_URL || env.DRAWSHEET_BASE_URL || "").trim();
  if (!configured) {
    if (isStrictProduction(env)) {
      throw new Error("BETTER_AUTH_URL (or DRAWSHEET_BASE_URL) must be configured in production.");
    }
    return "http://localhost:3000";
  }

  let parsed: URL;
  try {
    parsed = new URL(configured);
  } catch {
    throw new Error(`Invalid BETTER_AUTH_URL: ${configured}`);
  }

  if (
    isStrictProduction(env) &&
    parsed.protocol !== "https:" &&
    env.DRAWSHEET_ALLOW_INSECURE_HTTP !== "1"
  ) {
    throw new Error(
      "BETTER_AUTH_URL must use https:// in production (set DRAWSHEET_ALLOW_INSECURE_HTTP=1 only behind TLS termination on a private network).",
    );
  }

  return parsed.origin;
}

export function authSecret(dir: string, env: NodeJS.ProcessEnv = process.env): string {
  const fromEnv = (env.BETTER_AUTH_SECRET || env.DRAWSHEET_AUTH_SECRET || "").trim();
  if (fromEnv) {
    if (fromEnv.length < MIN_AUTH_SECRET_LENGTH) {
      throw new Error(
        `BETTER_AUTH_SECRET must be at least ${MIN_AUTH_SECRET_LENGTH} characters long.`,
      );
    }
    return fromEnv;
  }

  if (isStrictProduction(env)) {
    throw new Error(
      "BETTER_AUTH_SECRET (or DRAWSHEET_AUTH_SECRET) must be configured in production.",
    );
  }

  const secretPath = join(dir, ".auth-secret");
  if (existsSync(secretPath)) {
    const existing = readFileSync(secretPath, "utf8").trim();
    if (existing.length >= MIN_AUTH_SECRET_LENGTH) {
      return existing;
    }
  }

  mkdirSync(dir, { recursive: true });
  const generated = randomBytes(32).toString("hex");
  try {
    writeFileSync(secretPath, `${generated}\n`, { mode: 0o600, flag: "wx" });
    return generated;
  } catch (error) {
    if (
      error &&
      typeof error === "object" &&
      "code" in error &&
      error.code === "EEXIST" &&
      existsSync(secretPath)
    ) {
      const existing = readFileSync(secretPath, "utf8").trim();
      if (existing.length >= MIN_AUTH_SECRET_LENGTH) {
        return existing;
      }
    }
    throw error;
  }
}

export function trustedOriginsFromEnv(env: NodeJS.ProcessEnv = process.env): Array<string> {
  return parseCsvEnv(env.BETTER_AUTH_TRUSTED_ORIGINS);
}

export function ipAddressHeadersFromEnv(env: NodeJS.ProcessEnv = process.env): Array<string> {
  return parseCsvEnv(env.IP_ADDRESS_HEADERS);
}

export function trustedProxiesFromEnv(env: NodeJS.ProcessEnv = process.env): Array<string> {
  return parseCsvEnv(env.TRUSTED_PROXIES);
}

export type NightmailConfig = {
  apiKey: string;
  from: string;
  baseUrl: string;
  replyTo?: string;
};

const DEFAULT_NIGHTMAIL_BASE_URL = "https://nightmail.dev";

function stripTrailingSlashes(value: string): string {
  let normalized = value;
  while (normalized.endsWith("/")) {
    normalized = normalized.slice(0, -1);
  }
  return normalized;
}

/**
 * Reads optional Nightmail API settings.
 * Returns null locally/in E2E so notification callers fall back to the in-memory sink.
 */
export function nightmailConfigFromEnv(
  env: NodeJS.ProcessEnv = process.env,
): NightmailConfig | null {
  if (env.DRAWSHEET_E2E_TEST_MODE === "1") {
    return null;
  }

  const apiKey = (env.NIGHTMAIL_API_KEY || "").trim();
  const from = (env.NIGHTMAIL_FROM || "").trim();

  if (!apiKey && !from) {
    return null;
  }

  if (!apiKey || !from) {
    throw new Error(
      "NIGHTMAIL_API_KEY and NIGHTMAIL_FROM must both be configured when enabling Nightmail.",
    );
  }

  const rawBaseUrl = (env.NIGHTMAIL_BASE_URL || "").trim() || DEFAULT_NIGHTMAIL_BASE_URL;
  let parsed: URL;
  try {
    parsed = new URL(rawBaseUrl);
  } catch {
    throw new Error(`Invalid NIGHTMAIL_BASE_URL: ${rawBaseUrl}`);
  }

  if (parsed.protocol !== "http:" && parsed.protocol !== "https:") {
    throw new Error(`Invalid NIGHTMAIL_BASE_URL protocol: ${parsed.protocol}`);
  }

  if (
    isStrictProduction(env) &&
    parsed.protocol !== "https:" &&
    env.DRAWSHEET_ALLOW_INSECURE_HTTP !== "1"
  ) {
    throw new Error(
      "NIGHTMAIL_BASE_URL must use https:// in production (set DRAWSHEET_ALLOW_INSECURE_HTTP=1 only on private networks).",
    );
  }

  const config: NightmailConfig = {
    apiKey,
    from,
    baseUrl: stripTrailingSlashes(parsed.toString()),
  };

  const replyTo = (env.NIGHTMAIL_REPLY_TO || "").trim();
  if (replyTo) {
    config.replyTo = replyTo;
  }

  return config;
}
