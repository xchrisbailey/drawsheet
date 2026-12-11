import { useSuspenseQuery } from "@tanstack/react-query";
import { createFileRoute, Link } from "@tanstack/react-router";
import {
  CalendarDaysIcon,
  ClockIcon,
  MapPinIcon,
  PlusIcon,
  SettingsIcon,
  TrophyIcon,
  UsersIcon,
} from "lucide-react";
import { Button } from "#/components/ui/button.tsx";
import { Card } from "#/components/ui/card.tsx";
import { GenderCategoryPill } from "#/features/leagues/components/gender-category-pill.tsx";
import { leaguesQueryOptions } from "#/features/leagues/leagues.queries.ts";

export const Route = createFileRoute("/_organizer/")({
  loader: ({ context }) => context.queryClient.ensureQueryData(leaguesQueryOptions()),
  component: OrganizerHomePage,
});

function OrganizerHomePage() {
  const { organizer } = Route.useRouteContext();
  const { data: leagues } = useSuspenseQuery(leaguesQueryOptions());

  if (leagues.length === 0) {
    return (
      <div className="flex flex-col gap-6">
        <div className="flex flex-col gap-1">
          <h1 className="text-title1 text-text">Leagues</h1>
          <p className="text-body text-text-muted">
            Signed in as <span className="font-medium text-text">{organizer.name}</span>. Your
            organizer workspace is ready.
          </p>
        </div>

        <Card className="flex flex-col gap-4">
          <div className="flex flex-col gap-2">
            <div className="inline-flex w-fit items-center gap-2 rounded-full bg-accent-subtle px-3 py-1 text-caption font-medium text-accent-text">
              Ready for your first League
            </div>
            <h2 className="mt-1 text-title2 text-text">No Leagues yet</h2>
            <p className="max-w-xl text-body text-text-muted">
              Leagues organize recurring singles or doubles tennis competitions in Team or Pool
              format—turning Player Availability into confirmed League Day Lineups and standings.
            </p>
            <div className="pt-2">
              <Button render={<Link to="/leagues/new" />}>
                <PlusIcon className="h-4 w-4" aria-hidden="true" />
                Create your first League
              </Button>
            </div>
          </div>

          <div className="grid gap-3 pt-2 sm:grid-cols-3">
            <div className="flex items-start gap-3 rounded-md border border-border bg-bg p-4">
              <TrophyIcon className="mt-0.5 h-4 w-4 shrink-0 text-text-muted" aria-hidden="true" />
              <div className="flex flex-col gap-0.5">
                <span className="text-callout font-medium text-text">Team &amp; Pool formats</span>
                <span className="text-caption text-text-muted">
                  Configure singles or doubles, courts, and Timezone defaults.
                </span>
              </div>
            </div>

            <div className="flex items-start gap-3 rounded-md border border-border bg-bg p-4">
              <UsersIcon className="mt-0.5 h-4 w-4 shrink-0 text-text-muted" aria-hidden="true" />
              <div className="flex flex-col gap-0.5">
                <span className="text-callout font-medium text-text">Magic-link Players</span>
                <span className="text-caption text-text-muted">
                  Players answer Yes, No, or Maybe without creating an account.
                </span>
              </div>
            </div>

            <div className="flex items-start gap-3 rounded-md border border-border bg-bg p-4">
              <CalendarDaysIcon
                className="mt-0.5 h-4 w-4 shrink-0 text-text-muted"
                aria-hidden="true"
              />
              <div className="flex flex-col gap-0.5">
                <span className="text-callout font-medium text-text">League Day Lineups</span>
                <span className="text-caption text-text-muted">
                  Build drafts, handle Subs, and publish court assignments.
                </span>
              </div>
            </div>
          </div>
        </Card>
      </div>
    );
  }

  return (
    <div className="flex flex-col gap-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex flex-col gap-1">
          <h1 className="text-title1 text-text">Leagues</h1>
          <p className="text-body text-text-muted">
            Select a League to manage defaults and co-organizers, or create a new League.
          </p>
        </div>

        <Button render={<Link to="/leagues/new" />}>
          <PlusIcon className="h-4 w-4" aria-hidden="true" />
          New League
        </Button>
      </div>

      <div className="grid gap-4 sm:grid-cols-2">
        {leagues.map((item) => (
          <Card key={item.id} className="flex flex-col justify-between gap-4">
            <div className="flex flex-col gap-3">
              <div className="flex items-start justify-between gap-3">
                <div className="min-w-0 flex-1">
                  <Link
                    to="/leagues/$leagueId"
                    params={{ leagueId: item.id }}
                    title={item.name}
                    className="block truncate text-title2 text-text no-underline hover:text-primary-text outline-none focus-visible:outline-solid focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary rounded-xs"
                  >
                    {item.name}
                  </Link>
                </div>

                <div className="flex shrink-0 items-center gap-1.5">
                  <span className="rounded-full bg-bg-subtle px-2.5 py-0.5 text-caption font-medium text-text capitalize">
                    {item.discipline}
                  </span>
                  <span className="rounded-full bg-primary-subtle px-2.5 py-0.5 text-caption font-medium text-primary-text capitalize">
                    {item.format}
                  </span>
                  <GenderCategoryPill category={item.genderCategory} />
                </div>
              </div>

              <div className="flex flex-col gap-1.5 text-callout text-text-muted">
                <div className="flex items-center gap-2">
                  <MapPinIcon className="h-4 w-4 shrink-0" aria-hidden="true" />
                  <span className="truncate">{item.defaultVenue}</span>
                </div>
                <div className="flex items-center gap-2">
                  <ClockIcon className="h-4 w-4 shrink-0" aria-hidden="true" />
                  <span className="truncate">
                    {item.timezone} ·{" "}
                    <span className="font-mono tabular-nums">{item.defaultCourtSlots.length}</span>{" "}
                    {item.defaultCourtSlots.length === 1 ? "court slot" : "court slots"}
                  </span>
                </div>
                <div className="flex items-center gap-2">
                  <UsersIcon className="h-4 w-4 shrink-0" aria-hidden="true" />
                  <span>
                    <span className="font-mono tabular-nums">{item.organizerCount}</span>{" "}
                    {item.organizerCount === 1 ? "Organizer" : "Organizers"}
                  </span>
                </div>
              </div>
            </div>

            <div className="flex items-center justify-between gap-2 border-t border-border pt-3">
              <Button
                render={<Link to="/leagues/$leagueId" params={{ leagueId: item.id }} />}
                variant="secondary"
                size="sm"
              >
                Open League
              </Button>
              <Button
                render={<Link to="/leagues/$leagueId/settings" params={{ leagueId: item.id }} />}
                variant="ghost"
                size="sm"
              >
                <SettingsIcon className="h-4 w-4" aria-hidden="true" />
                Settings
              </Button>
            </div>
          </Card>
        ))}
      </div>
    </div>
  );
}
