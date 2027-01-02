import { z } from "zod";
import { createServerFn } from "@tanstack/react-start";
import { getDatabase } from "#/server/db.ts";
import { playerAuthed } from "#/server/middleware.ts";
import { getPlayerPerformance, getPlayerRecentResults } from "./stats.server.ts";

/** Consolidated statistics for the signed-in Player account only. */
export const getPlayerPerformanceFn = createServerFn({ method: "GET" })
  .middleware([playerAuthed])
  .validator(z.object({ scope: z.string().max(200) }))
  .handler(async ({ context, data }) => {
    return getPlayerPerformance(getDatabase().db, context.account.id, data.scope);
  });

export const getPlayerRecentResultsFn = createServerFn({ method: "GET" })
  .middleware([playerAuthed])
  .handler(async ({ context }) => {
    return getPlayerRecentResults(getDatabase().db, context.account.id, 5);
  });
