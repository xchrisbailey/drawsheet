import { queryOptions } from "@tanstack/react-query";
import { listMatchOffersFn } from "./offers.functions.ts";

export const offerKeys = {
  all: ["community", "offers"] as const,
  list: () => ["community", "offers", "list"] as const,
};

export function matchOffersQueryOptions() {
  return queryOptions({
    queryKey: offerKeys.list(),
    queryFn: () => listMatchOffersFn(),
  });
}
