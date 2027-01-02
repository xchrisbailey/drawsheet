import { useState } from "react";
import {
  Select,
  SelectTrigger,
  SelectContent,
  SelectValue,
  SelectItem,
} from "#/components/ui/select.tsx";
import { useQuery } from "@tanstack/react-query";
import { RefreshCwIcon, TrophyIcon, UsersIcon } from "lucide-react";
import { Button } from "#/components/ui/button.tsx";
import { Card } from "#/components/ui/card.tsx";
import { toAppError } from "#/server/errors.ts";
import { performanceQueryOptions, recentResultsQueryOptions } from "./stats.queries.ts";
import type {
  LeaguePerformance,
  OpponentRecord,
  PartnerRecord,
  PlayerPerformance,
  RecentResult,
  Streak,
} from "./stats.server.ts";

function formatPercent(value: number, hasMatches: boolean): string {
  if (!hasMatches) {
    return "—";
  }
  return `${(value * 100).toFixed(1)}%`;
}

function formatStreak(streak: Streak | null): string {
  if (!streak) {
    return "—";
  }
  return `${streak.count} ${streak.result}${streak.count === 1 ? "" : "s"} in a row`;
}

function formatDateLabel(date: string): string {
  const parsed = new Date(`${date}T00:00:00Z`);
  if (Number.isNaN(parsed.getTime())) {
    return date;
  }
  return new Intl.DateTimeFormat(undefined, {
    dateStyle: "medium",
    timeZone: "UTC",
  }).format(parsed);
}

function formatLeagueMeta(league: LeaguePerformance): string {
  const discipline = league.discipline === "singles" ? "Singles" : "Doubles";
  const format = league.format === "team" ? "Team" : "Player Pool";
  return `${discipline} · ${format}`;
}

function PerformanceStat({
  label,
  value,
  detail,
}: {
  label: string;
  value: string;
  detail?: string;
}) {
  return (
    <Card className="flex min-w-0 flex-col gap-1">
      <p className="text-caption text-text-muted">{label}</p>
      <p className="text-title2 font-mono text-text">{value}</p>
      {detail ? <p className="text-caption text-text-muted">{detail}</p> : null}
    </Card>
  );
}

function RecordTable({
  rows,
  emptyLabel,
  firstColumnLabel,
  showRecord = true,
}: {
  rows: ReadonlyArray<PartnerRecord | OpponentRecord>;
  emptyLabel: string;
  firstColumnLabel: string;
  showRecord?: boolean;
}) {
  if (rows.length === 0) {
    return <p className="text-callout text-text-muted">{emptyLabel}</p>;
  }
  return (
    <div className="overflow-x-auto">
      <table className="w-full text-left text-callout">
        <thead className="text-caption text-text-muted">
          <tr>
            <th scope="col" className="pb-2 pr-3 font-medium">
              {firstColumnLabel}
            </th>
            <th scope="col" className="pb-2 pr-3 text-right font-medium">
              Played
            </th>
            {showRecord ? (
              <>
                <th scope="col" className="pb-2 pr-3 text-right font-medium">
                  W-L
                </th>
                <th scope="col" className="pb-2 text-right font-medium">
                  Win %
                </th>
              </>
            ) : (
              <th scope="col" className="pb-2 text-right font-medium">
                Win %
              </th>
            )}
          </tr>
        </thead>
        <tbody>
          {rows.map((row) => (
            <tr key={row.playerId} className="border-t border-border">
              <th scope="row" className="wrap-anywhere py-2 pr-3 font-medium text-text">
                {row.playerName}
              </th>
              <td className="py-2 pr-3 text-right font-mono text-text">{row.matchesPlayed}</td>
              {showRecord ? (
                <>
                  <td className="py-2 pr-3 text-right font-mono text-text">
                    {row.wins}-{row.losses}
                  </td>
                  <td className="py-2 text-right font-mono text-text">
                    {formatPercent(row.winPct, row.matchesPlayed > 0)}
                  </td>
                </>
              ) : (
                <td className="py-2 text-right font-mono text-text">
                  {formatPercent(row.winPct, row.matchesPlayed > 0)}
                </td>
              )}
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

function LeagueBreakdown({ leagues }: { leagues: ReadonlyArray<LeaguePerformance> }) {
  if (leagues.length === 0) {
    return (
      <p className="text-callout text-text-muted">No completed league or season history yet.</p>
    );
  }
  return (
    <div className="flex flex-col gap-4">
      {leagues.map((league) => (
        <div
          key={league.leagueId}
          className="flex flex-col gap-3 rounded-md border border-border bg-bg p-4"
        >
          <div className="flex flex-wrap items-baseline justify-between gap-2">
            <div className="flex min-w-0 flex-col gap-0.5">
              <h3 className="wrap-anywhere text-title3 text-text">{league.leagueName}</h3>
              <p className="text-caption text-text-muted">{formatLeagueMeta(league)}</p>
            </div>
            <p className="font-mono text-callout text-text">
              {league.wins}-{league.losses}
            </p>
          </div>
          <p className="text-caption text-text-muted">
            {league.matchesPlayed} played · {formatPercent(league.winPct, league.matchesPlayed > 0)}{" "}
            win rate
            <br />
            Current streak {formatStreak(league.currentStreak)}
            <br />
            Best win streak {league.longestWinStreak}
            {league.subAppearances > 0 ? ` · ${league.subAppearances} as sub` : ""}
          </p>
          <div className="flex flex-col gap-2">
            {league.seasons.map((season) => (
              <div
                key={season.seasonId}
                className="flex flex-col gap-1 rounded-sm border border-border bg-bg-surface px-3 py-2 sm:flex-row sm:items-center sm:justify-between"
              >
                <div className="flex min-w-0 flex-col gap-0.5">
                  <p className="wrap-anywhere text-callout font-medium text-text">
                    {season.seasonName}
                  </p>
                  <p className="text-caption text-text-muted">
                    {season.wins}-{season.losses} · {season.matchesPlayed} played
                    <br />
                    Current streak {formatStreak(season.currentStreak)}
                    {season.subAppearances > 0 ? ` · ${season.subAppearances} as sub` : ""}
                  </p>
                </div>
                <p className="font-mono text-callout text-text">
                  {formatPercent(season.winPct, season.matchesPlayed > 0)}
                </p>
              </div>
            ))}
          </div>
        </div>
      ))}
    </div>
  );
}

function PerformanceView({ performance }: { performance: PlayerPerformance }) {
  const { totals } = performance;
  if (totals.matchesPlayed === 0) {
    return (
      <div className="flex flex-col gap-6">
        <div className="flex flex-col gap-1">
          <h1 className="text-title1 text-text">Performance</h1>
          <p className="text-body text-text-muted">
            Completed matches across your linked leagues, including substitute appearances.
          </p>
        </div>
        <Card className="flex flex-col gap-2">
          <h2 className="text-title3 text-text">No completed matches yet</h2>
          <p className="text-callout text-text-muted">
            Your record, win percentage, streaks, partner records and opponent history will appear
            here once you have played a completed match.
          </p>
        </Card>
      </div>
    );
  }

  return (
    <div className="flex flex-col gap-6">
      <div className="flex flex-col gap-1">
        <h1 className="text-title1 text-text">Performance</h1>
        <p className="text-body text-text-muted">
          Completed matches across your linked leagues, including substitute appearances.
        </p>
      </div>

      <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
        <PerformanceStat
          label="Record"
          value={`${totals.wins}-${totals.losses}`}
          detail={`${totals.matchesPlayed} played · ${totals.subAppearances} as sub`}
        />
        <PerformanceStat
          label="Win percentage"
          value={formatPercent(totals.winPct, totals.matchesPlayed > 0)}
        />
        <PerformanceStat label="Current streak" value={formatStreak(totals.currentStreak)} />
        <PerformanceStat
          label="Best win streak"
          value={String(totals.longestWinStreak)}
          detail={`Longest losing streak ${totals.longestLossStreak}`}
        />
      </div>

      <Card className="flex flex-col gap-4">
        <div className="flex items-start gap-3">
          <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full bg-accent-subtle text-accent-text">
            <UsersIcon className="h-4 w-4" aria-hidden="true" />
          </div>
          <div className="flex flex-col gap-1">
            <h2 className="text-title2 text-text">Partner records</h2>
            <p className="text-callout text-text-muted">
              Your record with each doubles partner across all linked leagues.
            </p>
          </div>
        </div>
        <RecordTable
          rows={performance.partners}
          emptyLabel="No doubles partners yet."
          firstColumnLabel="Partner"
        />
      </Card>

      <Card className="flex flex-col gap-4">
        <div className="flex items-start gap-3">
          <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full bg-accent-subtle text-accent-text">
            <TrophyIcon className="h-4 w-4" aria-hidden="true" />
          </div>
          <div className="flex flex-col gap-1">
            <h2 className="text-title2 text-text">Frequent opponents</h2>
            <p className="text-callout text-text-muted">
              Opponents sorted by how often you have played them, with your record against each.
            </p>
          </div>
        </div>
        <RecordTable
          rows={performance.opponents}
          emptyLabel="No completed matches against opponents yet."
          firstColumnLabel="Opponent"
        />
      </Card>

      <Card className="flex flex-col gap-4">
        <div className="flex flex-col gap-1">
          <h2 className="text-title2 text-text">By league and season</h2>
          <p className="text-callout text-text-muted">
            Your record in each linked league and season. Historical seasons stay available after
            you leave a league.
          </p>
        </div>
        <LeagueBreakdown leagues={performance.leagues} />
      </Card>
    </div>
  );
}

export function Performance() {
  const query = useQuery(performanceQueryOptions());

  if (query.isPending) {
    return (
      <Card>
        <p role="status" className="text-body text-text-muted">
          Loading your performance…
        </p>
      </Card>
    );
  }

  if (query.isError) {
    return (
      <Card className="flex flex-col gap-3">
        <div
          role="alert"
          className="rounded-md border border-danger bg-danger-subtle px-3 py-2 text-callout text-danger-text"
        >
          {toAppError(query.error).message}
        </div>
        <div>
          <Button
            type="button"
            variant="secondary"
            onClick={() => {
              void query.refetch();
            }}
          >
            <RefreshCwIcon className="h-3.5 w-3.5" aria-hidden="true" />
            Try again
          </Button>
        </div>
      </Card>
    );
  }

  return <FilterablePerformance performance={query.data} />;
}

function resultBadgeLabel(result: RecentResult["result"]): string {
  return result === "win" ? "W" : "L";
}

function resultTone(result: RecentResult["result"]): string {
  return result === "win"
    ? "bg-success-subtle text-success-text"
    : "bg-danger-subtle text-danger-text";
}

function describeMatchup(result: RecentResult): string {
  if (result.partnerName) {
    const opponents =
      result.opponentNames.length > 0 ? ` vs ${result.opponentNames.join(" & ")}` : "";
    return `with ${result.partnerName}${opponents}`;
  }
  if (result.opponentNames.length > 0) {
    return `vs ${result.opponentNames.join(" & ")}`;
  }
  return "Opponent unavailable";
}

export function RecentResults() {
  const query = useQuery(recentResultsQueryOptions());

  if (query.isPending) {
    return (
      <Card>
        <p role="status" className="text-body text-text-muted">
          Loading recent results…
        </p>
      </Card>
    );
  }

  if (query.isError) {
    return (
      <Card className="flex flex-col gap-3">
        <div
          role="alert"
          className="rounded-md border border-danger bg-danger-subtle px-3 py-2 text-callout text-danger-text"
        >
          {toAppError(query.error).message}
        </div>
        <div>
          <Button
            type="button"
            variant="secondary"
            size="sm"
            onClick={() => {
              void query.refetch();
            }}
          >
            <RefreshCwIcon className="h-3.5 w-3.5" aria-hidden="true" />
            Try again
          </Button>
        </div>
      </Card>
    );
  }

  const results = query.data;

  return (
    <Card className="flex flex-col gap-4">
      <div className="flex flex-col gap-1">
        <h2 className="text-title2 text-text">Recent results</h2>
        <p className="text-callout text-text-muted">Your five latest completed matches.</p>
      </div>
      {results.length === 0 ? (
        <p className="text-callout text-text-muted">
          No completed match results yet. Your latest five appear here after you play.
        </p>
      ) : (
        <ul className="flex flex-col">
          {results.map((result) => (
            <li
              key={result.matchId}
              className="flex flex-col gap-1 border-t border-border py-3 first:border-t-0 first:pt-0 last:pb-0"
            >
              <div className="flex items-start gap-3">
                <span
                  className={`mt-0.5 inline-flex h-6 w-6 shrink-0 items-center justify-center rounded-full text-caption font-medium ${resultTone(result.result)}`}
                >
                  <span className="sr-only">{result.result === "win" ? "Win" : "Loss"}</span>
                  <span aria-hidden="true">{resultBadgeLabel(result.result)}</span>
                </span>
                <div className="flex min-w-0 flex-1 flex-col gap-0.5">
                  <div className="flex flex-wrap items-baseline justify-between gap-x-3 gap-y-1">
                    <p className="wrap-anywhere text-callout font-medium text-text">
                      {describeMatchup(result)}
                    </p>
                    <p className="whitespace-nowrap font-mono text-callout text-text">
                      {result.formattedScore}
                    </p>
                  </div>
                  <p className="wrap-anywhere text-caption text-text-muted">
                    {result.leagueName} · {result.seasonName} · {formatDateLabel(result.date)}
                    {result.isSub ? " · Sub" : ""}
                  </p>
                </div>
              </div>
            </li>
          ))}
        </ul>
      )}
    </Card>
  );
}

function FilterablePerformance({ performance }: { performance: PlayerPerformance }) {
  const [scope, setScope] = useState("all");
  const items = [
    { label: "All leagues", value: "all" },
    ...performance.leagues.flatMap((l) => [
      { label: l.leagueName, value: `league:${l.leagueId}` },
      ...l.seasons.map((s) => ({
        label: `${l.leagueName}: ${s.seasonName}`,
        value: `season:${s.seasonId}`,
      })),
    ]),
  ];
  const selected = items.some((i) => i.value === scope) ? scope : "all";
  const filtered = useQuery({ ...performanceQueryOptions(selected), enabled: selected !== "all" });
  return (
    <div className="grid min-w-0 gap-4">
      {items.length > 1 ? (
        <Select
          items={items}
          value={selected}
          onValueChange={(v) => {
            if (typeof v === "string") {
              setScope(v);
            }
          }}
        >
          <SelectTrigger className="w-full min-w-0" aria-label="Performance by league or season">
            <SelectValue />
          </SelectTrigger>
          <SelectContent>
            {items.map((item) => (
              <SelectItem key={item.value} value={item.value}>
                {item.label}
              </SelectItem>
            ))}
          </SelectContent>
        </Select>
      ) : null}
      {selected === "all" ? (
        <PerformanceView performance={performance} />
      ) : filtered.isError ? (
        <p role="alert">{toAppError(filtered.error).message}</p>
      ) : filtered.data ? (
        <PerformanceView performance={filtered.data} />
      ) : (
        <p role="status">Loading results…</p>
      )}
    </div>
  );
}
