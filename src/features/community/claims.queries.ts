import { queryOptions } from "@tanstack/react-query";
import { listClaimPlayersFn, listLinkedPlayersFn } from "./claims.functions.ts";

export const claimsKeys = {
  all: ["community", "claims"] as const,
  league: (leagueId: string) => ["community", "claims", "league", leagueId] as const,
  linked: () => ["community", "claims", "linked"] as const,
};

export function claimPlayersQueryOptions(leagueId: string) {
  return queryOptions({
    queryKey: claimsKeys.league(leagueId),
    queryFn: () => listClaimPlayersFn({ data: { leagueId } }),
  });
}

export function linkedPlayersQueryOptions() {
  return queryOptions({
    queryKey: claimsKeys.linked(),
    queryFn: () => listLinkedPlayersFn(),
  });
}
