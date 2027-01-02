import { and, eq } from "drizzle-orm";
import { savePlayerAvailability } from "#/features/availability/availability.server.ts";
import type { PlayerAvailabilityUpdateResult } from "#/features/availability/availability.server.ts";
import type { Clock } from "#/server/clock.ts";
import type { Db } from "#/server/db.ts";
import { AppError } from "#/server/errors.ts";
import type { NotificationTransport } from "#/server/notifications.ts";
import type { AvailabilityResponse } from "#/server/schema.ts";
import { player, playerLink } from "#/server/schema.ts";
export type SetPlayerAvailabilityInput = {
  playerId: string;
  leagueDayId: string;
  response: AvailabilityResponse;
};

function findLinkedPlayer(
  db: Db,
  userId: string,
  playerId: string,
): typeof player.$inferSelect | null {
  const link = db
    .select({ leagueId: playerLink.leagueId })
    .from(playerLink)
    .where(and(eq(playerLink.playerId, playerId), eq(playerLink.userId, userId)))
    .get();
  if (!link) {
    return null;
  }
  return (
    db
      .select()
      .from(player)
      .where(and(eq(player.id, playerId), eq(player.leagueId, link.leagueId)))
      .get() ?? null
  );
}

export async function setPlayerAvailability(
  db: Db,
  clock: Clock,
  userId: string,
  input: SetPlayerAvailabilityInput,
  options?: { notifications?: NotificationTransport; baseURL?: string },
): Promise<PlayerAvailabilityUpdateResult> {
  const linked = findLinkedPlayer(db, userId, input.playerId);
  if (!linked) {
    throw new AppError("FORBIDDEN", "This Player is not linked to your account.");
  }
  return savePlayerAvailability(db, clock, linked, input, options);
}
