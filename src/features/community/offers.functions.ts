import { createServerFn } from "@tanstack/react-start";
import { systemClock } from "#/server/clock.ts";
import { getDatabase } from "#/server/db.ts";
import { baseUrl } from "#/server/env.ts";
import { zodValidator } from "#/server/errors.ts";
import { playerAuthed } from "#/server/middleware.ts";
import { getNotificationTransport } from "#/server/notifications.ts";
import { respondToMatchOfferSchema } from "./offers.schema.ts";
import { listPlayerOffers, respondToPlayerOffer } from "./offers.server.ts";

export const listMatchOffersFn = createServerFn({ method: "GET" })
  .middleware([playerAuthed])
  .handler(async ({ context }) => {
    return listPlayerOffers(getDatabase().db, context.account.id, systemClock);
  });

export const respondToMatchOfferFn = createServerFn({ method: "POST" })
  .middleware([playerAuthed])
  .validator(zodValidator(respondToMatchOfferSchema))
  .handler(async ({ context, data }) => {
    return respondToPlayerOffer(
      getDatabase().db,
      systemClock,
      getNotificationTransport(),
      context.account.id,
      data,
      baseUrl(),
    );
  });
