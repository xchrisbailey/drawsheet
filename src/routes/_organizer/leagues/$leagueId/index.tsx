import { useSuspenseQuery } from "@tanstack/react-query";
import { createFileRoute, Link } from "@tanstack/react-router";
import {
  BellIcon,
  CalendarDaysIcon,
  ClockIcon,
  MapPinIcon,
  SettingsIcon,
  TrophyIcon,
  UsersIcon,
} from "lucide-react";
import { Button } from "#/components/ui/button.tsx";
import { Card } from "#/components/ui/card.tsx";
import { FeeSummary } from "#/features/leagues/components/fee-summary.tsx";
import { GenderCategoryPill } from "#/features/leagues/components/gender-category-pill.tsx";
import { formatGenderCategory } from "#/features/leagues/gender-category.ts";
import { leagueDetailQueryOptions } from "#/features/leagues/leagues.queries.ts";
import { leaguePlayersQueryOptions } from "#/features/players/players.queries.ts";
import { leagueSeasonsQueryOptions } from "#/features/seasons/seasons.queries.ts";

export const Route = createFileRoute("/_organizer/leagues/$leagueId/")({
  loader: ({ context, params }) =>
    Promise.all([
      context.queryClient.ensureQueryData(leaguePlayersQueryOptions(params.leagueId)),
      context.queryClient.ensureQueryData(leagueSeasonsQueryOptions(params.leagueId)),
    ]),
  component: LeagueOverviewPage,
});

function LeagueOverviewPage() {
  const { leagueId } = Route.useParams();
  const { data: league } = useSuspenseQuery(leagueDetailQueryOptions(leagueId));
  const { data: playersData } = useSuspenseQuery(leaguePlayersQueryOptions(leagueId));
  const { data: seasonsData } = useSuspenseQuery(leagueSeasonsQueryOptions(leagueId));

  const distinctTimes = new Set(league.defaultCourtSlots.map((slot) => slot.startTime));
  const hasStaggeredFlights = distinctTimes.size > 1;

  return (
    <div className="grid gap-4 md:grid-cols-2">
      <Card className="flex flex-col gap-4">
        <div className="flex items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            <MapPinIcon className="h-4 w-4 text-text-muted" aria-hidden="true" />
            <h2 className="text-title3 text-text">Venue &amp; Default Court Slots</h2>
          </div>
          {hasStaggeredFlights ? (
            <span className="rounded-full bg-info-subtle px-2.5 py-0.5 text-caption font-medium text-info-text">
              Staggered flights
            </span>
          ) : null}
        </div>

        <div className="flex flex-col gap-1 text-callout">
          <span className="text-text font-medium">{league.defaultVenue}</span>
          <span className="text-text-muted">Timezone: {league.timezone}</span>
        </div>

        <div className="flex flex-col divide-y divide-border rounded-md border border-border bg-bg">
          {league.defaultCourtSlots.map((slot, index) => (
            <div
              key={`${slot.court}-${slot.startTime}-${index}`}
              className="flex items-center justify-between gap-2 px-3 py-2 text-callout"
            >
              <span className="font-medium text-text">{slot.court}</span>
              <span className="inline-flex items-center gap-1.5 font-mono tabular-nums text-text-muted">
                <ClockIcon className="h-3.5 w-3.5" aria-hidden="true" />
                {slot.startTime}
              </span>
            </div>
          ))}
        </div>
      </Card>

      <Card className="flex flex-col gap-4">
        <div className="flex items-center gap-2">
          <TrophyIcon className="h-4 w-4 text-text-muted" aria-hidden="true" />
          <h2 className="text-title3 text-text">Rules &amp; Availability Cadence</h2>
        </div>

        <dl className="grid grid-cols-2 gap-3 text-callout">
          <div className="rounded-md border border-border bg-bg p-3">
            <dt className="text-caption text-text-muted">Discipline</dt>
            <dd className="mt-0.5 font-medium text-text capitalize">{league.discipline}</dd>
          </div>
          <div className="rounded-md border border-border bg-bg p-3">
            <dt className="text-caption text-text-muted">Format</dt>
            <dd className="mt-0.5 font-medium text-text capitalize">{league.format}</dd>
          </div>
          {formatGenderCategory(league.genderCategory) ? (
            <div className="rounded-md border border-border bg-bg p-3">
              <dt className="text-caption text-text-muted">Gender Category</dt>
              <dd className="mt-0.5">
                <GenderCategoryPill category={league.genderCategory} />
              </dd>
            </div>
          ) : null}

          <div className="col-span-2 rounded-md border border-border bg-bg p-3">
            <dt className="text-caption text-text-muted">Fee</dt>
            <dd className="mt-1">
              <FeeSummary fee={league.fee} />
            </dd>
          </div>

          {league.format === "team" ? (
            <>
              <div className="rounded-md border border-border bg-bg p-3">
                <dt className="text-caption text-text-muted">Lines per Team Match</dt>
                <dd className="mt-0.5 font-mono tabular-nums font-medium text-text">
                  {league.teamLinesPerMatch ?? 3}
                </dd>
              </div>
              <div className="rounded-md border border-border bg-bg p-3">
                <dt className="text-caption text-text-muted">Standings ranking</dt>
                <dd className="mt-0.5 font-medium text-text">
                  {league.teamStandingsMode === "total_line_wins"
                    ? "Total Line wins"
                    : "Team Match wins"}
                </dd>
              </div>
            </>
          ) : null}

          <div className="rounded-md border border-border bg-bg p-3">
            <dt className="flex items-center gap-1 text-caption text-text-muted">
              <BellIcon className="h-3 w-3" aria-hidden="true" />
              Availability ask
            </dt>
            <dd className="mt-0.5 font-mono tabular-nums font-medium text-text">
              {league.defaultAskDaysBefore}{" "}
              {league.defaultAskDaysBefore === 1 ? "day before" : "days before"}
            </dd>
          </div>
          <div className="rounded-md border border-border bg-bg p-3">
            <dt className="flex items-center gap-1 text-caption text-text-muted">
              <BellIcon className="h-3 w-3" aria-hidden="true" />
              Auto reminder
            </dt>
            <dd className="mt-0.5 font-mono tabular-nums font-medium text-text">
              {league.defaultReminderDaysBefore}{" "}
              {league.defaultReminderDaysBefore === 1 ? "day before" : "days before"}
            </dd>
          </div>
        </dl>
      </Card>

      <Card className="flex flex-col gap-4 md:col-span-2">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-2">
            <CalendarDaysIcon className="h-4 w-4 text-text-muted" aria-hidden="true" />
            <h2 className="text-title3 text-text">
              Seasons (<span className="font-mono tabular-nums">{seasonsData.length}</span>)
            </h2>
          </div>

          <Button
            render={<Link to="/leagues/$leagueId/seasons" params={{ leagueId: league.id }} />}
            variant="secondary"
            size="sm"
          >
            <CalendarDaysIcon className="h-4 w-4" aria-hidden="true" />
            Manage Seasons
          </Button>
        </div>

        {seasonsData.length === 0 ? (
          <p className="text-callout text-text-muted">
            No Seasons created yet. Create a Season to schedule League Days, enroll{" "}
            {league.format === "team" ? "Teams" : "the Player Pool"}, and share a read-only Season
            link.
          </p>
        ) : (
          <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
            {seasonsData.slice(0, 3).map((s) => (
              <Link
                key={s.id}
                to="/leagues/$leagueId/seasons/$seasonId"
                params={{ leagueId: league.id, seasonId: s.id }}
                className="flex flex-col gap-1 rounded-md border border-border bg-bg p-3 no-underline hover:border-border-strong transition-colors duration-150 outline-none focus-visible:outline-solid focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary"
              >
                <span className="truncate text-callout font-medium text-text">{s.name}</span>
                <span className="font-mono tabular-nums text-caption text-text-muted">
                  {s.startDate} to {s.endDate}
                </span>
                <span className="text-caption text-text-muted">
                  <span className="font-mono tabular-nums">{s.leagueDayCount}</span> League Days ·{" "}
                  <span className="font-mono tabular-nums">
                    {league.format === "team" ? `${s.teamCount} Teams` : `${s.rosterCount} Pool`}
                  </span>
                </span>
              </Link>
            ))}
          </div>
        )}
      </Card>

      <Card className="flex flex-col gap-4 md:col-span-2">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-2">
            <UsersIcon className="h-4 w-4 text-text-muted" aria-hidden="true" />
            <h2 className="text-title3 text-text">Players &amp; Sub List</h2>
          </div>

          <Button
            render={<Link to="/leagues/$leagueId/players" params={{ leagueId: league.id }} />}
            variant="secondary"
            size="sm"
          >
            <UsersIcon className="h-4 w-4" aria-hidden="true" />
            Manage Players &amp; Sub List
          </Button>
        </div>

        <dl className="grid grid-cols-2 gap-3 sm:grid-cols-4 text-callout">
          <div className="rounded-md border border-border bg-bg p-3">
            <dt className="text-caption text-text-muted">Active roster</dt>
            <dd className="mt-0.5 font-mono tabular-nums font-medium text-text">
              {playersData.counts.activeRoster}
            </dd>
          </div>
          <div className="rounded-md border border-border bg-bg p-3">
            <dt className="text-caption text-text-muted">Active Sub List</dt>
            <dd className="mt-0.5 font-mono tabular-nums font-medium text-text">
              {playersData.counts.activeSubList}
            </dd>
          </div>
          <div className="rounded-md border border-border bg-bg p-3">
            <dt className="text-caption text-text-muted">Inactive roster</dt>
            <dd className="mt-0.5 font-mono tabular-nums font-medium text-text-muted">
              {playersData.counts.inactiveRoster}
            </dd>
          </div>
          <div className="rounded-md border border-border bg-bg p-3">
            <dt className="text-caption text-text-muted">Inactive Sub List</dt>
            <dd className="mt-0.5 font-mono tabular-nums font-medium text-text-muted">
              {playersData.counts.inactiveSubList}
            </dd>
          </div>
        </dl>
      </Card>

      <Card className="flex flex-col gap-4 md:col-span-2">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-2">
            <UsersIcon className="h-4 w-4 text-text-muted" aria-hidden="true" />
            <h2 className="text-title3 text-text">
              Organizers (<span className="font-mono tabular-nums">{league.organizers.length}</span>
              )
            </h2>
          </div>

          <Button
            render={<Link to="/leagues/$leagueId/settings" params={{ leagueId: league.id }} />}
            variant="secondary"
            size="sm"
          >
            <SettingsIcon className="h-4 w-4" aria-hidden="true" />
            Edit settings &amp; co-organizers
          </Button>
        </div>

        <div className="grid gap-2 sm:grid-cols-2 lg:grid-cols-3">
          {league.organizers.map((org) => (
            <div
              key={org.userId}
              className="flex flex-col gap-0.5 rounded-md border border-border bg-bg px-3 py-2.5"
            >
              <span className="truncate text-callout font-medium text-text">{org.name}</span>
              <span className="truncate text-caption text-text-muted">{org.email}</span>
            </div>
          ))}
        </div>
      </Card>
    </div>
  );
}
