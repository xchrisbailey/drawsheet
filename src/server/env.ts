import { randomBytes } from "node:crypto";
import { existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { join, resolve } from "node:path";

export function dataDir(): string {
  return resolve(process.env.DRAWSHEET_DATA_DIR || "./data");
}

export function baseUrl(): string {
  return process.env.BETTER_AUTH_URL || process.env.DRAWSHEET_BASE_URL || "http://localhost:3000";
}

export function authSecret(dir: string): string {
  const fromEnv = process.env.BETTER_AUTH_SECRET || process.env.DRAWSHEET_AUTH_SECRET;
  if (fromEnv) {
    return fromEnv;
  }

  const secretPath = join(dir, ".auth-secret");
  if (existsSync(secretPath)) {
    const existing = readFileSync(secretPath, "utf8").trim();
    if (existing.length >= 32) {
      return existing;
    }
  }

  mkdirSync(dir, { recursive: true });
  const generated = randomBytes(32).toString("hex");
  writeFileSync(secretPath, `${generated}\n`, { mode: 0o600 });
  return generated;
}
