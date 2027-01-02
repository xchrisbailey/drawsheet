import { queryOptions } from "@tanstack/react-query";
import {
  getSeasonVolunteersFn,
  getSubEnrollmentFn,
  listMySubListsFn,
} from "./volunteer.functions.ts";

export const volunteerKeys = {
  all: ["community", "volunteer"] as const,
  state: (seasonId: string) => ["community", "volunteer", "state", seasonId] as const,
  season: (leagueId: string, seasonId: string) =>
    ["community", "volunteer", "season", leagueId, seasonId] as const,
  mine: ["community", "volunteer", "mine"] as const,
};

export function subEnrollmentStateQueryOptions(seasonId: string) {
  return queryOptions({
    queryKey: volunteerKeys.state(seasonId),
    queryFn: () => getSubEnrollmentFn({ data: { seasonId } }),
  });
}

export function seasonVolunteersQueryOptions(leagueId: string, seasonId: string) {
  return queryOptions({
    queryKey: volunteerKeys.season(leagueId, seasonId),
    queryFn: () => getSeasonVolunteersFn({ data: { leagueId, seasonId } }),
  });
}

export function mySubListsQueryOptions() {
  return queryOptions({
    queryKey: volunteerKeys.mine,
    queryFn: () => listMySubListsFn(),
  });
}
