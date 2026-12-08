import { resolve } from "node:path";
import { describe, expect, it } from "vite-plus/test";
import { createFakeClock } from "./clock.ts";
import { createDb, openSqlite } from "./db.ts";
import { runMigrations } from "./migrate.ts";
import { createMemoryNotificationTransport } from "./notifications.ts";

const MIGRATIONS_FOLDER = resolve(import.meta.dirname, "../../drizzle");

describe("server foundation harness", () => {
  it("runs SQLite migrations cleanly on ephemeral in-memory DB with foreign keys enabled", () => {
    const sqlite = openSqlite(":memory:");
    const db = createDb(sqlite);

    try {
      const firstRun = runMigrations(sqlite, db, { migrationsFolder: MIGRATIONS_FOLDER });
      expect(firstRun.length).toBeGreaterThan(0);

      const secondRun = runMigrations(sqlite, db, { migrationsFolder: MIGRATIONS_FOLDER });
      expect(secondRun).toEqual([]);

      const fkPragma = sqlite.prepare("PRAGMA foreign_keys").get();
      expect(fkPragma).toEqual({ foreign_keys: 1 });

      const rows = sqlite
        .prepare("SELECT name FROM sqlite_master WHERE type='table' ORDER BY name")
        .all();
      const names = rows
        .map((row) =>
          typeof row === "object" && row !== null && "name" in row && typeof row.name === "string"
            ? row.name
            : null,
        )
        .filter((name): name is string => name !== null);
      expect(names).toContain("user");
      expect(names).toContain("session");
      expect(names).toContain("account");
      expect(names).toContain("verification");
    } finally {
      sqlite.close();
    }
  });

  it("controls time deterministically with createFakeClock", () => {
    const clock = createFakeClock("2026-05-01T10:00:00.000Z");
    expect(clock.now().toISOString()).toBe("2026-05-01T10:00:00.000Z");

    clock.advanceBy(90 * 60 * 1000);
    expect(clock.now().toISOString()).toBe("2026-05-01T11:30:00.000Z");

    clock.setNow("2026-06-15T18:00:00.000Z");
    expect(clock.now().toISOString()).toBe("2026-06-15T18:00:00.000Z");
  });

  it("records notifications and simulates failures and STOP opt-outs", async () => {
    const clock = createFakeClock("2026-05-01T10:00:00.000Z");
    const transport = createMemoryNotificationTransport(clock);

    transport.failFor("bounced@example.com");
    transport.optOut("+15550001111");

    const okResult = await transport.send({
      to: "organizer@example.com",
      channel: "email",
      type: "password_reset",
      subject: "Reset your password",
      body: "Click here",
      links: [{ label: "Reset", url: "http://localhost:3000/reset-password?token=abc" }],
    });
    expect(okResult.status).toBe("sent");

    const failedResult = await transport.send({
      to: "bounced@example.com",
      channel: "email",
      type: "availability_ask",
      body: "Can you play?",
    });
    expect(failedResult.status).toBe("failed");

    const optedOutResult = await transport.send({
      to: "+15550001111",
      channel: "sms",
      type: "availability_ask",
      body: "Can you play?",
    });
    expect(optedOutResult.status).toBe("opted_out");

    expect(transport.messages).toHaveLength(3);
    expect(transport.messages[0]).toMatchObject({
      to: "organizer@example.com",
      status: "sent",
      sentAt: new Date("2026-05-01T10:00:00.000Z"),
    });
  });
});
