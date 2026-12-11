import { useQueryClient, useSuspenseQuery } from "@tanstack/react-query";
import { createFileRoute, Link, useNavigate, useRouter } from "@tanstack/react-router";
import {
  ArrowRightIcon,
  CalendarDaysIcon,
  CheckIcon,
  CopyIcon,
  ExternalLinkIcon,
  PlusIcon,
} from "lucide-react";
import { useState } from "react";
import { Button } from "#/components/ui/button.tsx";
import { Card } from "#/components/ui/card.tsx";
import { leagueDetailQueryOptions } from "#/features/leagues/leagues.queries.ts";
import { SeasonCreateDialog } from "#/features/seasons/components/season-create-dialog.tsx";
import { leagueSeasonsQueryOptions, seasonsKeys } from "#/features/seasons/seasons.queries.ts";
import type { SeasonDetail, SeasonSummary } from "#/features/seasons/seasons.server.ts";

export const Route = createFileRoute("/_organizer/leagues/$leagueId/seasons/")({
  loader: ({ context, params }) =>
    Promise.all([
      context.queryClient.ensureQueryData(leagueDetailQueryOptions(params.leagueId)),
      context.queryClient.ensureQueryData(leagueSeasonsQueryOptions(params.leagueId)),
    ]),
  component: LeagueSeasonsPage,
});

function LeagueSeasonsPage() {
  const { leagueId } = Route.useParams();
  const { data: league } = useSuspenseQuery(leagueDetailQueryOptions(leagueId));
  const { data: seasons } = useSuspenseQuery(leagueSeasonsQueryOptions(leagueId));

  const queryClient = useQueryClient();
  const router = useRouter();
  const navigate = useNavigate();

  const [createOpen, setCreateOpen] = useState(false);
  const [copiedId, setCopiedId] = useState<string | null>(null);

  async function handleCopyShareLink(item: SeasonSummary) {
    if (typeof navigator === "undefined" || !navigator.clipboard) {
      return;
    }
    const origin = typeof window !== "undefined" ? window.location.origin : "";
    const url = origin ? `${origin}${item.sharePath}` : item.shareUrl;
    await navigator.clipboard.writeText(url);
    setCopiedId(item.id);
    window.setTimeout(() => {
      setCopiedId((curr) => (curr === item.id ? null : curr));
    }, 2500);
  }

  async function handleCreated(created: SeasonDetail) {
    await queryClient.invalidateQueries({ queryKey: seasonsKeys.league(leagueId) });
    await router.invalidate();
    await navigate({
      to: "/leagues/$leagueId/seasons/$seasonId",
      params: { leagueId, seasonId: created.season.id },
    });
  }

  return (
    <div className="flex flex-col gap-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 className="text-title2 text-text">Seasons</h2>
          <p className="text-callout text-text-muted">
            Create bounded Seasons, schedule League Days, manage{" "}
            {league.format === "team" ? "Teams" : "the Player Pool"}, and share a read-only Season
            calendar.
          </p>
        </div>

        <Button variant="primary" onClick={() => setCreateOpen(true)}>
          <PlusIcon className="h-4 w-4" aria-hidden="true" />
          New Season
        </Button>
      </div>

      {seasons.length === 0 ? (
        <Card className="flex flex-col items-start gap-3">
          <div className="inline-flex h-10 w-10 items-center justify-center rounded-md bg-primary-subtle text-primary-text">
            <CalendarDaysIcon className="h-5 w-5" aria-hidden="true" />
          </div>
          <div className="flex flex-col gap-1">
            <h3 className="text-title3 text-text">No Seasons yet</h3>
            <p className="text-body text-text-muted">
              Create your first Season to generate League Days inheriting {league.defaultVenue} and
              your default court slots.
            </p>
          </div>
          <Button variant="primary" onClick={() => setCreateOpen(true)}>
            <PlusIcon className="h-4 w-4" aria-hidden="true" />
            Create first Season
          </Button>
        </Card>
      ) : (
        <div className="grid gap-4 md:grid-cols-2">
          {seasons.map((s) => (
            <Card key={s.id} className="flex flex-col justify-between gap-4">
              <div className="flex flex-col gap-2">
                <div className="flex items-start justify-between gap-2">
                  <div className="min-w-0">
                    <h3 className="truncate text-title3 text-text">{s.name}</h3>
                    <p className="font-mono tabular-nums text-callout text-text-muted">
                      {s.startDate} to {s.endDate}
                    </p>
                  </div>
                  {s.rolledOverFromSeasonId ? (
                    <span className="shrink-0 rounded-full bg-bg-subtle px-2.5 py-0.5 text-caption text-text-muted">
                      Rolled over
                    </span>
                  ) : null}
                </div>

                <dl className="grid grid-cols-3 gap-2 pt-1 text-callout">
                  <div className="rounded-md border border-border bg-bg p-2.5">
                    <dt className="text-caption text-text-muted">League Days</dt>
                    <dd className="mt-0.5 font-mono tabular-nums font-medium text-text">
                      {s.leagueDayCount}
                    </dd>
                  </div>
                  <div className="rounded-md border border-border bg-bg p-2.5">
                    <dt className="text-caption text-text-muted">
                      {league.format === "team" ? "Teams" : "Player Pool"}
                    </dt>
                    <dd className="mt-0.5 font-mono tabular-nums font-medium text-text">
                      {league.format === "team" ? s.teamCount : s.rosterCount}
                    </dd>
                  </div>
                  <div className="rounded-md border border-border bg-bg p-2.5">
                    <dt className="text-caption text-text-muted">Sub List</dt>
                    <dd className="mt-0.5 font-mono tabular-nums font-medium text-text">
                      {s.subListCount}
                    </dd>
                  </div>
                </dl>
              </div>

              <div className="flex flex-wrap items-center justify-between gap-2 border-t border-border pt-3">
                <div className="flex items-center gap-1.5">
                  <Button variant="ghost" size="sm" onClick={() => handleCopyShareLink(s)}>
                    {copiedId === s.id ? (
                      <>
                        <CheckIcon className="h-3.5 w-3.5 text-success-text" aria-hidden="true" />
                        Copied
                      </>
                    ) : (
                      <>
                        <CopyIcon className="h-3.5 w-3.5" aria-hidden="true" />
                        Share link
                      </>
                    )}
                  </Button>
                  <Button
                    render={<a href={s.sharePath} target="_blank" rel="noopener noreferrer" />}
                    variant="ghost"
                    size="icon"
                    aria-label={`Open read-only link for ${s.name}`}
                  >
                    <ExternalLinkIcon className="h-3.5 w-3.5" aria-hidden="true" />
                  </Button>
                </div>

                <Button
                  render={
                    <Link
                      to="/leagues/$leagueId/seasons/$seasonId"
                      params={{ leagueId, seasonId: s.id }}
                    />
                  }
                  variant="secondary"
                  size="sm"
                >
                  Open Season
                  <ArrowRightIcon className="h-4 w-4" aria-hidden="true" />
                </Button>
              </div>
            </Card>
          ))}
        </div>
      )}

      <SeasonCreateDialog
        open={createOpen}
        onOpenChange={setCreateOpen}
        leagueId={league.id}
        leagueFormat={league.format}
        leagueFee={league.fee}
        priorSeasons={seasons}
        onCreated={handleCreated}
      />
    </div>
  );
}
