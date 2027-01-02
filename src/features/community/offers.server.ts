import { and, desc, eq, inArray } from "drizzle-orm";
import type { SubInviteDecision } from "#/features/subs/subs.schema.ts";
import type {
  RespondToSubInviteResult,
  SubInviteMatchSummary,
} from "#/features/subs/subs.server.ts";
import { getSubInviteByHash, respondToSubInviteByHash } from "#/features/subs/subs.server.ts";
import type { Clock } from "#/server/clock.ts";
import { systemClock } from "#/server/clock.ts";
import type { Db } from "#/server/db.ts";
import { AppError } from "#/server/errors.ts";
import type { NotificationTransport } from "#/server/notifications.ts";
import { player, playerLink, playerProfile, subInvite } from "#/server/schema.ts";

export type PlayerMatchOffer = {
  inviteId: string;
  summary: SubInviteMatchSummary;
};

export type RespondToPlayerOfferInput = {
  inviteId: string;
  decision: SubInviteDecision;
};

export async function listPlayerOffers(
  db: Db,
  userId: string,
  clock: Clock = systemClock,
): Promise<Array<PlayerMatchOffer>> {
  const links = db
    .select({ playerId: playerLink.playerId, leagueId: playerLink.leagueId })
    .from(playerLink)
    .innerJoin(
      player,
      and(eq(player.id, playerLink.playerId), eq(player.leagueId, playerLink.leagueId)),
    )
    .where(and(eq(playerLink.userId, userId), eq(player.active, true)))
    .all();

  if (links.length === 0) {
    return [];
  }

  const profile = db
    .select({ notify: playerProfile.notify })
    .from(playerProfile)
    .where(eq(playerProfile.userId, userId))
    .limit(1)
    .all()[0];
  if (profile && !profile.notify) {
    return [];
  }

  const leagueByPlayer = new Map(links.map((link) => [link.playerId, link.leagueId]));
  const invites = db
    .select()
    .from(subInvite)
    .where(
      and(
        inArray(subInvite.candidatePlayerId, Array.from(leagueByPlayer.keys())),
        eq(subInvite.status, "pending"),
      ),
    )
    .orderBy(desc(subInvite.createdAt))
    .all();

  const offers: Array<PlayerMatchOffer> = [];
  for (const invite of invites) {
    if (leagueByPlayer.get(invite.candidatePlayerId) !== invite.leagueId) {
      continue;
    }
    // Reuse the token validation so in-app offers obey the same expiry, roster and
    // enrollment gates without ever exposing the stored hash to the client.
    const view = await getSubInviteByHash(db, invite.tokenHash, clock);
    if (view.status === "pending") {
      offers.push({ inviteId: invite.id, summary: view.summary });
    }
  }
  return offers;
}

export async function respondToPlayerOffer(
  db: Db,
  clock: Clock,
  notifications: NotificationTransport,
  userId: string,
  input: RespondToPlayerOfferInput,
  baseURL = "http://localhost:3000",
): Promise<RespondToSubInviteResult> {
  const [invite] = db
    .select()
    .from(subInvite)
    .where(eq(subInvite.id, input.inviteId))
    .limit(1)
    .all();
  if (!invite) {
    throw new AppError("NOT_FOUND", "Match offer not found.");
  }

  const [link] = db
    .select({ playerId: playerLink.playerId })
    .from(playerLink)
    .innerJoin(
      player,
      and(eq(player.id, playerLink.playerId), eq(player.leagueId, playerLink.leagueId)),
    )
    .where(
      and(
        eq(playerLink.playerId, invite.candidatePlayerId),
        eq(playerLink.userId, userId),
        eq(playerLink.leagueId, invite.leagueId),
        eq(player.active, true),
      ),
    )
    .limit(1)
    .all();
  if (!link) {
    throw new AppError("FORBIDDEN", "This Match offer is not linked to your account.");
  }

  return respondToSubInviteByHash(
    db,
    clock,
    notifications,
    { tokenHash: invite.tokenHash, decision: input.decision },
    baseURL,
  );
}

export const listMatchOffers = listPlayerOffers;
export const respondToMatchOffer = respondToPlayerOffer;
