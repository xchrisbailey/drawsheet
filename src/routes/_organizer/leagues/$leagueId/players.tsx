import { ClaimPanel } from "#/features/community/claims.tsx";
import { useSuspenseQuery } from "@tanstack/react-query";
import { createFileRoute } from "@tanstack/react-router";
import { leagueDetailQueryOptions } from "#/features/leagues/leagues.queries.ts";
import { PlayersPanel } from "#/features/players/components/players-panel.tsx";
import { leaguePlayersQueryOptions } from "#/features/players/players.queries.ts";

export const Route = createFileRoute("/_organizer/leagues/$leagueId/players")({
  loader: ({ context, params }) =>
    Promise.all([
      context.queryClient.ensureQueryData(leagueDetailQueryOptions(params.leagueId)),
      context.queryClient.ensureQueryData(leaguePlayersQueryOptions(params.leagueId)),
    ]),
  component: LeaguePlayersPage,
});

function LeaguePlayersPage() {
  const { leagueId } = Route.useParams();
  const { data: league } = useSuspenseQuery(leagueDetailQueryOptions(leagueId));
  const { data: playersData } = useSuspenseQuery(leaguePlayersQueryOptions(leagueId));

  return (
    <div className="grid min-w-0 grid-cols-1 gap-6">
      <PlayersPanel
        leagueId={league.id}
        leagueName={league.name}
        genderCategory={league.genderCategory}
        playersData={playersData}
      />
      <ClaimPanel leagueId={league.id} />
    </div>
  );
}
