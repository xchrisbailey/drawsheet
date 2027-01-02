import { queryOptions } from "@tanstack/react-query";
import { getEntryStatusFn, listApplicationsFn, listDiscoverListingsFn } from "./entry.functions.ts";
import type { DiscoverFilters } from "./entry.schema.ts";

export const entryKeys = {
  all: ["community", "entry"] as const,
  discover: (filters: DiscoverFilters) =>
    [
      "community",
      "entry",
      "discover",
      filters.location ?? "",
      filters.level ?? "",
      filters.schedule ?? "",
      filters.format ?? "all",
      filters.availability ?? "all",
    ] as const,
  status: (seasonId: string) => ["community", "entry", "status", seasonId] as const,
  applications: (leagueId: string, seasonId: string) =>
    ["community", "entry", "applications", leagueId, seasonId] as const,
};

export function discoverListingsQueryOptions(filters: DiscoverFilters) {
  return queryOptions({
    queryKey: entryKeys.discover(filters),
    queryFn: () => listDiscoverListingsFn({ data: filters }),
  });
}

export function entryStatusQueryOptions(seasonId: string) {
  return queryOptions({
    queryKey: entryKeys.status(seasonId),
    queryFn: () => getEntryStatusFn({ data: { seasonId } }),
  });
}

export function applicationsQueryOptions(leagueId: string, seasonId: string) {
  return queryOptions({
    queryKey: entryKeys.applications(leagueId, seasonId),
    queryFn: () => listApplicationsFn({ data: { leagueId, seasonId } }),
  });
}
