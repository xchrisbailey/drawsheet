import { useSuspenseQuery } from "@tanstack/react-query";
import { createFileRoute, Link } from "@tanstack/react-router";
import { Button } from "#/components/ui/button.tsx";
import { Card } from "#/components/ui/card.tsx";
import { SeasonDetailView } from "#/features/seasons/components/season-detail-view.tsx";
import { seasonDetailQueryOptions } from "#/features/seasons/seasons.queries.ts";
import { toAppError } from "#/server/errors.ts";

export const Route = createFileRoute("/_organizer/leagues/$leagueId/seasons/$seasonId/")({
  loader: ({ context, params }) =>
    context.queryClient.ensureQueryData(seasonDetailQueryOptions(params.leagueId, params.seasonId)),
  errorComponent: SeasonRouteError,
  component: SeasonDetailPage,
});

function SeasonDetailPage() {
  const { leagueId, seasonId } = Route.useParams();
  const { data: detail } = useSuspenseQuery(seasonDetailQueryOptions(leagueId, seasonId));

  return <SeasonDetailView detail={detail} />;
}

function SeasonRouteError({ error }: { error: unknown }) {
  const { leagueId } = Route.useParams();
  const appError = toAppError(error);

  return (
    <Card className="mx-auto max-w-lg flex flex-col items-start gap-3">
      <h2 className="text-title2 text-text">Season unavailable</h2>
      <p className="text-body text-text-muted">{appError.message}</p>
      <Button
        render={<Link to="/leagues/$leagueId/seasons" params={{ leagueId }} />}
        variant="secondary"
      >
        Back to Seasons
      </Button>
    </Card>
  );
}
