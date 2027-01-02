import { APIError } from "better-auth/api";
import type { Auth } from "#/server/create-auth.ts";
import { AppError } from "#/server/errors.ts";
import type {
  ForgotPasswordInput,
  ResetPasswordInput,
  SignInInput,
  SignUpInput,
  SignUpPlayerInput,
} from "./auth.schema.ts";

export type OrganizerSession = {
  id: string;
  name: string;
  email: string;
};

export type PlayerSession = {
  id: string;
  name: string;
  email: string;
};

export type AccountSession = {
  id: string;
  name: string;
  email: string;
  isOrganizer: boolean;
  isPlayer: boolean;
};

function toAccountSession(user: {
  id: string;
  name: string;
  email: string;
  isOrganizer?: boolean | null;
  isPlayer?: boolean | null;
}): AccountSession {
  return {
    id: user.id,
    name: user.name,
    email: user.email,
    isOrganizer: user.isOrganizer === true,
    isPlayer: user.isPlayer === true,
  };
}

function toOrganizerSession(account: AccountSession): OrganizerSession {
  return { id: account.id, name: account.name, email: account.email };
}

function toPlayerSession(account: AccountSession): PlayerSession {
  return { id: account.id, name: account.name, email: account.email };
}

export async function getSessionAccount(
  auth: Auth,
  headers: Headers,
): Promise<AccountSession | null> {
  const session = await auth.api.getSession({ headers });
  if (!session) {
    return null;
  }
  return toAccountSession(session.user);
}

export async function requireAccount(auth: Auth, headers: Headers): Promise<AccountSession> {
  const account = await getSessionAccount(auth, headers);
  if (!account) {
    throw new AppError("UNAUTHORIZED", "Sign in to continue.");
  }
  return account;
}

export async function getSessionOrganizer(
  auth: Auth,
  headers: Headers,
): Promise<OrganizerSession | null> {
  const account = await getSessionAccount(auth, headers);
  if (!account?.isOrganizer) {
    return null;
  }
  return toOrganizerSession(account);
}

export async function requireOrganizer(auth: Auth, headers: Headers): Promise<OrganizerSession> {
  const account = await requireAccount(auth, headers);
  if (!account.isOrganizer) {
    throw new AppError("FORBIDDEN", "Organizer access is required.");
  }
  return toOrganizerSession(account);
}

export async function getSessionPlayer(
  auth: Auth,
  headers: Headers,
): Promise<PlayerSession | null> {
  const account = await getSessionAccount(auth, headers);
  if (!account?.isPlayer) {
    return null;
  }
  return toPlayerSession(account);
}

export async function requirePlayer(auth: Auth, headers: Headers): Promise<PlayerSession> {
  const account = await requireAccount(auth, headers);
  if (!account.isPlayer) {
    throw new AppError("FORBIDDEN", "Player access is required.");
  }
  return toPlayerSession(account);
}

/**
 * Role columns are server-only: Better Auth hides them from input and new
 * accounts start without roles. Grants happen here through Better Auth's
 * internal adapter after authentication succeeds.
 */
async function grantRoles(
  auth: Auth,
  userId: string,
  roles: { isOrganizer?: boolean; isPlayer?: boolean },
): Promise<AccountSession> {
  const context = await auth.$context;
  const updated = await context.internalAdapter.updateUser(userId, roles);
  return toAccountSession(updated);
}

async function createEmailAccount(
  auth: Auth,
  input: SignUpInput,
  headers?: Headers,
): Promise<{ userId: string; account: AccountSession; headers: Headers }> {
  try {
    const result = await auth.api.signUpEmail({
      body: {
        name: input.name,
        email: input.email,
        password: input.password,
      },
      headers,
      returnHeaders: true,
    });

    return {
      userId: result.response.user.id,
      account: toAccountSession(result.response.user),
      headers: result.headers,
    };
  } catch (error) {
    if (error instanceof APIError) {
      const msg = error.message.toLowerCase();
      if (msg.includes("exist") || msg.includes("already")) {
        throw new AppError("CONFLICT", "An account with that email already exists.", "email");
      }
      throw new AppError("VALIDATION", error.message);
    }
    throw error;
  }
}

export async function signUpOrganizer(
  auth: Auth,
  input: SignUpInput,
  headers?: Headers,
): Promise<{ organizer: OrganizerSession; account: AccountSession; headers: Headers }> {
  const created = await createEmailAccount(auth, input, headers);
  const account = await grantRoles(auth, created.userId, { isOrganizer: true });
  return { organizer: toOrganizerSession(account), account, headers: created.headers };
}

export async function signUpPlayer(
  auth: Auth,
  input: SignUpPlayerInput,
  headers?: Headers,
): Promise<{ account: AccountSession; headers: Headers }> {
  if (!input.adultConfirmed) {
    throw new AppError(
      "VALIDATION",
      "Confirm you are 18 or older to create a player account.",
      "adultConfirmed",
    );
  }
  const created = await createEmailAccount(auth, input, headers);
  const account = await grantRoles(auth, created.userId, { isPlayer: true });
  return { account, headers: created.headers };
}

export async function activatePlayerProfile(
  auth: Auth,
  userId: string,
  adultConfirmed: boolean,
): Promise<AccountSession> {
  if (!adultConfirmed) {
    throw new AppError(
      "VALIDATION",
      "Confirm you are 18 or older to activate a player profile.",
      "adultConfirmed",
    );
  }
  return grantRoles(auth, userId, { isPlayer: true });
}

export async function addOrganizerRole(auth: Auth, userId: string): Promise<AccountSession> {
  return grantRoles(auth, userId, { isOrganizer: true });
}

export async function signInAccount(
  auth: Auth,
  input: SignInInput,
  headers?: Headers,
): Promise<{ account: AccountSession; headers: Headers }> {
  try {
    const result = await auth.api.signInEmail({
      body: {
        email: input.email,
        password: input.password,
      },
      headers,
      returnHeaders: true,
    });

    return {
      account: toAccountSession(result.response.user),
      headers: result.headers,
    };
  } catch (error) {
    if (error instanceof APIError) {
      throw new AppError("UNAUTHORIZED", "Wrong email or password.", "password");
    }
    throw error;
  }
}

export async function signInOrganizer(
  auth: Auth,
  input: SignInInput,
  headers?: Headers,
): Promise<{ organizer: OrganizerSession; account: AccountSession; headers: Headers }> {
  const result = await signInAccount(auth, input, headers);
  if (!result.account.isOrganizer) {
    throw new AppError("FORBIDDEN", "Organizer access is required.");
  }
  return {
    organizer: toOrganizerSession(result.account),
    account: result.account,
    headers: result.headers,
  };
}

export async function signOutAccount(auth: Auth, headers: Headers): Promise<{ headers: Headers }> {
  const result = await auth.api.signOut({
    headers,
    returnHeaders: true,
  });
  return { headers: result.headers };
}

export async function signOutOrganizer(
  auth: Auth,
  headers: Headers,
): Promise<{ headers: Headers }> {
  return signOutAccount(auth, headers);
}

export async function requestOrganizerPasswordReset(
  auth: Auth,
  input: ForgotPasswordInput,
  redirectTo = "/reset-password",
  headers?: Headers,
): Promise<void> {
  await auth.api.requestPasswordReset({
    body: {
      email: input.email,
      redirectTo,
    },
    headers,
  });
}

export async function resetOrganizerPassword(
  auth: Auth,
  input: ResetPasswordInput,
  headers?: Headers,
): Promise<void> {
  try {
    await auth.api.resetPassword({
      body: {
        token: input.token,
        newPassword: input.newPassword,
      },
      headers,
    });
  } catch (error) {
    if (error instanceof APIError) {
      throw new AppError(
        "VALIDATION",
        "This password reset link is invalid or expired.",
        "newPassword",
      );
    }
    throw error;
  }
}
