import { APIError } from "better-auth/api";
import type { Auth } from "#/server/create-auth.ts";
import { AppError } from "#/server/errors.ts";
import type {
  ForgotPasswordInput,
  ResetPasswordInput,
  SignInInput,
  SignUpInput,
} from "./auth.schema.ts";

export type OrganizerSession = {
  id: string;
  name: string;
  email: string;
};

export async function getSessionOrganizer(
  auth: Auth,
  headers: Headers,
): Promise<OrganizerSession | null> {
  const session = await auth.api.getSession({ headers });
  if (!session) {
    return null;
  }
  return {
    id: session.user.id,
    name: session.user.name,
    email: session.user.email,
  };
}

export async function requireOrganizer(auth: Auth, headers: Headers): Promise<OrganizerSession> {
  const organizer = await getSessionOrganizer(auth, headers);
  if (!organizer) {
    throw new AppError("UNAUTHORIZED", "Sign in to continue.");
  }
  return organizer;
}

export async function signUpOrganizer(
  auth: Auth,
  input: SignUpInput,
  headers?: Headers,
): Promise<{ organizer: OrganizerSession; headers: Headers }> {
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
      organizer: {
        id: result.response.user.id,
        name: result.response.user.name,
        email: result.response.user.email,
      },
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

export async function signInOrganizer(
  auth: Auth,
  input: SignInInput,
  headers?: Headers,
): Promise<{ organizer: OrganizerSession; headers: Headers }> {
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
      organizer: {
        id: result.response.user.id,
        name: result.response.user.name,
        email: result.response.user.email,
      },
      headers: result.headers,
    };
  } catch (error) {
    if (error instanceof APIError) {
      throw new AppError("UNAUTHORIZED", "Wrong email or password.", "password");
    }
    throw error;
  }
}

export async function signOutOrganizer(
  auth: Auth,
  headers: Headers,
): Promise<{ headers: Headers }> {
  const result = await auth.api.signOut({
    headers,
    returnHeaders: true,
  });
  return { headers: result.headers };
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
