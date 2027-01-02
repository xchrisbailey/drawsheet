import { readMigrationFiles } from "drizzle-orm/migrator";
import { resolve } from "node:path";
import { expect, it } from "vite-plus/test";
import { openSqlite } from "./db.ts";

it("keeps existing accounts as organizers and existing seasons private on upgrade", () => {
  const sql = openSqlite(":memory:");
  try {
    const files = readMigrationFiles({
      migrationsFolder: resolve(import.meta.dirname, "../../drizzle"),
    });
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
