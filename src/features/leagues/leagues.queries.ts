import { queryOptions } from "@tanstack/react-query";
import { getLeagueDetailFn, listLeaguesFn } from "./leagues.functions.ts";

export const leaguesKeys = {
  all: ["leagues"] as const,
  list: () => ["leagues", "list"] as const,
  detail: (leagueId: string) => ["leagues", "detail", leagueId] as const,
};

export function leaguesQueryOptions() {
  return queryOptions({
    queryKey: leaguesKeys.list(),
    queryFn: () => listLeaguesFn(),
  });
}

export function leagueDetailQueryOptions(leagueId: string) {
  return queryOptions({
    queryKey: leaguesKeys.detail(leagueId),
    queryFn: () => getLeagueDetailFn({ data: { leagueId } }),
  });
}
