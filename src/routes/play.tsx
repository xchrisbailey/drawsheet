import { Dashboard } from "#/features/community/dashboard.tsx";
import { PlayerInbox } from "#/features/community/inbox.tsx";
import { inboxQueryOptions } from "#/features/community/inbox.queries.ts";
import { matchOffersQueryOptions } from "#/features/community/offers.queries.ts";
import { useQuery } from "@tanstack/react-query";
import { Performance } from "#/features/community/stats.tsx";
import { Link } from "@tanstack/react-router";
import { z } from "zod";
import { PlayerProfile } from "#/features/community/profile.tsx";
import { LinkedPlayers } from "#/features/community/claims.tsx";
import { DiscoverLeagues } from "#/features/community/entry.tsx";
import { MatchOffers } from "#/features/community/offers.tsx";

import { createFileRoute, redirect, useRouter } from "@tanstack/react-router";
import { PlayerAccountHome } from "#/features/community/components/player-account-home.tsx";
import {
  activatePlayerProfileFn,
  addOrganizerRoleFn,
  getSessionAccountFn,
  signOutAccountFn,
} from "#/features/auth/auth.functions.ts";

const sections = [
  { value: "home", label: "Home" },
  { value: "inbox", label: "Inbox" },
  { value: "stats", label: "Performance" },
  { value: "discover", label: "Find leagues" },

  { value: "links", label: "Linked Players" },
  { value: "profile", label: "Profile" },
] as const;
const playerSearch = z.object({
  view: z.enum(["home", "discover", "stats", "inbox", "links", "profile"]).optional(),
});

export const Route = createFileRoute("/play")({
  validateSearch: playerSearch,
  beforeLoad: async ({ search }) => {
    const account = await getSessionAccountFn();
    if (!account) {
      redirect({
        to: "/sign-in",
        search: { redirect: search.view ? `/play?view=${search.view}` : "/play" },
        throw: true,
      });
      throw new Error("Redirect to sign-in");
    }
    return { account };
  },
  component: PlayAccountPage,
});

function PlayAccountPage() {
  const { account } = Route.useRouteContext();
  const router = useRouter();

  return (
    <PlayerAccountHome
      account={account}
      content={<PlayerSections />}
      actions={{
        activatePlayer: async (input) => activatePlayerProfileFn({ data: input }),
        addOrganizerRole: async () => addOrganizerRoleFn(),
        signOut: async () => {
          await signOutAccountFn();
          router.options.context.queryClient.clear();
          await router.invalidate();
          await router.navigate({ to: "/sign-in" });
        },
      }}
      onAccountUpdated={async () => {
        await router.invalidate();
      }}
    />
  );
}

function PlayerSections() {
  const inbox = useQuery(inboxQueryOptions());
  const offers = useQuery(matchOffersQueryOptions());
  const count =
    (inbox.data?.alertCount ?? 0) +
    (inbox.data?.notificationsEnabled ? (offers.data?.length ?? 0) : 0);
  const { view = "home" } = Route.useSearch();
  return (
    <>
      <nav
        className="flex flex-wrap gap-1 border-b border-border pb-2"
        aria-label="Player sections"
      >
        {sections.map(({ value, label }) => (
          <Link
            key={value}
            to="/play"
            search={{ view: value }}
            aria-current={value === view ? "page" : undefined}
            className="inline-flex min-h-11 items-center rounded-md px-3 text-callout text-text-muted hover:bg-bg-subtle active:bg-bg-muted aria-[current=page]:bg-primary-subtle aria-[current=page]:text-primary-text focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary"
          >
            {label}
            {value === "inbox" && count > 0 ? ` (${count})` : null}
          </Link>
        ))}
      </nav>
      {view === "discover" ? <DiscoverLeagues /> : null}
      {view === "home" ? <Dashboard /> : null}
      {view === "stats" ? <Performance /> : null}
      {view === "inbox" ? (
        <>
          <MatchOffers />
          <PlayerInbox />
        </>
      ) : null}
      {view === "links" ? <LinkedPlayers /> : null}
      {view === "profile" ? <PlayerProfile /> : null}
    </>
  );
}
