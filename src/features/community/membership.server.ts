import { randomBytes, randomUUID } from "node:crypto";
import { and, eq } from "drizzle-orm";
import type { Db } from "#/server/db.ts";
import { AppError } from "#/server/errors.ts";
import { player, playerLink, playerProfile, user } from "#/server/schema.ts";
import { hashToken } from "#/server/tokens.ts";

type Tx = Parameters<Parameters<Db["transaction"]>[0]>[0];

// Called inside the enrollment transaction. Contact details and matching names
// are never proof of ownership, even when there is just one possible match.
export function ensurePlayer(db: Db | Tx, userId: string, leagueId: string): string {
  const linked = db
    .select({ id: player.id, active: player.active })
    .from(playerLink)
    .innerJoin(
      player,
      and(eq(player.id, playerLink.playerId), eq(player.leagueId, playerLink.leagueId)),
    )
    .where(and(eq(playerLink.userId, userId), eq(playerLink.leagueId, leagueId)))
    .get();
  if (linked) {
    if (!linked.active) {
      throw new AppError("CONFLICT", "Ask the organizer to reactivate your Player record first.");
    }
    return linked.id;
  }
  const account = db
    .select({ name: user.name, displayName: playerProfile.displayName })
    .from(user)
    .leftJoin(playerProfile, eq(playerProfile.userId, user.id))
    .where(and(eq(user.id, userId), eq(user.isPlayer, true)))
    .get();
  if (!account) {
    throw new AppError("FORBIDDEN", "Activate your player profile first.");
  }
  const id = randomUUID();
  const token = randomBytes(32).toString("base64url");
  const now = new Date();
  db.insert(player)
    .values({
      id,
      leagueId,
      name: account.displayName ?? account.name,
      createdAt: now,
      updatedAt: now,
      magicToken: token,
      magicTokenHash: hashToken(token),
      magicTokenIssuedAt: now,
    })
    .run();
  db.insert(playerLink).values({ playerId: id, userId, leagueId }).run();
  return id;
}
