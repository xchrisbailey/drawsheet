import { queryOptions } from "@tanstack/react-query";
import { listLeaguePlayersFn } from "./players.functions.ts";

export const playersKeys = {
  all: ["players"] as const,
  league: (leagueId: string) => ["players", "league", leagueId] as const,
};

export function leaguePlayersQueryOptions(leagueId: string) {
  return queryOptions({
    queryKey: playersKeys.league(leagueId),
    queryFn: () => listLeaguePlayersFn({ data: { leagueId } }),
  });
}
