import { TrophyIcon } from "lucide-react";
import { Card } from "#/components/ui/card.tsx";
import type { SeasonStandings } from "#/features/results/results.schema.ts";
import { formatSignedDiff, formatStandingPercentage } from "#/features/results/results.schema.ts";

export function SeasonStandingsCard({
  standings,
  highlightTeamId = null,
  highlightPlayerId = null,
  title = "Season Standings",
}: {
  standings: SeasonStandings;
  highlightTeamId?: string | null;
  highlightPlayerId?: string | null;
  title?: string;
}) {
  if (standings.format === "team") {
    const hasAnyTies = standings.rows.some((r) => r.teamMatchTies > 0);
    const modeLabel =
      standings.teamStandingsMode === "total_line_wins"
        ? "Ranked by Total Line wins"
        : "Ranked by Team Match wins";

    return (
      <Card className="flex flex-col gap-4">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            <TrophyIcon className="h-4 w-4 text-text-muted" aria-hidden="true" />
            <h2 className="text-title3 text-text">{title}</h2>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <span className="rounded-full bg-primary-subtle px-2.5 py-0.5 text-caption font-medium text-primary-text">
              {modeLabel}
            </span>
            <span className="font-mono tabular-nums text-caption text-text-muted">
              {standings.completedMatchesCount}{" "}
              {standings.completedMatchesCount === 1 ? "Line" : "Lines"} scored
            </span>
          </div>
        </div>

        {standings.rows.length === 0 ? (
          <p className="text-callout text-text-muted">
            No Teams enrolled in this Season yet. Add Teams to start tracking standings.
          </p>
        ) : (
          <div className="overflow-x-auto rounded-md border border-border bg-bg">
            <table className="w-full border-collapse text-left">
              <thead>
                <tr className="border-b border-border text-caption font-medium text-text-muted">
                  <th scope="col" className="px-3 py-2.5 w-10">
                    #
                  </th>
                  <th scope="col" className="px-3 py-2.5">
                    Team
                  </th>
                  <th scope="col" className="px-3 py-2.5 text-right">
                    {hasAnyTies ? "W–L–T" : "W–L"}
                  </th>
                  <th scope="col" className="px-3 py-2.5 text-right">
                    Win %
                  </th>
                  <th scope="col" className="px-3 py-2.5 text-right">
                    Lines
                  </th>
                  <th scope="col" className="px-3 py-2.5 text-right">
                    Set Diff
                  </th>
                  <th scope="col" className="px-3 py-2.5 text-right">
                    Game Diff
                  </th>
                </tr>
              </thead>
              <tbody className="divide-y divide-border text-callout">
                {standings.rows.map((row) => {
                  const isHighlighted = highlightTeamId !== null && row.teamId === highlightTeamId;
                  const hasPlayed =
                    standings.teamStandingsMode === "total_line_wins"
                      ? row.lineWins + row.lineLosses > 0
                      : row.teamMatchPlayed > 0;
                  const wlText = hasAnyTies
                    ? `${row.teamMatchWins}–${row.teamMatchLosses}–${row.teamMatchTies}`
                    : `${row.teamMatchWins}–${row.teamMatchLosses}`;

                  return (
                    <tr
                      key={row.teamId}
                      className={isHighlighted ? "bg-primary-subtle" : "bg-bg-surface"}
                    >
                      <td className="px-3 py-2.5 font-mono tabular-nums font-medium text-text-muted">
                        {row.rank}
                      </td>
                      <td className="px-3 py-2.5">
                        <div className="flex flex-wrap items-center gap-2">
                          <span className="wrap-anywhere font-medium text-text">
                            {row.teamName}
                          </span>
                          {isHighlighted ? (
                            <span className="rounded-full bg-bg-surface px-2 py-0.5 text-caption font-medium text-primary-text">
                              Your Team
                            </span>
                          ) : null}
                        </div>
                      </td>
                      <td className="px-3 py-2.5 text-right font-mono tabular-nums font-medium text-text">
                        {wlText}
                      </td>
                      <td className="px-3 py-2.5 text-right font-mono tabular-nums text-text">
                        {formatStandingPercentage(row.winPct, hasPlayed)}
                      </td>
                      <td className="px-3 py-2.5 text-right font-mono tabular-nums text-text">
                        {row.lineWins}–{row.lineLosses}
                      </td>
                      <td
                        className={`px-3 py-2.5 text-right font-mono tabular-nums ${
                          row.setDiff > 0
                            ? "text-success-text"
                            : row.setDiff < 0
                              ? "text-danger-text"
                              : "text-text-muted"
                        }`}
                      >
                        {formatSignedDiff(row.setDiff)}
                      </td>
                      <td
                        className={`px-3 py-2.5 text-right font-mono tabular-nums ${
                          row.gameDiff > 0
                            ? "text-success-text"
                            : row.gameDiff < 0
                              ? "text-danger-text"
                              : "text-text-muted"
                        }`}
                      >
                        {formatSignedDiff(row.gameDiff)}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}

        <p className="text-caption text-text-muted">
          {standings.teamStandingsMode === "total_line_wins"
            ? "Tiebreakers: Team Match wins → Set differential → Game differential."
            : "Tiebreakers: Line wins → Set differential → Game differential."}{" "}
          Walkovers award a win with zero set/game differential; Incomplete results do not affect
          standings.
        </p>
      </Card>
    );
  }

  return (
    <Card className="flex flex-col gap-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-2">
          <TrophyIcon className="h-4 w-4 text-text-muted" aria-hidden="true" />
          <h2 className="text-title3 text-text">{title}</h2>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <span className="rounded-full bg-primary-subtle px-2.5 py-0.5 text-caption font-medium text-primary-text">
            Ranked by Match wins
          </span>
          <span className="font-mono tabular-nums text-caption text-text-muted">
            {standings.completedMatchesCount}{" "}
            {standings.completedMatchesCount === 1 ? "Match" : "Matches"} scored
          </span>
        </div>
      </div>

      {standings.rows.length === 0 ? (
        <p className="text-callout text-text-muted">
          No regular Players enrolled in this Season&apos;s Player Pool yet.
        </p>
      ) : (
        <div className="overflow-x-auto rounded-md border border-border bg-bg">
          <table className="w-full border-collapse text-left">
            <thead>
              <tr className="border-b border-border text-caption font-medium text-text-muted">
                <th scope="col" className="px-3 py-2.5 w-10">
                  #
                </th>
                <th scope="col" className="px-3 py-2.5">
                  Player
                </th>
                <th scope="col" className="px-3 py-2.5 text-right">
                  W–L
                </th>
                <th scope="col" className="px-3 py-2.5 text-right">
                  Win %
                </th>
                <th scope="col" className="px-3 py-2.5 text-right">
                  Games
                </th>
                <th scope="col" className="px-3 py-2.5 text-right">
                  Games Won %
                </th>
              </tr>
            </thead>
            <tbody className="divide-y divide-border text-callout">
              {standings.rows.map((row) => {
                const isHighlighted =
                  highlightPlayerId !== null && row.playerId === highlightPlayerId;
                const hasPlayed = row.matchesPlayed > 0;
                const hasGames = row.gamesWon + row.gamesLost > 0;

                return (
                  <tr
                    key={row.playerId}
                    className={isHighlighted ? "bg-primary-subtle" : "bg-bg-surface"}
                  >
                    <td className="px-3 py-2.5 font-mono tabular-nums font-medium text-text-muted">
                      {row.rank}
                    </td>
                    <td className="px-3 py-2.5">
                      <div className="flex flex-wrap items-center gap-2">
                        <span className="wrap-anywhere font-medium text-text">
                          {row.playerName}
                        </span>
                        {row.skillLabel ? (
                          <span className="rounded-full bg-bg-subtle px-2 py-0.5 text-caption text-text-muted">
                            {row.skillLabel}
                          </span>
                        ) : null}
                        {isHighlighted ? (
                          <span className="rounded-full bg-bg-surface px-2 py-0.5 text-caption font-medium text-primary-text">
                            You
                          </span>
                        ) : null}
                      </div>
                    </td>
                    <td className="px-3 py-2.5 text-right font-mono tabular-nums font-medium text-text">
                      {row.wins}–{row.losses}
                    </td>
                    <td className="px-3 py-2.5 text-right font-mono tabular-nums text-text">
                      {formatStandingPercentage(row.winPct, hasPlayed)}
                    </td>
                    <td className="px-3 py-2.5 text-right font-mono tabular-nums text-text-muted">
                      {row.gamesWon}–{row.gamesLost}
                    </td>
                    <td className="px-3 py-2.5 text-right font-mono tabular-nums font-medium text-text">
                      {formatStandingPercentage(row.gamesWonPct, hasGames)}
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      )}

      <p className="text-caption text-text-muted">
        Tiebreaker: Games Won %. Matches involving a Sub count for regular Players in that Match;
        Subs are excluded from this individual leaderboard.
      </p>
    </Card>
  );
}
