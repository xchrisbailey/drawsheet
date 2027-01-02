import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";
import { AVAILABILITY_RESPONSES } from "#/features/availability/availability.schema.ts";
import { systemClock } from "#/server/clock.ts";
import { getDatabase } from "#/server/db.ts";
import { baseUrl } from "#/server/env.ts";
import { zodValidator } from "#/server/errors.ts";
import { playerAuthed } from "#/server/middleware.ts";
import { getNotificationTransport } from "#/server/notifications.ts";
import { setPlayerAvailability } from "./availability.server.ts";
import { getDashboard } from "./dashboard.server.ts";

const setAvailabilitySchema = z.object({
  playerId: z.string().min(1),
  leagueDayId: z.string().min(1),
  response: z.enum(AVAILABILITY_RESPONSES),
});

export const getDashboardFn = createServerFn({ method: "GET" })
  .middleware([playerAuthed])
  .handler(({ context }) => getDashboard(getDatabase().db, systemClock, context.account.id));

export const setAvailabilityFn = createServerFn({ method: "POST" })
  .middleware([playerAuthed])
  .validator(zodValidator(setAvailabilitySchema))
  .handler(({ context, data }) =>
    setPlayerAvailability(getDatabase().db, systemClock, context.account.id, data, {
      notifications: getNotificationTransport(),
      baseURL: baseUrl(),
    }),
  );
