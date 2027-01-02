import { createServerFn } from "@tanstack/react-start";
import { getRequestHeaders } from "@tanstack/react-start/server";
import { getAuth } from "#/server/auth.ts";
import { zodValidator } from "#/server/errors.ts";
import { accountAuthed } from "#/server/middleware.ts";
import { enforceAuthRateLimit, getAuthRateLimiter } from "#/server/rate-limit.ts";
import {
  forgotPasswordSchema,
  playerActivationSchema,
  resetPasswordSchema,
  signInSchema,
  signUpPlayerSchema,
  signUpSchema,
} from "./auth.schema.ts";
import {
  activatePlayerProfile,
  addOrganizerRole,
  getSessionAccount,
  getSessionOrganizer,
  requestOrganizerPasswordReset,
  resetOrganizerPassword,
  signInAccount,
  signInOrganizer,
  signOutAccount,
  signUpOrganizer,
  signUpPlayer,
} from "./auth.server.ts";

export const getSessionAccountFn = createServerFn({ method: "GET" }).handler(async () => {
  return getSessionAccount(getAuth(), getRequestHeaders());
});

export const getSessionOrganizerFn = createServerFn({ method: "GET" }).handler(async () => {
  return getSessionOrganizer(getAuth(), getRequestHeaders());
});

export const signUpOrganizerFn = createServerFn({ method: "POST" })
  .validator(zodValidator(signUpSchema))
  .handler(async ({ data }) => {
    const headers = getRequestHeaders();
    enforceAuthRateLimit(getAuthRateLimiter(), "sign_up", headers, data.email);
    const result = await signUpOrganizer(getAuth(), data, headers);
    return { organizer: result.organizer, account: result.account };
  });

export const signUpPlayerFn = createServerFn({ method: "POST" })
  .validator(zodValidator(signUpPlayerSchema))
  .handler(async ({ data }) => {
    const headers = getRequestHeaders();
    enforceAuthRateLimit(getAuthRateLimiter(), "sign_up", headers, data.email);
    const result = await signUpPlayer(getAuth(), data, headers);
    return { account: result.account };
  });

export const signInAccountFn = createServerFn({ method: "POST" })
  .validator(zodValidator(signInSchema))
  .handler(async ({ data }) => {
    const headers = getRequestHeaders();
    enforceAuthRateLimit(getAuthRateLimiter(), "sign_in", headers, data.email);
    const result = await signInAccount(getAuth(), data, headers);
    return { account: result.account };
  });

export const signInOrganizerFn = createServerFn({ method: "POST" })
  .validator(zodValidator(signInSchema))
  .handler(async ({ data }) => {
    const headers = getRequestHeaders();
    enforceAuthRateLimit(getAuthRateLimiter(), "sign_in", headers, data.email);
    const result = await signInOrganizer(getAuth(), data, headers);
    return { organizer: result.organizer, account: result.account };
  });

export const signOutAccountFn = createServerFn({ method: "POST" }).handler(async () => {
  await signOutAccount(getAuth(), getRequestHeaders());
  return { ok: true as const };
});

export const signOutOrganizerFn = createServerFn({ method: "POST" }).handler(async () => {
  await signOutAccount(getAuth(), getRequestHeaders());
  return { ok: true as const };
});

export const activatePlayerProfileFn = createServerFn({ method: "POST" })
  .middleware([accountAuthed])
  .validator(zodValidator(playerActivationSchema))
  .handler(async ({ context, data }) => {
    const account = await activatePlayerProfile(getAuth(), context.account.id, data.adultConfirmed);
    return { account };
  });

export const addOrganizerRoleFn = createServerFn({ method: "POST" })
  .middleware([accountAuthed])
  .handler(async ({ context }) => {
    const account = await addOrganizerRole(getAuth(), context.account.id);
    return { account };
  });

export const requestPasswordResetFn = createServerFn({ method: "POST" })
  .validator(zodValidator(forgotPasswordSchema))
  .handler(async ({ data }) => {
    const headers = getRequestHeaders();
    enforceAuthRateLimit(getAuthRateLimiter(), "password_reset_request", headers, data.email);
    await requestOrganizerPasswordReset(getAuth(), data, "/reset-password", headers);
    return { ok: true as const };
  });

export const resetPasswordFn = createServerFn({ method: "POST" })
  .validator(zodValidator(resetPasswordSchema))
  .handler(async ({ data }) => {
    const headers = getRequestHeaders();
    enforceAuthRateLimit(getAuthRateLimiter(), "password_reset", headers);
    await resetOrganizerPassword(getAuth(), data, headers);
    return { ok: true as const };
  });
