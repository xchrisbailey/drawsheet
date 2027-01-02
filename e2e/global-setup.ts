import type { ChildProcess } from "node:child_process";
import { spawn } from "node:child_process";
import { randomBytes } from "node:crypto";
import { existsSync, mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";

const PORT = 3100;
const BASE_URL = `http://localhost:${PORT}`;

/**
 * Starts the production Nitro server against an isolated temporary SQLite directory
 * with E2E notification inspection enabled via a per-run secret.
 */
export default async function globalSetup() {
  if (!existsSync(".output/server/index.mjs")) {
    throw new Error("No production build found. Run `vp build` first.");
  }

  const dataDir = mkdtempSync(join(tmpdir(), "drawsheet-e2e-"));
  const authSecret = randomBytes(32).toString("hex");
  const e2eSecret = randomBytes(24).toString("hex");

  process.env.DRAWSHEET_E2E_TEST_SECRET = e2eSecret;
  process.env.DRAWSHEET_E2E_DATA_DIR = dataDir;

  const server: ChildProcess = spawn("node", [".output/server/index.mjs"], {
    env: {
      ...process.env,
      NODE_ENV: "production",
      PORT: String(PORT),
      DRAWSHEET_DATA_DIR: dataDir,
      DRAWSHEET_BASE_URL: BASE_URL,
      BETTER_AUTH_URL: BASE_URL,
      DRAWSHEET_AUTH_SECRET: authSecret,
      DRAWSHEET_E2E_TEST_MODE: "1",
      DRAWSHEET_E2E_TEST_SECRET: e2eSecret,
      // Allow E2E specs to isolate per-spec rate-limit buckets via x-forwarded-for.
      TRUSTED_PROXIES: "127.0.0.1",
    },
    stdio: ["ignore", "pipe", "pipe"],
  });

  let logs = "";
  server.stdout?.on("data", (chunk: Buffer) => {
    logs += chunk.toString();
  });
  server.stderr?.on("data", (chunk: Buffer) => {
    logs += chunk.toString();
  });

  let exitedEarly = false;
  server.once("exit", (code) => {
    exitedEarly = true;
    logs += `\nServer exited unexpectedly with code ${String(code)}`;
  });

  const deadline = Date.now() + 30_000;
  let ready = false;
  while (Date.now() < deadline) {
    if (exitedEarly) {
      throw new Error(`E2E server failed to start:\n${logs}`);
    }
    try {
      const res = await fetch(`${BASE_URL}/sign-in`);
      if (res.ok) {
        ready = true;
        break;
      }
    } catch {
      // Server still booting.
    }
    await new Promise<void>((resolve) => {
      setTimeout(resolve, 200);
    });
  }

  if (!ready) {
    server.kill();
    rmSync(dataDir, { recursive: true, force: true });
    throw new Error(`Timed out waiting for E2E server at ${BASE_URL}:\n${logs}`);
  }

  return () => {
    server.removeAllListeners("exit");
    server.kill();
    rmSync(dataDir, { recursive: true, force: true });
  };
}
