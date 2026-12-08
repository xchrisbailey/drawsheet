import { queryOptions } from "@tanstack/react-query";
import { getSeasonDetailFn, listLeagueSeasonsFn } from "./seasons.functions.ts";

export const seasonsKeys = {
  all: ["seasons"] as const,
  league: (leagueId: string) => ["seasons", "league", leagueId] as const,
  detail: (leagueId: string, seasonId: string) =>
    ["seasons", "detail", leagueId, seasonId] as const,
};

export function leagueSeasonsQueryOptions(leagueId: string) {
  return queryOptions({
    queryKey: seasonsKeys.league(leagueId),
    queryFn: () => listLeagueSeasonsFn({ data: { leagueId } }),
  });
}

export function seasonDetailQueryOptions(leagueId: string, seasonId: string) {
  return queryOptions({
    queryKey: seasonsKeys.detail(leagueId, seasonId),
    queryFn: () => getSeasonDetailFn({ data: { leagueId, seasonId } }),
  });
}
