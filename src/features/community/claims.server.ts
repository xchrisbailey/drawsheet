import { randomBytes } from "node:crypto";
import { and, asc, eq, inArray, ne } from "drizzle-orm";
import { requireLeagueAccess } from "#/features/leagues/leagues.server.ts";
import type { Clock } from "#/server/clock.ts";
import type { Db } from "#/server/db.ts";
import { AppError } from "#/server/errors.ts";
import { hashToken } from "#/server/tokens.ts";
import {
  application,
  league,
  player,
  playerClaim,
  playerLink,
  recruitmentInvite,
  season,
  subEnrollment,
  subInvite,
} from "#/server/schema.ts";
import { normalizeClaimCode } from "./claims.schema.ts";

export const CLAIM_LINK_TTL_MS = 7 * 24 * 60 * 60 * 1000;

export type ClaimPlayerRow = {
  playerId: string;
  name: string;
  active: boolean;
  linked: boolean;
  claim: { expiresAt: Date; expired: boolean } | null;
};

export type ClaimPlayers = {
  leagueId: string;
  players: Array<ClaimPlayerRow>;
};

export type GeneratedClaim = {
  playerId: string;
  leagueId: string;
  expiresAt: Date;
  claimPath: string;
  claimUrl: string;
};

export type ConsumedClaim = {
  playerId: string;
  leagueId: string;
  leagueName: string;
  playerName: string;
};

export type LinkedPlayer = {
  playerId: string;
  leagueId: string;
  leagueName: string;
  playerName: string;
  active: boolean;
};

export function buildClaimPath(token: string): string {
  return `/play?view=links#claim=${encodeURIComponent(token)}`;
}

function buildClaimUrl(path: string, baseURL?: string): string {
  if (!baseURL) {
    return path;
  }
  return `${baseURL.replace(/\/+$/, "")}${path}`;
}

function requirePlayerInLeague(
  db: Db,
  leagueId: string,
  playerId: string,
): typeof player.$inferSelect {
  const found = db
    .select()
    .from(player)
    .where(and(eq(player.id, playerId), eq(player.leagueId, leagueId)))
    .limit(1)
    .all()[0];
  if (!found) {
    throw new AppError("NOT_FOUND", "Player not found.");
  }
  return found;
}

export async function listClaimPlayers(
  db: Db,
  organizerId: string,
  leagueId: string,
  now: Date = new Date(),
): Promise<ClaimPlayers> {
  await requireLeagueAccess(db, organizerId, leagueId);

  const players = db
    .select({
      playerId: player.id,
      name: player.name,
      active: player.active,
    })
    .from(player)
    .where(eq(player.leagueId, leagueId))
    .orderBy(asc(player.name), asc(player.id))
    .all();

  const links = db
    .select({ playerId: playerLink.playerId })
    .from(playerLink)
    .where(eq(playerLink.leagueId, leagueId))
    .all();
  const linkedIds = new Set(links.map((row) => row.playerId));

  const claims = db
    .select({ playerId: playerClaim.playerId, expiresAt: playerClaim.expiresAt })
    .from(playerClaim)
    .innerJoin(player, eq(playerClaim.playerId, player.id))
    .where(eq(player.leagueId, leagueId))
    .all();
  const claimsByPlayer = new Map(claims.map((row) => [row.playerId, row.expiresAt]));

  return {
    leagueId,
    players: players.map((row) => {
      const expiresAt = claimsByPlayer.get(row.playerId);
      return {
        ...row,
        linked: linkedIds.has(row.playerId),
        claim: expiresAt ? { expiresAt, expired: expiresAt.getTime() <= now.getTime() } : null,
      };
    }),
  };
}

export async function generateClaim(
  db: Db,
  clock: Clock,
  organizerId: string,
  leagueId: string,
  playerId: string,
  baseURL?: string,
): Promise<GeneratedClaim> {
  await requireLeagueAccess(db, organizerId, leagueId);
  requirePlayerInLeague(db, leagueId, playerId);

  const existingLink = db
    .select({ playerId: playerLink.playerId })
    .from(playerLink)
    .where(eq(playerLink.playerId, playerId))
    .limit(1)
    .all()[0];
  if (existingLink) {
    throw new AppError(
      "CONFLICT",
      "This Player is already linked to an account. Unlink it before generating a new claim.",
    );
  }

  const token = randomBytes(32).toString("base64url");
  const tokenHash = hashToken(token);
  const expiresAt = new Date(clock.now().getTime() + CLAIM_LINK_TTL_MS);

  db.insert(playerClaim)
    .values({ playerId, tokenHash, expiresAt })
    .onConflictDoUpdate({
      target: playerClaim.playerId,
      set: { tokenHash, expiresAt },
    })
    .run();

  const claimPath = buildClaimPath(token);
  return {
    playerId,
    leagueId,
    expiresAt,
    claimPath,
    claimUrl: buildClaimUrl(claimPath, baseURL),
  };
}

export async function revokeClaim(
  db: Db,
  organizerId: string,
  leagueId: string,
  playerId: string,
): Promise<{ playerId: string; revoked: boolean }> {
  await requireLeagueAccess(db, organizerId, leagueId);
  requirePlayerInLeague(db, leagueId, playerId);

  const existing = db
    .select({ playerId: playerClaim.playerId })
    .from(playerClaim)
    .where(eq(playerClaim.playerId, playerId))
    .limit(1)
    .all()[0];
  if (!existing) {
    return { playerId, revoked: false };
  }
  db.delete(playerClaim).where(eq(playerClaim.playerId, playerId)).run();
  return { playerId, revoked: true };
}

/**
 * Consumes a single-use private claim link. The claim token is matched only by
 * hash, never by Player name or account email, and is deleted in the same
 * transaction that links the verified account to the League Player record.
 */
export async function consumeClaim(
  db: Db,
  clock: Clock,
  userId: string,
  rawToken: string,
): Promise<ConsumedClaim> {
  const token = normalizeClaimCode(rawToken);
  if (!token) {
    throw new AppError("VALIDATION", "Enter a claim code.", "token");
  }
  const tokenHash = hashToken(token);
  const now = clock.now();

  return db.transaction((tx) => {
    const claim = tx
      .select()
      .from(playerClaim)
      .where(eq(playerClaim.tokenHash, tokenHash))
      .limit(1)
      .all()[0];

    if (!claim) {
      throw new AppError(
        "NOT_FOUND",
        "This claim link is invalid, revoked or has already been used. Ask your Organizer for a new link.",
        "token",
      );
    }
    if (claim.expiresAt.getTime() <= now.getTime()) {
      throw new AppError(
        "VALIDATION",
        "This claim link has expired. Ask your Organizer for a new link.",
        "token",
      );
    }

    const playerRow = tx
      .select()
      .from(player)
      .where(eq(player.id, claim.playerId))
      .limit(1)
      .all()[0];
    if (!playerRow) {
      throw new AppError("NOT_FOUND", "This Player record no longer exists.", "token");
    }

    const existingPlayerLink = tx
      .select()
      .from(playerLink)
      .where(eq(playerLink.playerId, playerRow.id))
      .limit(1)
      .all()[0];
    if (existingPlayerLink) {
      throw new AppError(
        "CONFLICT",
        "This Player record is already linked to an account.",
        "token",
      );
    }

    const existingAccountLink = tx
      .select()
      .from(playerLink)
      .where(and(eq(playerLink.userId, userId), eq(playerLink.leagueId, playerRow.leagueId)))
      .limit(1)
      .all()[0];
    if (existingAccountLink) {
      throw new AppError(
        "CONFLICT",
        "This account is already linked to another Player in this League. Unlink that Player first.",
        "token",
      );
    }

    const leagueRow = tx
      .select({ id: league.id, name: league.name })
      .from(league)
      .where(eq(league.id, playerRow.leagueId))
      .limit(1)
      .all()[0];
    if (!leagueRow) {
      throw new AppError("NOT_FOUND", "League not found.", "token");
    }

    tx.insert(playerLink)
      .values({
        playerId: playerRow.id,
        userId,
        leagueId: playerRow.leagueId,
      })
      .run();
    tx.delete(playerClaim).where(eq(playerClaim.playerId, playerRow.id)).run();

    return {
      playerId: playerRow.id,
      leagueId: playerRow.leagueId,
      leagueName: leagueRow.name,
      playerName: playerRow.name,
    };
  });
}

export async function listLinkedPlayers(db: Db, userId: string): Promise<Array<LinkedPlayer>> {
  return db
    .select({
      playerId: playerLink.playerId,
      leagueId: playerLink.leagueId,
      leagueName: league.name,
      playerName: player.name,
      active: player.active,
    })
    .from(playerLink)
    .innerJoin(player, eq(playerLink.playerId, player.id))
    .innerJoin(league, eq(playerLink.leagueId, league.id))
    .where(eq(playerLink.userId, userId))
    .orderBy(asc(league.name), asc(player.name))
    .all();
}

/**
 * Unlinks an account from a Player record in one transaction. League history
 * and roster memberships stay intact, while sub enrollments, old applications
 * and pending sub offers tied to this link are cleared so relinking cannot
 * carry privileges across Player records.
 */
export async function unlinkPlayer(
  db: Db,
  clock: Clock,
  userId: string,
  playerId: string,
): Promise<{ playerId: string; leagueId: string; playerName: string; leagueName: string }> {
  const now = clock.now();

  return db.transaction((tx) => {
    const link = tx
      .select()
      .from(playerLink)
      .where(and(eq(playerLink.playerId, playerId), eq(playerLink.userId, userId)))
      .limit(1)
      .all()[0];
    if (!link) {
      throw new AppError("NOT_FOUND", "Linked Player not found.");
    }

    const playerRow = tx
      .select({ id: player.id, name: player.name })
      .from(player)
      .where(eq(player.id, link.playerId))
      .limit(1)
      .all()[0];
    const leagueRow = tx
      .select({ id: league.id, name: league.name })
      .from(league)
      .where(eq(league.id, link.leagueId))
      .limit(1)
      .all()[0];
    if (!playerRow || !leagueRow) {
      throw new AppError("NOT_FOUND", "Linked Player not found.");
    }

    tx.delete(playerLink)
      .where(and(eq(playerLink.playerId, playerId), eq(playerLink.userId, userId)))
      .run();

    const seasonIds = tx
      .select({ id: season.id })
      .from(season)
      .where(eq(season.leagueId, link.leagueId))
      .all()
      .map((row) => row.id);

    if (seasonIds.length > 0) {
      // Remove Sub List enrollments tied to either side of the revoked link.
      tx.delete(subEnrollment)
        .where(
          and(inArray(subEnrollment.seasonId, seasonIds), eq(subEnrollment.playerId, playerId)),
        )
        .run();
      tx.delete(subEnrollment)
        .where(and(inArray(subEnrollment.seasonId, seasonIds), eq(subEnrollment.userId, userId)))
        .run();

      // Old applications from this account no longer carry over to a relink.
      tx.update(application)
        .set({ status: "withdrawn", updatedAt: now })
        .where(
          and(
            eq(application.userId, userId),
            inArray(application.seasonId, seasonIds),
            ne(application.status, "withdrawn"),
          ),
        )
        .run();

      // Pending Sub List invitations/offers are invalidated with the link.
      tx.update(recruitmentInvite)
        .set({ status: "revoked" })
        .where(
          and(
            eq(recruitmentInvite.userId, userId),
            inArray(recruitmentInvite.seasonId, seasonIds),
            eq(recruitmentInvite.kind, "sub"),
            eq(recruitmentInvite.status, "pending"),
          ),
        )
        .run();
    }

    // Pending in-app Sub offers addressed to this Player record are cancelled.
    tx.update(subInvite)
      .set({
        status: "cancelled",
        cancelReason: "organizer_cancelled",
        cancelledAt: now,
        updatedAt: now,
      })
      .where(
        and(
          eq(subInvite.candidatePlayerId, playerId),
          eq(subInvite.leagueId, link.leagueId),
          eq(subInvite.status, "pending"),
        ),
      )
      .run();

    return {
      playerId,
      leagueId: link.leagueId,
      playerName: playerRow.name,
      leagueName: leagueRow.name,
    };
  });
}
