import { queryOptions } from "@tanstack/react-query";
import { listSeasonInvitationsFn, searchPlayersFn } from "./search.functions.ts";
import type { PlayerSearchFilters } from "./search.schema.ts";

export const searchKeys = {
  all: ["community", "search"] as const,
  results: (leagueId: string, seasonId: string, filters: PlayerSearchFilters = {}) =>
    [
      "community",
      "search",
      "results",
      leagueId,
      seasonId,
      filters.location ?? "",
      filters.availability ?? "",
      filters.preference ?? "",
      filters.minNtrp ?? "",
      filters.maxNtrp ?? "",
      filters.minUtr ?? "",
      filters.maxUtr ?? "",
      filters.kind ?? "",
    ] as const,
  invitations: (leagueId: string, seasonId: string) =>
    ["community", "search", "invitations", leagueId, seasonId] as const,
};

function searchRequest(leagueId: string, seasonId: string, filters: PlayerSearchFilters) {
  return { ...filters, leagueId, seasonId };
}

export function playerSearchQueryOptions(
  leagueId: string,
  seasonId: string,
  filters: PlayerSearchFilters = {},
) {
  return queryOptions({
    queryKey: searchKeys.results(leagueId, seasonId, filters),
    queryFn: () => searchPlayersFn({ data: searchRequest(leagueId, seasonId, filters) }),
  });
}

export function seasonInvitationsQueryOptions(leagueId: string, seasonId: string) {
  return queryOptions({
    queryKey: searchKeys.invitations(leagueId, seasonId),
    queryFn: () => listSeasonInvitationsFn({ data: { leagueId, seasonId } }),
  });
}
