import { createServerFn } from "@tanstack/react-start";
import { getDatabase } from "#/server/db.ts";
import { zodValidator } from "#/server/errors.ts";
import { authed, playerAuthed } from "#/server/middleware.ts";
import {
  applicationDecisionSchema,
  discoverFiltersSchema,
  entrySeasonKeySchema,
  entrySeasonOrganizerKeySchema,
} from "./entry.schema.ts";
import {
  approveApplication,
  getEntryStatus,
  listApplications,
  listDiscoverListings,
  rejectApplication,
  requestEntry,
  withdrawEntry,
} from "./entry.server.ts";

export const listDiscoverListingsFn = createServerFn({ method: "GET" })
  .middleware([playerAuthed])
  .validator(zodValidator(discoverFiltersSchema))
  .handler(({ context, data }) => listDiscoverListings(getDatabase().db, context.account.id, data));

export const getDiscoverListingsFn = listDiscoverListingsFn;

export const requestEntryFn = createServerFn({ method: "POST" })
  .middleware([playerAuthed])
  .validator(zodValidator(entrySeasonKeySchema))
  .handler(({ context, data }) => {
    const db = getDatabase().db;
    requestEntry(db, context.account.id, data.seasonId);
    return getEntryStatus(db, context.account.id, data.seasonId);
  });

export const withdrawEntryFn = createServerFn({ method: "POST" })
  .middleware([playerAuthed])
  .validator(zodValidator(entrySeasonKeySchema))
  .handler(({ context, data }) => {
    const db = getDatabase().db;
    withdrawEntry(db, context.account.id, data.seasonId);
    return getEntryStatus(db, context.account.id, data.seasonId);
  });

export const getEntryStatusFn = createServerFn({ method: "GET" })
  .middleware([playerAuthed])
  .validator(zodValidator(entrySeasonKeySchema))
  .handler(({ context, data }) =>
    getEntryStatus(getDatabase().db, context.account.id, data.seasonId),
  );

export const listApplicationsFn = createServerFn({ method: "GET" })
  .middleware([authed])
  .validator(zodValidator(entrySeasonOrganizerKeySchema))
  .handler(async ({ context, data }) =>
    listApplications(getDatabase().db, context.organizer.id, data.leagueId, data.seasonId),
  );

export const approveApplicationFn = createServerFn({ method: "POST" })
  .middleware([authed])
  .validator(zodValidator(applicationDecisionSchema))
  .handler(async ({ context, data }) => {
    await approveApplication(
      getDatabase().db,
      context.organizer.id,
      data.leagueId,
      data.seasonId,
      data.userId,
    );
  });

export const rejectApplicationFn = createServerFn({ method: "POST" })
  .middleware([authed])
  .validator(zodValidator(applicationDecisionSchema))
  .handler(async ({ context, data }) => {
    await rejectApplication(
      getDatabase().db,
      context.organizer.id,
      data.leagueId,
      data.seasonId,
      data.userId,
    );
  });
