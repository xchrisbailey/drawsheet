import { createMiddleware } from "@tanstack/react-start";
import { getRequestHeaders } from "@tanstack/react-start/server";
import { requireOrganizer } from "#/features/auth/auth.server.ts";
import { getAuth } from "./auth.ts";

/** Protects organizer server functions at the backend boundary. */
export const authed = createMiddleware({ type: "function" }).server(async ({ next }) => {
  const organizer = await requireOrganizer(getAuth(), getRequestHeaders());
  return next({ context: { organizer } });
});
