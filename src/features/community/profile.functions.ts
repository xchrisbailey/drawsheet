import { createServerFn } from "@tanstack/react-start";
import { getDatabase } from "#/server/db.ts";
import { zodValidator } from "#/server/errors.ts";
import { playerAuthed } from "#/server/middleware.ts";
import { playerProfileInputSchema } from "./profile.schema.ts";
import { getPlayerProfile, updatePlayerProfile } from "./profile.server.ts";

export const getPlayerProfileFn = createServerFn({ method: "GET" })
  .middleware([playerAuthed])
  .handler(async ({ context }) => {
    return getPlayerProfile(getDatabase().db, context.account.id, context.account.name);
  });

export const updatePlayerProfileFn = createServerFn({ method: "POST" })
  .middleware([playerAuthed])
  .validator(zodValidator(playerProfileInputSchema))
  .handler(async ({ context, data }) => {
    return updatePlayerProfile(getDatabase().db, context.account.id, data);
  });

export const savePlayerProfileFn = updatePlayerProfileFn;
