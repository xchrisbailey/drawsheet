import { queryOptions } from "@tanstack/react-query";
import { getRecruitmentSettingsFn } from "./recruitment.functions.ts";

export const recruitmentKeys = {
  all: ["community", "recruitment"] as const,
  settings: (leagueId: string, seasonId: string) =>
    ["community", "recruitment", "settings", leagueId, seasonId] as const,
};

export function recruitmentSettingsQueryOptions(leagueId: string, seasonId: string) {
  return queryOptions({
    queryKey: recruitmentKeys.settings(leagueId, seasonId),
    queryFn: () => getRecruitmentSettingsFn({ data: { leagueId, seasonId } }),
  });
}
