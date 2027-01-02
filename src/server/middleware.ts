import { createMiddleware } from "@tanstack/react-start";
import { getRequestHeaders } from "@tanstack/react-start/server";
import { requireAccount, requireOrganizer, requirePlayer } from "#/features/auth/auth.server.ts";
import { getAuth } from "./auth.ts";

/** Protects organizer server functions at the backend boundary. */
export const authed = createMiddleware({ type: "function" }).server(async ({ next }) => {
  const organizer = await requireOrganizer(getAuth(), getRequestHeaders());
  return next({ context: { organizer } });
});

/** Requires a signed-in account, regardless of role. */
export const accountAuthed = createMiddleware({ type: "function" }).server(async ({ next }) => {
  const account = await requireAccount(getAuth(), getRequestHeaders());
  return next({ context: { account } });
});

/** Protects player server functions; only activated player accounts pass. */
export const playerAuthed = createMiddleware({ type: "function" }).server(async ({ next }) => {
  const account = await requirePlayer(getAuth(), getRequestHeaders());
  return next({ context: { account } });
});
