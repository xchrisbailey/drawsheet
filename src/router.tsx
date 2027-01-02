import { QueryClient } from "@tanstack/react-query";
import { createRouter } from "@tanstack/react-router";
import { setupRouterSsrQueryIntegration } from "@tanstack/react-router-ssr-query";
import { AppPending } from "#/components/app-pending.tsx";
import { routeTree } from "./routeTree.gen";

export function getRouter() {
  const queryClient = new QueryClient({
    defaultOptions: {
      queries: { staleTime: 30_000 },
    },
  });

  // Role switches, corrected scores and revoked consent must be reflected on return.
  queryClient.setQueryDefaults(["community"], { staleTime: 0, gcTime: 0 });
  const router = createRouter({
    routeTree,
    context: { queryClient },
    scrollRestoration: true,
    defaultPreload: "intent",
    defaultPreloadStaleTime: 0,
    // Pending route matches suspend the root outlet. Without a pending
    // component React hides the outgoing page and paints an empty one.
    defaultPendingComponent: AppPending,
    // Show it only while the route actually loads, not the router's 500ms floor.
    defaultPendingMinMs: 0,
  });

  setupRouterSsrQueryIntegration({ router, queryClient });
  return router;
}

declare module "@tanstack/react-router" {
  interface Register {
    router: ReturnType<typeof getRouter>;
  }
}
