import { queryOptions } from "@tanstack/react-query";
import { getPlayerProfileFn } from "./profile.functions.ts";

export const profileKeys = {
  all: ["community", "profile"] as const,
};

export function playerProfileQueryOptions() {
  return queryOptions({
    queryKey: profileKeys.all,
    queryFn: () => getPlayerProfileFn(),
  });
}
