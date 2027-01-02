import { createServerFn } from "@tanstack/react-start";
import { getDatabase } from "#/server/db.ts";
import { zodValidator } from "#/server/errors.ts";
import { authed, playerAuthed } from "#/server/middleware.ts";
import {
  organizerVolunteerKeySchema,
  organizerVolunteerSeasonKeySchema,
  subEnrollmentSeasonKeySchema,
} from "./volunteer.schema.ts";
import {
  approveVolunteer,
  getSeasonVolunteers,
  getSubEnrollmentState,
  listMySubLists,
  rejectVolunteer,
  volunteer,
  withdrawVolunteer,
} from "./volunteer.server.ts";

export const getSubEnrollmentFn = createServerFn({ method: "GET" })
  .middleware([playerAuthed])
  .validator(zodValidator(subEnrollmentSeasonKeySchema))
  .handler(({ context, data }) =>
    getSubEnrollmentState(getDatabase().db, context.account.id, data.seasonId),
  );

export const volunteerFn = createServerFn({ method: "POST" })
  .middleware([playerAuthed])
  .validator(zodValidator(subEnrollmentSeasonKeySchema))
  .handler(({ context, data }) => {
    const db = getDatabase().db;
    volunteer(db, context.account.id, data.seasonId);
    return getSubEnrollmentState(db, context.account.id, data.seasonId);
  });

export const withdrawVolunteerFn = createServerFn({ method: "POST" })
  .middleware([playerAuthed])
  .validator(zodValidator(subEnrollmentSeasonKeySchema))
  .handler(({ context, data }) => {
    const db = getDatabase().db;
    withdrawVolunteer(db, context.account.id, data.seasonId);
    return getSubEnrollmentState(db, context.account.id, data.seasonId);
  });

export const listMySubListsFn = createServerFn({ method: "GET" })
  .middleware([playerAuthed])
  .handler(({ context }) => listMySubLists(getDatabase().db, context.account.id));

export const getSeasonVolunteersFn = createServerFn({ method: "GET" })
  .middleware([authed])
  .validator(zodValidator(organizerVolunteerSeasonKeySchema))
  .handler(async ({ context, data }) =>
    getSeasonVolunteers(getDatabase().db, context.organizer.id, data.leagueId, data.seasonId),
  );

export const approveVolunteerFn = createServerFn({ method: "POST" })
  .middleware([authed])
  .validator(zodValidator(organizerVolunteerKeySchema))
  .handler(async ({ context, data }) => {
    await approveVolunteer(
      getDatabase().db,
      context.organizer.id,
      data.leagueId,
      data.seasonId,
      data.playerId,
    );
  });

export const rejectVolunteerFn = createServerFn({ method: "POST" })
  .middleware([authed])
  .validator(zodValidator(organizerVolunteerKeySchema))
  .handler(async ({ context, data }) => {
    await rejectVolunteer(
      getDatabase().db,
      context.organizer.id,
      data.leagueId,
      data.seasonId,
      data.playerId,
    );
  });
