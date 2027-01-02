import { randomBytes, randomUUID } from "node:crypto";
import { and, eq, gt, isNull, sql } from "drizzle-orm";
import type { Clock } from "#/server/clock.ts";
import type { Auth } from "#/server/create-auth.ts";
import type { Db } from "#/server/db.ts";
import { AppError, zodValidator } from "#/server/errors.ts";
import { organizerInvite, user } from "#/server/schema.ts";
import { hashToken } from "#/server/tokens.ts";
import type { AccountSession, OrganizerSession } from "./auth.server.ts";
import { createEmailAccount, toAccountSession } from "./auth.server.ts";
import type {
  CreateOrganizerInviteInput,
  SignUpWithOrganizerInviteInput,
} from "./organizer-invites.schema.ts";
import { createOrganizerInviteSchema } from "./organizer-invites.schema.ts";

const DEFAULT_ORGANIZER_INVITE_EXPIRY_DAYS = 7;
const MS_PER_DAY = 24 * 60 * 60 * 1000;

const validateCreateOrganizerInvite = zodValidator(createOrganizerInviteSchema);

export type OrganizerInviteRecord = {
  id: string;
  email: string | null;
  note: string | null;
  expiresAt: Date;
  createdAt: Date;
};

export type OrganizerInvitePreview = {
  status: "valid" | "invalid" | "expired" | "used";
  email?: string | null;
  expiresAt?: Date;
};

export function buildOrganizerInvitePath(token: string): string {
  return `/invites/organizer-access/${encodeURIComponent(token)}`;
}

export async function createOrganizerInvite(
  db: Db,
  clock: Clock,
  input: CreateOrganizerInviteInput = {},
  baseURL = "http://localhost:3000",
): Promise<{
  invite: OrganizerInviteRecord;
  token: string;
  invitePath: string;
  inviteUrl: string;
}> {
  const parsed = validateCreateOrganizerInvite(input);
  const expiresInDays = parsed.expiresInDays ?? DEFAULT_ORGANIZER_INVITE_EXPIRY_DAYS;
  const email = parsed.email ?? null;
  const note = parsed.note ?? null;

  const now = clock.now();
  const expiresAt = new Date(now.getTime() + expiresInDays * MS_PER_DAY);
  const id = randomUUID();
  const token = randomBytes(24).toString("base64url");
  const tokenHash = hashToken(token);

  await db.insert(organizerInvite).values({
    id,
    tokenHash,
    email,
    note,
    expiresAt,
    createdAt: now,
  });

  const invitePath = buildOrganizerInvitePath(token);
  const normalizedBase = baseURL.replace(/\/+$/, "");

  return {
    invite: {
      id,
      email,
      note,
      expiresAt,
      createdAt: now,
    },
    token,
    invitePath,
    inviteUrl: `${normalizedBase}${invitePath}`,
  };
}

export async function previewOrganizerInvite(
  db: Db,
  clock: Clock,
  token: string,
): Promise<OrganizerInvitePreview> {
  const tokenHash = hashToken(token);
  const [row] = await db
    .select({
      email: organizerInvite.email,
      expiresAt: organizerInvite.expiresAt,
      usedAt: organizerInvite.usedAt,
    })
    .from(organizerInvite)
    .where(eq(organizerInvite.tokenHash, tokenHash))
    .limit(1);

  if (!row) {
    return { status: "invalid" };
  }
  if (row.usedAt !== null) {
    return { status: "used" };
  }
  if (row.expiresAt.getTime() <= clock.now().getTime()) {
    return { status: "expired" };
  }

  return {
    status: "valid",
    email: row.email,
    expiresAt: row.expiresAt,
  };
}

/**
 * Atomically consumes a single-use platform Organizer invite and grants
 * `isOrganizer = true` to the target account while preserving `isPlayer`.
 */
export async function acceptOrganizerInvite(
  db: Db,
  clock: Clock,
  userId: string,
  token: string,
): Promise<{ account: AccountSession; alreadyOrganizer: boolean }> {
  const tokenHash = hashToken(token);
  const now = clock.now();

  return db.transaction(
    (tx) => {
      const [row] = tx
        .select({
          id: organizerInvite.id,
          email: organizerInvite.email,
          expiresAt: organizerInvite.expiresAt,
          usedAt: organizerInvite.usedAt,
        })
        .from(organizerInvite)
        .where(eq(organizerInvite.tokenHash, tokenHash))
        .limit(1)
        .all();

      if (!row) {
        throw new AppError("NOT_FOUND", "This organizer invite link is invalid.");
      }
      if (row.usedAt !== null) {
        throw new AppError("CONFLICT", "This organizer invite link has already been used.");
      }
      if (row.expiresAt.getTime() <= now.getTime()) {
        throw new AppError("CONFLICT", "This organizer invite link has expired.");
      }

      const [existingUser] = tx
        .select({
          id: user.id,
          name: user.name,
          email: user.email,
          isOrganizer: user.isOrganizer,
          isPlayer: user.isPlayer,
        })
        .from(user)
        .where(eq(user.id, userId))
        .limit(1)
        .all();

      if (!existingUser) {
        throw new AppError("UNAUTHORIZED", "Sign in to continue.");
      }

      const normalizedUserEmail = existingUser.email.trim().toLowerCase();
      if (row.email !== null && row.email !== normalizedUserEmail) {
        throw new AppError(
          "FORBIDDEN",
          `This invite is restricted to ${row.email}. Sign in with that email address to accept it.`,
          "email",
        );
      }

      if (existingUser.isOrganizer) {
        return {
          account: toAccountSession(existingUser),
          alreadyOrganizer: true,
        };
      }

      const claimed = tx
        .update(organizerInvite)
        .set({
          usedAt: now,
          usedByUserId: existingUser.id,
        })
        .where(
          and(
            eq(organizerInvite.id, row.id),
            isNull(organizerInvite.usedAt),
            gt(organizerInvite.expiresAt, now),
          ),
        )
        .returning({ id: organizerInvite.id })
        .all();

      if (claimed.length === 0) {
        throw new AppError("CONFLICT", "This organizer invite link has already been used.");
      }

      const [updatedUser] = tx
        .update(user)
        .set({
          isOrganizer: true,
          updatedAt: now,
        })
        .where(eq(user.id, existingUser.id))
        .returning({
          id: user.id,
          name: user.name,
          email: user.email,
          isOrganizer: user.isOrganizer,
          isPlayer: user.isPlayer,
        })
        .all();

      if (!updatedUser) {
        throw new AppError("UNAUTHORIZED", "Sign in to continue.");
      }

      return {
        account: toAccountSession(updatedUser),
        alreadyOrganizer: false,
      };
    },
    { behavior: "immediate" },
  );
}

/**
 * Creates a brand-new Organizer-only account (`isOrganizer = true`, `isPlayer = false`)
 * by validating and atomically consuming a single-use platform Organizer invite.
 */
export async function signUpWithOrganizerInvite(
  auth: Auth,
  db: Db,
  clock: Clock,
  input: SignUpWithOrganizerInviteInput,
  headers?: Headers,
): Promise<{ organizer: OrganizerSession; account: AccountSession; headers: Headers }> {
  const normalizedEmail = input.email.trim().toLowerCase();
  const tokenHash = hashToken(input.token);
  const now = clock.now();

  // Pre-validate invite and duplicate email before hashing a password or creating a user row.
  const [inviteRow] = await db
    .select({
      id: organizerInvite.id,
      email: organizerInvite.email,
      expiresAt: organizerInvite.expiresAt,
      usedAt: organizerInvite.usedAt,
    })
    .from(organizerInvite)
    .where(eq(organizerInvite.tokenHash, tokenHash))
    .limit(1);

  if (!inviteRow) {
    throw new AppError("NOT_FOUND", "This organizer invite link is invalid.");
  }
  if (inviteRow.usedAt !== null) {
    throw new AppError("CONFLICT", "This organizer invite link has already been used.");
  }
  if (inviteRow.expiresAt.getTime() <= now.getTime()) {
    throw new AppError("CONFLICT", "This organizer invite link has expired.");
  }
  if (inviteRow.email !== null && inviteRow.email !== normalizedEmail) {
    throw new AppError("FORBIDDEN", `This invite is restricted to ${inviteRow.email}.`, "email");
  }

  const [existingAccount] = await db
    .select({ id: user.id })
    .from(user)
    .where(eq(sql`lower(${user.email})`, normalizedEmail))
    .limit(1);

  if (existingAccount) {
    throw new AppError(
      "CONFLICT",
      "An account with that email already exists. Sign in to accept this invite.",
      "email",
    );
  }

  const created = await createEmailAccount(
    auth,
    { name: input.name, email: normalizedEmail, password: input.password },
    headers,
  );

  try {
    const accepted = await acceptOrganizerInvite(db, clock, created.userId, input.token);
    return {
      organizer: {
        id: accepted.account.id,
        name: accepted.account.name,
        email: accepted.account.email,
      },
      account: accepted.account,
      headers: created.headers,
    };
  } catch (error) {
    // Roll back the freshly created account if a concurrent request consumed or expired the invite.
    db.delete(user).where(eq(user.id, created.userId)).run();
    throw error;
  }
}
