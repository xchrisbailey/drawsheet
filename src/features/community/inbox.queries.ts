import { queryOptions } from "@tanstack/react-query";
import { getPlayerInboxFn } from "./inbox.functions.ts";

export const inboxKeys = {
  all: ["community", "inbox"] as const,
};

export function inboxQueryOptions() {
  return queryOptions({
    queryKey: inboxKeys.all,
    queryFn: () => getPlayerInboxFn(),
  });
}
