import { createServerFn } from "@tanstack/react-start";
import { getRequestHeaders } from "@tanstack/react-start/server";
import { getAuth } from "#/server/auth.ts";
import { zodValidator } from "#/server/errors.ts";
import {
  forgotPasswordSchema,
  resetPasswordSchema,
  signInSchema,
  signUpSchema,
} from "./auth.schema.ts";
import {
  getSessionOrganizer,
  requestOrganizerPasswordReset,
  resetOrganizerPassword,
  signInOrganizer,
  signOutOrganizer,
  signUpOrganizer,
} from "./auth.server.ts";

export const getSessionOrganizerFn = createServerFn({ method: "GET" }).handler(async () => {
  return getSessionOrganizer(getAuth(), getRequestHeaders());
});

export const signUpOrganizerFn = createServerFn({ method: "POST" })
  .validator(zodValidator(signUpSchema))
  .handler(async ({ data }) => {
    const result = await signUpOrganizer(getAuth(), data, getRequestHeaders());
    return { organizer: result.organizer };
  });

export const signInOrganizerFn = createServerFn({ method: "POST" })
  .validator(zodValidator(signInSchema))
  .handler(async ({ data }) => {
    const result = await signInOrganizer(getAuth(), data, getRequestHeaders());
    return { organizer: result.organizer };
  });

export const signOutOrganizerFn = createServerFn({ method: "POST" }).handler(async () => {
  await signOutOrganizer(getAuth(), getRequestHeaders());
  return { ok: true as const };
});

export const requestPasswordResetFn = createServerFn({ method: "POST" })
  .validator(zodValidator(forgotPasswordSchema))
  .handler(async ({ data }) => {
    await requestOrganizerPasswordReset(getAuth(), data);
    return { ok: true as const };
  });

export const resetPasswordFn = createServerFn({ method: "POST" })
  .validator(zodValidator(resetPasswordSchema))
  .handler(async ({ data }) => {
    await resetOrganizerPassword(getAuth(), data);
    return { ok: true as const };
  });
