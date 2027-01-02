import { createServerFn } from "@tanstack/react-start";
import { getDatabase } from "#/server/db.ts";
import { zodValidator } from "#/server/errors.ts";
import { authed } from "#/server/middleware.ts";
import {
  closeRecruitmentSchema,
  recruitmentSeasonKeySchema,
  updateRecruitmentSettingsSchema,
} from "./recruitment.schema.ts";
import {
  closeRecruitment,
  getRecruitmentSettings,
  updateRecruitmentSettings,
} from "./recruitment.server.ts";

export const getRecruitmentSettingsFn = createServerFn({ method: "GET" })
  .middleware([authed])
  .validator(zodValidator(recruitmentSeasonKeySchema))
  .handler(async ({ context, data }) => {
    return getRecruitmentSettings(
      getDatabase().db,
      context.organizer.id,
      data.leagueId,
      data.seasonId,
    );
  });

export const updateRecruitmentSettingsFn = createServerFn({ method: "POST" })
  .middleware([authed])
  .validator(zodValidator(updateRecruitmentSettingsSchema))
  .handler(async ({ context, data }) => {
    const { leagueId, seasonId, ...input } = data;
    return updateRecruitmentSettings(
      getDatabase().db,
      context.organizer.id,
      leagueId,
      seasonId,
      input,
    );
  });

export const closeRecruitmentFn = createServerFn({ method: "POST" })
  .middleware([authed])
  .validator(zodValidator(closeRecruitmentSchema))
  .handler(async ({ context, data }) => {
    return closeRecruitment(getDatabase().db, context.organizer.id, data.leagueId, data.seasonId);
  });
