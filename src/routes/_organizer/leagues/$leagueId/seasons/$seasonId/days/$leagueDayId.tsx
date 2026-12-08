import { useQueryClient, useSuspenseQuery } from "@tanstack/react-query";
import { createFileRoute, Link, useRouter } from "@tanstack/react-router";
import { ArrowLeftIcon } from "lucide-react";
import { Button } from "#/components/ui/button.tsx";
import { Card } from "#/components/ui/card.tsx";
import { availabilityKeys } from "#/features/availability/availability.queries.ts";
import { LeagueDayLineupWorkspace } from "#/features/lineups/components/league-day-lineup-workspace.tsx";
import { leagueDayLineupQueryOptions, lineupsKeys } from "#/features/lineups/lineups.queries.ts";
import { resultsKeys } from "#/features/results/results.queries.ts";
import { seasonsKeys } from "#/features/seasons/seasons.queries.ts";
import { toAppError } from "#/server/errors.ts";

export const Route = createFileRoute(
  "/_organizer/leagues/$leagueId/seasons/$seasonId/days/$leagueDayId",
)({
  loader: ({ context, params }) =>
    context.queryClient.ensureQueryData(
      leagueDayLineupQueryOptions(params.leagueId, params.seasonId, params.leagueDayId),
    ),
  errorComponent: LeagueDayRouteError,
  component: LeagueDayLineupPage,
});

function LeagueDayLineupPage() {
  const { leagueId, seasonId, leagueDayId } = Route.useParams();
  const queryClient = useQueryClient();
  const router = useRouter();
  const { data: detail } = useSuspenseQuery(
    leagueDayLineupQueryOptions(leagueId, seasonId, leagueDayId),
  );

  async function handleRefresh() {
    await queryClient.invalidateQueries({
      queryKey: lineupsKeys.leagueDay(leagueId, seasonId, leagueDayId),
    });
    await queryClient.invalidateQueries({
      queryKey: availabilityKeys.leagueDay(leagueId, seasonId, leagueDayId),
    });
    await queryClient.invalidateQueries({
      queryKey: seasonsKeys.detail(leagueId, seasonId),
    });
    await queryClient.invalidateQueries({
      queryKey: resultsKeys.standings(leagueId, seasonId),
    });
    await router.invalidate();
  }

  return (
    <LeagueDayLineupWorkspace
      detail={detail}
      onRefresh={handleRefresh}
      backLink={
        <Link
          to="/leagues/$leagueId/seasons/$seasonId"
          params={{ leagueId, seasonId }}
          className="inline-flex w-fit items-center gap-1.5 text-callout text-text-muted hover:text-text no-underline outline-none focus-visible:outline-solid focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary rounded-xs"
        >
          <ArrowLeftIcon className="h-4 w-4" aria-hidden="true" />
          Back to {detail.season.name}
        </Link>
      }
      scheduleEmptyLink={
        <Button
          render={
            <Link to="/leagues/$leagueId/seasons/$seasonId" params={{ leagueId, seasonId }} />
          }
          variant="secondary"
          size="sm"
        >
          Go to Season schedule
        </Button>
      }
    />
  );
}

function LeagueDayRouteError({ error }: { error: unknown }) {
  const { leagueId, seasonId } = Route.useParams();
  const appError = toAppError(error);

  return (
    <Card className="mx-auto max-w-lg flex flex-col items-start gap-3">
      <h2 className="text-title2 text-text">League Day unavailable</h2>
      <p className="text-body text-text-muted">{appError.message}</p>
      <Button
        render={<Link to="/leagues/$leagueId/seasons/$seasonId" params={{ leagueId, seasonId }} />}
        variant="secondary"
      >
        Back to Season
      </Button>
    </Card>
  );
}
