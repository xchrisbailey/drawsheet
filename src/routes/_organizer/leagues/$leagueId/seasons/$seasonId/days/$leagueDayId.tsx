import { useSuspenseQuery } from "@tanstack/react-query";
import { createFileRoute, Link } from "@tanstack/react-router";
import { Button } from "#/components/ui/button.tsx";
import { Card } from "#/components/ui/card.tsx";
import { leagueDayAvailabilityQueryOptions } from "#/features/availability/availability.queries.ts";
import { LeagueDayAvailabilityView } from "#/features/availability/components/league-day-availability-view.tsx";
import { toAppError } from "#/server/errors.ts";

export const Route = createFileRoute(
  "/_organizer/leagues/$leagueId/seasons/$seasonId/days/$leagueDayId",
)({
  loader: ({ context, params }) =>
    context.queryClient.ensureQueryData(
      leagueDayAvailabilityQueryOptions(params.leagueId, params.seasonId, params.leagueDayId),
    ),
  errorComponent: LeagueDayRouteError,
  component: LeagueDayAvailabilityPage,
});

function LeagueDayAvailabilityPage() {
  const { leagueId, seasonId, leagueDayId } = Route.useParams();
  const { data: detail } = useSuspenseQuery(
    leagueDayAvailabilityQueryOptions(leagueId, seasonId, leagueDayId),
  );

  return <LeagueDayAvailabilityView detail={detail} />;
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
