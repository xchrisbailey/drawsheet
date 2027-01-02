import { spawn, spawnSync } from "node:child_process";
import { randomBytes } from "node:crypto";
import { existsSync, mkdirSync, mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";
import { chromium } from "@playwright/test";
import {
  createOrganizerInvite,
  signUpWithOrganizerInvite,
} from "#/features/auth/organizer-invites.server.ts";
import { submitPlayerAvailability } from "#/features/availability/availability.server.ts";
import { createLeague } from "#/features/leagues/leagues.server.ts";
import {
  autoSuggestDraftLineup,
  publishLeagueDayLineup,
} from "#/features/lineups/lineups.server.ts";
import { createPlayer } from "#/features/players/players.server.ts";
import {
  assignPlayerToTeam,
  createSeason,
  createTeam,
  enrollPoolPlayers,
  generateTeamSchedule,
} from "#/features/seasons/seasons.server.ts";
import { systemClock } from "#/server/clock.ts";
import { createAuth } from "#/server/create-auth.ts";
import { createDb, openSqlite } from "#/server/db.ts";
import { runMigrations } from "#/server/migrate.ts";
import { createMemoryNotificationTransport } from "#/server/notifications.ts";

const PORT = 3105;
const BASE_URL = `http://localhost:${PORT}`;
const MIGRATIONS_FOLDER = resolve(import.meta.dirname, "../drizzle");
const SPEC_PATH = resolve(import.meta.dirname, "./specification.ts");
const RESULTS_DIR = resolve(import.meta.dirname, "../bombadil-results");

const SEED_ORGANIZER_EMAIL = "fuzz-organizer@example.com";
const SEED_ORGANIZER_PASSWORD = "drawsheet-fuzz-password";
const MS_PER_DAY = 86_400_000;

function isoDateDaysFromNow(baseDate: Date, offsetDays: number): string {
  const shifted = new Date(
    Date.UTC(baseDate.getUTCFullYear(), baseDate.getUTCMonth(), baseDate.getUTCDate()) +
      offsetDays * MS_PER_DAY,
  );
  return shifted.toISOString().slice(0, 10);
}

async function seedDatabase(dataDir: string, authSecret: string): Promise<void> {
  mkdirSync(dataDir, { recursive: true });
  const sqlite = openSqlite(join(dataDir, "drawsheet.db"));
  const db = createDb(sqlite);
  const notifications = createMemoryNotificationTransport(systemClock);

  try {
    runMigrations(sqlite, db, { migrationsFolder: MIGRATIONS_FOLDER });

    const auth = createAuth({
      db,
      baseURL: BASE_URL,
      secret: authSecret,
      notifications,
      clock: systemClock,
    });

    const invite = await createOrganizerInvite(
      db,
      systemClock,
      { email: SEED_ORGANIZER_EMAIL, note: "Bombadil seed organizer" },
      BASE_URL,
    );
    const signUpRes = await signUpWithOrganizerInvite(auth, db, systemClock, {
      name: "Fuzz Organizer",
      email: SEED_ORGANIZER_EMAIL,
      password: SEED_ORGANIZER_PASSWORD,
      token: invite.token,
    });
    const organizerId = signUpRes.organizer.id;

    // 1. Doubles Pool League with active Season, Pool Players, Subs, Availability, and published Lineup
    const poolLeague = await createLeague(db, systemClock, organizerId, {
      name: "Sunday Morning Doubles Pool",
      discipline: "doubles",
      format: "pool",
      timezone: "America/New_York",
      defaultVenue: "Central Park Courts",
      defaultCourtSlots: [
        { court: "Court 1", startTime: "09:00" },
        { court: "Court 2", startTime: "09:00" },
      ],
      defaultAskDaysBefore: 5,
      defaultReminderDaysBefore: 2,
    });

    const poolPlayerTokens: Array<string> = [];
    const poolPlayerIds: Array<string> = [];
    for (let i = 1; i <= 8; i += 1) {
      const p = await createPlayer(
        db,
        systemClock,
        organizerId,
        poolLeague.id,
        {
          name: `Pool Player ${i}`,
          email: `pool-player-${i}@example.com`,
          phone: null,
          preferredChannel: "email",
          skillLabel: i % 2 === 0 ? "4.0" : "3.5+",
          isSubList: false,
        },
        BASE_URL,
      );
      poolPlayerIds.push(p.id);
      if (p.magicToken) {
        poolPlayerTokens.push(p.magicToken);
      }
    }

    for (let i = 1; i <= 2; i += 1) {
      await createPlayer(
        db,
        systemClock,
        organizerId,
        poolLeague.id,
        {
          name: `Pool Sub ${i}`,
          email: `pool-sub-${i}@example.com`,
          phone: null,
          preferredChannel: "email",
          skillLabel: "4.0",
          isSubList: true,
        },
        BASE_URL,
      );
    }

    const seedNow = systemClock.now();
    const poolDay1 = isoDateDaysFromNow(seedNow, 3);
    const poolDay2 = isoDateDaysFromNow(seedNow, 10);
    const poolDay3 = isoDateDaysFromNow(seedNow, 17);
    const poolEnd = isoDateDaysFromNow(seedNow, 24);

    const poolSeason = await createSeason(
      db,
      systemClock,
      organizerId,
      poolLeague.id,
      {
        name: "Spring Pool 2026",
        startDate: poolDay1,
        endDate: poolEnd,
        initialDates: [poolDay1, poolDay2, poolDay3],
        includeSubList: true,
      },
      BASE_URL,
    );

    await enrollPoolPlayers(
      db,
      systemClock,
      organizerId,
      poolLeague.id,
      poolSeason.season.id,
      poolPlayerIds,
    );

    const firstDay = poolSeason.leagueDays[0];
    if (firstDay) {
      for (const token of poolPlayerTokens) {
        await submitPlayerAvailability(db, systemClock, {
          token,
          leagueDayId: firstDay.id,
          response: "yes",
        });
      }
      await autoSuggestDraftLineup(
        db,
        systemClock,
        organizerId,
        poolLeague.id,
        poolSeason.season.id,
        firstDay.id,
      );
      await publishLeagueDayLineup(
        db,
        systemClock,
        notifications,
        organizerId,
        poolLeague.id,
        poolSeason.season.id,
        firstDay.id,
        { baseURL: BASE_URL, notifyByePlayers: false },
      );
    }

    // 2. Singles Team League with Teams and generated Round-Robin schedule
    const teamLeague = await createLeague(db, systemClock, organizerId, {
      name: "Wednesday Singles Team League",
      discipline: "singles",
      format: "team",
      timezone: "America/New_York",
      defaultVenue: "Eastside Tennis Center",
      defaultCourtSlots: [
        { court: "Court A", startTime: "18:30" },
        { court: "Court B", startTime: "18:30" },
      ],
      teamLinesPerMatch: 2,
      teamStandingsMode: "team_match_wins",
      defaultAskDaysBefore: 5,
      defaultReminderDaysBefore: 2,
    });

    const teamDay1 = isoDateDaysFromNow(seedNow, 4);
    const teamDay2 = isoDateDaysFromNow(seedNow, 11);
    const teamDay3 = isoDateDaysFromNow(seedNow, 18);
    const teamEnd = isoDateDaysFromNow(seedNow, 25);

    const teamSeason = await createSeason(
      db,
      systemClock,
      organizerId,
      teamLeague.id,
      {
        name: "Summer Singles 2026",
        startDate: teamDay1,
        endDate: teamEnd,
        initialDates: [teamDay1, teamDay2, teamDay3],
        includeSubList: true,
      },
      BASE_URL,
    );

    const teamNames = ["North Stars", "South Aces", "River Baseline", "Court Kings"];
    for (const [idx, teamName] of teamNames.entries()) {
      const createdTeam = await createTeam(
        db,
        systemClock,
        organizerId,
        teamLeague.id,
        teamSeason.season.id,
        teamName,
      );
      for (let slot = 1; slot <= 3; slot += 1) {
        const tp = await createPlayer(
          db,
          systemClock,
          organizerId,
          teamLeague.id,
          {
            name: `${teamName} P${slot}`,
            email: `team-${idx + 1}-p${slot}@example.com`,
            phone: null,
            preferredChannel: "email",
            skillLabel: `${3.5 + slot * 0.5}`,
            isSubList: false,
          },
          BASE_URL,
        );
        await assignPlayerToTeam(
          db,
          systemClock,
          organizerId,
          teamLeague.id,
          teamSeason.season.id,
          createdTeam.id,
          tp.id,
        );
      }
    }

    await generateTeamSchedule(
      db,
      systemClock,
      organizerId,
      teamLeague.id,
      teamSeason.season.id,
      { replaceExisting: true },
      BASE_URL,
    );
  } finally {
    sqlite.close();
  }
}

async function startBuiltServer(dataDir: string, authSecret: string) {
  const e2eSecret = randomBytes(24).toString("hex");
  const server = spawn("node", [".output/server/index.mjs"], {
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
    },
    stdio: ["ignore", "pipe", "pipe"],
  });

  let logs = "";
  server.stdout.on("data", (chunk: Buffer) => {
    logs += chunk.toString();
  });
  server.stderr.on("data", (chunk: Buffer) => {
    logs += chunk.toString();
  });

  let exited = false;
  server.once("exit", (code) => {
    exited = true;
    logs += `\nServer exited with code ${String(code)}`;
  });

  const deadline = Date.now() + 30_000;
  while (Date.now() < deadline) {
    if (exited) {
      throw new Error(`Drawsheet server exited early:\n${logs}`);
    }
    try {
      const res = await fetch(`${BASE_URL}/sign-in`);
      if (res.ok) {
        return server;
      }
    } catch {
      // Server still booting.
    }
    await new Promise<void>((resolveWait) => {
      setTimeout(resolveWait, 200);
    });
  }

  server.kill();
  throw new Error(`Timed out waiting for Drawsheet server at ${BASE_URL}:\n${logs}`);
}

function toBombadilCookie(setCookieHeader: string): string {
  const parts = setCookieHeader
    .split(";")
    .map((part) => part.trim())
    .filter((part) => part.length > 0);
  const [nameValue, ...attrs] = parts;
  if (!nameValue) {
    return setCookieHeader;
  }

  const keptAttrs: Array<string> = [];
  for (const attr of attrs) {
    const lower = attr.toLowerCase();
    if (
      lower === "httponly" ||
      lower === "secure" ||
      lower.startsWith("path=") ||
      lower.startsWith("domain=")
    ) {
      keptAttrs.push(attr);
    }
  }
  return [nameValue, ...keptAttrs].join("; ");
}

async function fetchSessionCookies(): Promise<Array<string>> {
  const res = await fetch(`${BASE_URL}/api/auth/sign-in/email`, {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      Origin: BASE_URL,
    },
    body: JSON.stringify({
      email: SEED_ORGANIZER_EMAIL,
      password: SEED_ORGANIZER_PASSWORD,
    }),
  });

  if (!res.ok) {
    const body = await res.text();
    throw new Error(`Failed to sign in seeded organizer (${res.status}): ${body}`);
  }

  const cookies = res.headers.getSetCookie();
  if (cookies.length === 0) {
    throw new Error("Expected session cookies from Better Auth sign-in response.");
  }
  return cookies.map(toBombadilCookie);
}

async function main(): Promise<void> {
  if (!existsSync(resolve(import.meta.dirname, "../.output/server/index.mjs"))) {
    process.stderr.write(
      "No production build found at .output/server/index.mjs. Run `vp build` first.\n",
    );
    process.exitCode = 1;
    return;
  }

  const timeLimit = process.argv[2] || process.env.BOMBADIL_TIME_LIMIT || "45s";
  const isMobile = process.env.BOMBADIL_VIEWPORT === "mobile";
  const width = isMobile ? "390" : "1280";
  const height = isMobile ? "844" : "800";
  const viewportLabel = isMobile ? "mobile" : "desktop";

  mkdirSync(RESULTS_DIR, { recursive: true });
  const outputPath = join(RESULTS_DIR, `trace-${viewportLabel}.bin`);

  const dataDir = mkdtempSync(join(tmpdir(), "drawsheet-bombadil-"));
  const authSecret = randomBytes(32).toString("hex");
  let server: ReturnType<typeof spawn> | null = null;

  try {
    await seedDatabase(dataDir, authSecret);
    server = await startBuiltServer(dataDir, authSecret);
    const sessionCookies = await fetchSessionCookies();

    const bombadilBin = resolve(import.meta.dirname, "../node_modules/.bin/bombadil");
    const chromePath = process.env.CHROME || chromium.executablePath();
    const args: Array<string> = [
      "browser",
      "test",
      "--headless",
      "--width",
      width,
      "--height",
      height,
      "--time-limit",
      timeLimit,
      "--exit-on-violation",
      "--output-path",
      outputPath,
      "--output-path-overwrite",
    ];

    if (process.env.CI) {
      args.push("--no-sandbox");
    }

    for (const cookie of sessionCookies) {
      args.push("--cookie", cookie);
    }

    args.push(BASE_URL, SPEC_PATH);

    process.stdout.write(
      `Running Bombadil (${viewportLabel} ${width}x${height}, time-limit=${timeLimit}) against ${BASE_URL}...\n`,
    );

    const runResult = spawnSync(bombadilBin, args, {
      stdio: "inherit",
      env: {
        ...process.env,
        CHROME: chromePath,
      },
    });

    process.exitCode = runResult.status ?? 1;
  } finally {
    if (server) {
      server.removeAllListeners("exit");
      server.kill();
    }
    rmSync(dataDir, { recursive: true, force: true });
  }
}

await main();
