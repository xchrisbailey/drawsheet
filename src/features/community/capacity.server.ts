import { and, count, eq } from "drizzle-orm";
import type { Db } from "#/server/db.ts";
import { AppError } from "#/server/errors.ts";
import { player, recruitment, seasonPoolMember, teamMember } from "#/server/schema.ts";

type Tx = Parameters<Parameters<Db["transaction"]>[0]>[0];

// Check the effective roster after the write, before commit. Bulk enrollments,
// reactivations and rollovers must compete with applications for the same spots.
export function checkRosterCapacity(tx: Tx, seasonId: string) {
  const listing = tx.select().from(recruitment).where(eq(recruitment.seasonId, seasonId)).get();
  if (!listing?.listed) {
    return;
  }
  if (countRegularRoster(tx, seasonId) > listing.capacity) {
    throw new AppError("CONFLICT", "This Season is full. Increase capacity or free a place first.");
  }
}
export function countRegularRoster(tx: Db | Tx, seasonId: string) {
  let size = 0;
  for (const roster of [seasonPoolMember, teamMember]) {
    size +=
      tx
        .select({ size: count() })
        .from(roster)
        .innerJoin(player, eq(roster.playerId, player.id))
        .where(
          and(eq(roster.seasonId, seasonId), eq(player.active, true), eq(player.isSubList, false)),
        )
        .get()?.size ?? 0;
  }
  return size;
}

export function checkReactivation(tx: Tx, playerId: string) {
  for (const roster of [seasonPoolMember, teamMember]) {
    for (const row of tx
      .select({ seasonId: roster.seasonId })
      .from(roster)
      .where(eq(roster.playerId, playerId))
      .all()) {
      checkRosterCapacity(tx, row.seasonId);
    }
  }
}
