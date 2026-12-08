import { queryOptions } from "@tanstack/react-query";
import { getMatchResultAuditFn, getSeasonStandingsFn } from "./results.functions.ts";

export const resultsKeys = {
  all: ["results"] as const,
  standings: (leagueId: string, seasonId: string) =>
    ["results", "standings", leagueId, seasonId] as const,
  audit: (leagueId: string, seasonId: string, matchId: string) =>
    ["results", "audit", leagueId, seasonId, matchId] as const,
};

export function seasonStandingsQueryOptions(leagueId: string, seasonId: string) {
  return queryOptions({
    queryKey: resultsKeys.standings(leagueId, seasonId),
    queryFn: () => getSeasonStandingsFn({ data: { leagueId, seasonId } }),
  });
}

export function matchResultAuditQueryOptions(leagueId: string, seasonId: string, matchId: string) {
  return queryOptions({
    queryKey: resultsKeys.audit(leagueId, seasonId, matchId),
    queryFn: () => getMatchResultAuditFn({ data: { leagueId, seasonId, matchId } }),
  });
}
