import { queryOptions } from "@tanstack/react-query";
import { getLeagueDayLineupFn } from "./lineups.functions.ts";

export const lineupsKeys = {
  all: ["lineups"] as const,
  leagueDay: (leagueId: string, seasonId: string, leagueDayId: string) =>
    ["lineups", "leagueDay", leagueId, seasonId, leagueDayId] as const,
};

export function leagueDayLineupQueryOptions(
  leagueId: string,
  seasonId: string,
  leagueDayId: string,
) {
  return queryOptions({
    queryKey: lineupsKeys.leagueDay(leagueId, seasonId, leagueDayId),
    queryFn: () => getLeagueDayLineupFn({ data: { leagueId, seasonId, leagueDayId } }),
  });
}
