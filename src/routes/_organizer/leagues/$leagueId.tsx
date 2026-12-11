import { useSuspenseQuery } from "@tanstack/react-query";
import { createFileRoute, Link, Outlet } from "@tanstack/react-router";
import {
  ArrowLeftIcon,
  CalendarDaysIcon,
  LayoutGridIcon,
  SettingsIcon,
  UsersIcon,
} from "lucide-react";
import { Button } from "#/components/ui/button.tsx";
import { Card } from "#/components/ui/card.tsx";
import { GenderCategoryPill } from "#/features/leagues/components/gender-category-pill.tsx";
import { leagueDetailQueryOptions } from "#/features/leagues/leagues.queries.ts";
import { toAppError } from "#/server/errors.ts";

export const Route = createFileRoute("/_organizer/leagues/$leagueId")({
  loader: ({ context, params }) =>
    context.queryClient.ensureQueryData(leagueDetailQueryOptions(params.leagueId)),
  errorComponent: LeagueRouteError,
  component: LeagueLayout,
});

function LeagueLayout() {
  const { leagueId } = Route.useParams();
  const { data: league } = useSuspenseQuery(leagueDetailQueryOptions(leagueId));

  return (
    <div className="flex flex-col gap-6">
      <div className="flex flex-col gap-3">
        <Link
          to="/"
          className="inline-flex w-fit items-center gap-1.5 text-callout text-text-muted hover:text-text no-underline outline-none focus-visible:outline-solid focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary rounded-xs"
        >
          <ArrowLeftIcon className="h-4 w-4" aria-hidden="true" />
          All Leagues
        </Link>

        <div className="flex flex-wrap items-start justify-between gap-3">
          <div className="min-w-0 flex-1 flex flex-col gap-1">
            <h1 className="wrap-anywhere text-title1 text-text">{league.name}</h1>
            <p className="wrap-anywhere text-callout text-text-muted">
              {league.defaultVenue} · {league.timezone}
            </p>
          </div>

          <div className="flex shrink-0 items-center gap-2">
            <span className="rounded-full bg-bg-subtle px-3 py-1 text-caption font-medium text-text capitalize">
              {league.discipline}
            </span>
            <span className="rounded-full bg-primary-subtle px-3 py-1 text-caption font-medium text-primary-text capitalize">
              {league.format} format
            </span>
            <GenderCategoryPill category={league.genderCategory} size="md" />
          </div>
        </div>

        <nav
          aria-label="League sections"
          className="flex flex-wrap items-center gap-1 border-b border-border"
        >
          <Link
            to="/leagues/$leagueId"
            params={{ leagueId }}
            activeOptions={{ exact: true }}
            activeProps={{
              className: "border-primary text-text font-medium",
            }}
            inactiveProps={{
              className: "border-transparent text-text-muted hover:text-text",
            }}
            className="inline-flex items-center gap-2 border-b-2 px-3 py-2.5 text-callout no-underline transition-colors duration-150 outline-none focus-visible:outline-solid focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary rounded-t-xs"
          >
            <LayoutGridIcon className="h-4 w-4" aria-hidden="true" />
            Overview
          </Link>
          <Link
            to="/leagues/$leagueId/seasons"
            params={{ leagueId }}
            activeProps={{
              className: "border-primary text-text font-medium",
            }}
            inactiveProps={{
              className: "border-transparent text-text-muted hover:text-text",
            }}
            className="inline-flex items-center gap-2 border-b-2 px-3 py-2.5 text-callout no-underline transition-colors duration-150 outline-none focus-visible:outline-solid focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary rounded-t-xs"
          >
            <CalendarDaysIcon className="h-4 w-4" aria-hidden="true" />
            Seasons
          </Link>
          <Link
            to="/leagues/$leagueId/players"
            params={{ leagueId }}
            activeProps={{
              className: "border-primary text-text font-medium",
            }}
            inactiveProps={{
              className: "border-transparent text-text-muted hover:text-text",
            }}
            className="inline-flex items-center gap-2 border-b-2 px-3 py-2.5 text-callout no-underline transition-colors duration-150 outline-none focus-visible:outline-solid focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary rounded-t-xs"
          >
            <UsersIcon className="h-4 w-4" aria-hidden="true" />
            Players &amp; Sub List
          </Link>
          <Link
            to="/leagues/$leagueId/settings"
            params={{ leagueId }}
            activeProps={{
              className: "border-primary text-text font-medium",
            }}
            inactiveProps={{
              className: "border-transparent text-text-muted hover:text-text",
            }}
            className="inline-flex items-center gap-2 border-b-2 px-3 py-2.5 text-callout no-underline transition-colors duration-150 outline-none focus-visible:outline-solid focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary rounded-t-xs"
          >
            <SettingsIcon className="h-4 w-4" aria-hidden="true" />
            Settings &amp; Organizers
          </Link>
        </nav>
      </div>

      <Outlet />
    </div>
  );
}

function LeagueRouteError({ error }: { error: unknown }) {
  const appError = toAppError(error);

  return (
    <Card className="mx-auto max-w-lg flex flex-col items-start gap-3">
      <h1 className="text-title2 text-text">
        {appError.code === "FORBIDDEN" ? "Access denied" : "League unavailable"}
      </h1>
      <p className="text-body text-text-muted">{appError.message}</p>
      <Button render={<Link to="/" />} variant="secondary">
        Back to Leagues
      </Button>
    </Card>
  );
}
