import { queryOptions } from "@tanstack/react-query";
import { getPlayerPerformanceFn, getPlayerRecentResultsFn } from "./stats.functions.ts";

export const statsKeys = {
  all: ["community", "stats"] as const,
  performance: () => ["community", "stats", "performance"] as const,
  recent: () => ["community", "stats", "recent"] as const,
};

export function performanceQueryOptions(scope = "all") {
  return queryOptions({
    queryKey: [...statsKeys.performance(), scope],
    queryFn: () => getPlayerPerformanceFn({ data: { scope } }),
  });
}

export function recentResultsQueryOptions() {
  return queryOptions({
    queryKey: statsKeys.recent(),
    queryFn: () => getPlayerRecentResultsFn(),
  });
}
