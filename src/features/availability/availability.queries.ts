import { queryOptions } from "@tanstack/react-query";
import { getLeagueDayAvailabilityFn } from "./availability.functions.ts";

export const availabilityKeys = {
  all: ["availability"] as const,
  leagueDay: (leagueId: string, seasonId: string, leagueDayId: string) =>
    ["availability", "leagueDay", leagueId, seasonId, leagueDayId] as const,
};

export function leagueDayAvailabilityQueryOptions(
  leagueId: string,
  seasonId: string,
  leagueDayId: string,
) {
  return queryOptions({
    queryKey: availabilityKeys.leagueDay(leagueId, seasonId, leagueDayId),
    queryFn: () => getLeagueDayAvailabilityFn({ data: { leagueId, seasonId, leagueDayId } }),
  });
}
