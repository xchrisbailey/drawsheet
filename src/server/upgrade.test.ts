import { readMigrationFiles } from "drizzle-orm/migrator";
import { resolve } from "node:path";
import { expect, it } from "vite-plus/test";
import { openSqlite } from "./db.ts";

const MIGRATIONS_FOLDER = resolve(import.meta.dirname, "../../drizzle");

function getIndexColumns(sql: ReturnType<typeof openSqlite>, indexName: string): Array<string> {
  const rows = sql.prepare(`PRAGMA index_info("${indexName}")`).all();
  return rows
    .map((row) =>
      typeof row === "object" && row !== null && "name" in row && typeof row.name === "string"
        ? row.name
        : null,
    )
    .filter((name): name is string => name !== null);
}

it("keeps existing accounts as organizers and existing seasons private on upgrade", () => {
  const sql = openSqlite(":memory:");
  try {
    const files = readMigrationFiles({ migrationsFolder: MIGRATIONS_FOLDER });
    const split = files.findIndex((m) => m.name.endsWith("_roles_and_recruitment"));
    expect(split).toBeGreaterThan(0);
    for (const migration of files.slice(0, split)) {
      for (const statement of migration.sql) {
        sql.exec(statement);
      }
    }
    sql.exec(`
 INSERT INTO user(id,name,email) VALUES ('old','Sam','sam@example.org');
 INSERT INTO league(id,name,discipline,format,timezone,default_venue,default_court_slots,default_ask_days_before,default_reminder_days_before,created_at,updated_at)
 VALUES('club','Club','singles','pool','UTC','Park','[]',3,1,0,0);
 INSERT INTO league_organizer(league_id,user_id,created_at) VALUES ('club','old',0);
 INSERT INTO season(id,league_id,name,start_date,end_date,share_token,share_token_hash,created_at,updated_at)
 VALUES('spring','club','Spring','2027-03-01','2027-06-01','original','original-hash',0,0);
 `);
    for (const migration of files.slice(split)) {
      for (const statement of migration.sql) {
        sql.exec(statement);
      }
    }
    expect(
      sql
        .prepare(
          "SELECT is_organizer, is_player FROM user JOIN league_organizer ON user.id = user_id WHERE league_id = 'club'",
        )
        .get(),
    ).toEqual({ is_organizer: 1, is_player: 0 });
    expect(
      sql
        .prepare(
          "SELECT share_token, listed FROM season LEFT JOIN recruitment ON season.id = season_id",
        )
        .get(),
    ).toEqual({ share_token: "original", listed: null });
    expect(sql.pragma("foreign_key_check")).toEqual([]);
  } finally {
    sql.close();
  }
});

it("adds community secondary indexes cleanly on an existing DB without data loss", () => {
  const sql = openSqlite(":memory:");
  try {
    const files = readMigrationFiles({ migrationsFolder: MIGRATIONS_FOLDER });
    const split = files.findIndex((m) => m.name.endsWith("_community_secondary_indexes"));
    expect(split).toBeGreaterThan(0);

    for (const migration of files.slice(0, split)) {
      for (const statement of migration.sql) {
        sql.exec(statement);
      }
    }

    sql.exec(`
      INSERT INTO user(id, name, email, is_organizer, is_player)
      VALUES
        ('org-1', 'Organizer', 'org@example.org', 1, 0),
        ('player-user-1', 'Casey', 'casey@example.org', 0, 1);
      INSERT INTO league(id, name, discipline, format, timezone, default_venue, default_court_slots, default_ask_days_before, default_reminder_days_before, created_at, updated_at)
      VALUES ('league-1', 'Club Singles', 'singles', 'pool', 'UTC', 'Main Courts', '[]', 3, 1, 0, 0);
      INSERT INTO season(id, league_id, name, start_date, end_date, share_token, share_token_hash, created_at, updated_at)
      VALUES ('season-1', 'league-1', 'Spring', '2027-03-01', '2027-06-01', 'tok', 'tok-hash', 0, 0);
      INSERT INTO player(id, league_id, name, created_at, updated_at)
      VALUES ('player-1', 'league-1', 'Casey', 0, 0);
      INSERT INTO player_link(player_id, user_id, league_id)
      VALUES ('player-1', 'player-user-1', 'league-1');
      INSERT INTO application(season_id, user_id, status, updated_at)
      VALUES ('season-1', 'player-user-1', 'pending', 100);
      INSERT INTO sub_enrollment(season_id, player_id, user_id, status, updated_at)
      VALUES ('season-1', 'player-1', 'player-user-1', 'approved', 200);
      INSERT INTO recruitment_invite(id, season_id, user_id, kind, status, expires_at, created_at)
      VALUES ('invite-1', 'season-1', 'player-user-1', 'sub', 'pending', 9999, 100);
    `);

    for (const migration of files.slice(split)) {
      for (const statement of migration.sql) {
        sql.exec(statement);
      }
    }

    const expectedIndexes: Array<{ table: string; name: string; columns: Array<string> }> = [
      { table: "player_link", name: "player_link_leagueId_idx", columns: ["league_id"] },
      { table: "application", name: "application_userId_idx", columns: ["user_id"] },
      { table: "sub_enrollment", name: "sub_enrollment_userId_idx", columns: ["user_id"] },
      {
        table: "recruitment_invite",
        name: "recruitment_invite_seasonId_idx",
        columns: ["season_id"],
      },
    ];

    for (const expected of expectedIndexes) {
      const row = sql
        .prepare("SELECT tbl_name FROM sqlite_master WHERE type = 'index' AND name = ?")
        .get(expected.name);
      expect(row).toEqual({ tbl_name: expected.table });
      expect(getIndexColumns(sql, expected.name)).toEqual(expected.columns);
    }

    // Existing rows survive the upgrade intact.
    expect(sql.prepare("SELECT * FROM player_link").all()).toEqual([
      { player_id: "player-1", user_id: "player-user-1", league_id: "league-1" },
    ]);
    expect(sql.prepare("SELECT * FROM application").all()).toEqual([
      { season_id: "season-1", user_id: "player-user-1", status: "pending", updated_at: 100 },
    ]);
    expect(sql.prepare("SELECT * FROM sub_enrollment").all()).toEqual([
      {
        season_id: "season-1",
        player_id: "player-1",
        user_id: "player-user-1",
        status: "approved",
        updated_at: 200,
      },
    ]);
    expect(
      sql.prepare("SELECT id, season_id, user_id, kind, status FROM recruitment_invite").all(),
    ).toEqual([
      {
        id: "invite-1",
        season_id: "season-1",
        user_id: "player-user-1",
        kind: "sub",
        status: "pending",
      },
    ]);
    expect(sql.pragma("foreign_key_check")).toEqual([]);
  } finally {
    sql.close();
  }
});

it("adds organizer_invite table cleanly on an existing DB while preserving existing organizer flags", () => {
  const sql = openSqlite(":memory:");
  try {
    const files = readMigrationFiles({ migrationsFolder: MIGRATIONS_FOLDER });
    const split = files.findIndex((m) => m.name.endsWith("_organizer_invites"));
    expect(split).toBeGreaterThan(0);

    for (const migration of files.slice(0, split)) {
      for (const statement of migration.sql) {
        sql.exec(statement);
      }
    }

    sql.exec(`
      INSERT INTO user(id, name, email, is_organizer, is_player)
      VALUES
        ('existing-org', 'Existing Organizer', 'org@example.org', 1, 0),
        ('existing-player', 'Existing Player', 'player@example.org', 0, 1);
    `);

    for (const migration of files.slice(split)) {
      for (const statement of migration.sql) {
        sql.exec(statement);
      }
    }

    expect(sql.prepare("SELECT id, is_organizer, is_player FROM user ORDER BY id").all()).toEqual([
      { id: "existing-org", is_organizer: 1, is_player: 0 },
      { id: "existing-player", is_organizer: 0, is_player: 1 },
    ]);

    const inviteTable = sql
      .prepare("SELECT name FROM sqlite_master WHERE type = 'table' AND name = 'organizer_invite'")
      .get();
    expect(inviteTable).toEqual({ name: "organizer_invite" });
    expect(getIndexColumns(sql, "organizer_invite_usedByUserId_idx")).toEqual(["used_by_user_id"]);
    expect(getIndexColumns(sql, "organizer_invite_email_idx")).toEqual(["email"]);
    expect(sql.pragma("foreign_key_check")).toEqual([]);
  } finally {
    sql.close();
  }
});
