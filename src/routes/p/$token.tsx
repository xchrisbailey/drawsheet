import { createFileRoute, useRouter } from "@tanstack/react-router";
import {
  BellIcon,
  CalendarDaysIcon,
  CalendarIcon,
  CheckIcon,
  ClockIcon,
  HelpCircleIcon,
  MapPinIcon,
  ShieldAlertIcon,
  UsersIcon,
  XIcon,
} from "lucide-react";
import { useState } from "react";
import { BrandMark } from "#/components/brand-mark.tsx";
import { Card } from "#/components/ui/card.tsx";
import { ThemeSwitcher } from "#/components/ui/theme-switcher.tsx";
import { Toggle, ToggleGroup, ToggleIcon } from "#/components/ui/toggle.tsx";
import { submitPlayerAvailabilityFn } from "#/features/availability/availability.functions.ts";
import type { PlayerPortalLeagueDay } from "#/features/availability/availability.server.ts";
import {
  PlayerAssignmentCard,
  PublishedLineupDetails,
} from "#/features/lineups/components/published-lineup-display.tsx";
import { getPlayerPortalFn } from "#/features/players/players.functions.ts";
import type { PlayerPortalView, PublicRosterPlayer } from "#/features/players/players.server.ts";
import type { MatchScoreDialogTarget } from "#/features/results/components/match-score-dialog.tsx";
import { MatchScoreDialog } from "#/features/results/components/match-score-dialog.tsx";
import { SeasonStandingsCard } from "#/features/results/components/season-standings-card.tsx";
import { toAppError } from "#/server/errors.ts";
import type { AvailabilityResponse, PlayerNotificationChannel } from "#/server/schema.ts";

export const Route = createFileRoute("/p/$token")({
  loader: ({ params }) => getPlayerPortalFn({ data: { token: params.token } }),
  component: PlayerMagicLinkPage,
});

const CHANNEL_LABELS: Record<PlayerNotificationChannel, string> = {
  email: "Email",
  sms: "SMS",
  both: "SMS & Email",
};

function PlayerMagicLinkPage() {
  const { token } = Route.useParams();
  const portal = Route.useLoaderData();

  return <PlayerMagicLinkView key={token} token={token} portal={portal} />;
}

function PlayerMagicLinkView({ token, portal }: { token: string; portal: PlayerPortalView }) {
  const router = useRouter();

  const [localResponses, setLocalResponses] = useState<Record<string, AvailabilityResponse>>({});
  const [savingDayId, setSavingDayId] = useState<string | null>(null);
  const [scoreTarget, setScoreTarget] = useState<MatchScoreDialogTarget | null>(null);
  const [feedback, setFeedback] = useState<{
    kind: "error" | "success";
    message: string;
  } | null>(null);

  if (portal.status !== "valid") {
    const title =
      portal.status === "inactive" ? "Player profile inactive" : "Magic link unavailable";
    const description =
      portal.status === "inactive"
        ? "Your Player profile in this League is currently deactivated. Contact your League Organizer if you expect to be active."
        : "This personal magic link is invalid or has been revoked. Ask your League Organizer to send you your current personal link.";

    return (
      <div className="min-h-dvh bg-bg flex flex-col">
        <PlayerHeader />
        <main className="mx-auto flex w-full max-w-lg flex-1 items-center px-4 py-10">
          <Card className="w-full flex flex-col items-start gap-4">
            <div className="inline-flex h-10 w-10 items-center justify-center rounded-md bg-warning-subtle text-warning-text">
              <ShieldAlertIcon className="h-5 w-5" aria-hidden="true" />
            </div>
            <div className="flex flex-col gap-1">
              <h1 className="text-title1 text-text">{title}</h1>
              <p className="text-body text-text-muted">{description}</p>
            </div>
          </Card>
        </main>
      </div>
    );
  }

  const {
    league,
    player,
    rosterPlayers,
    subListPlayers,
    seasons,
    nextLeagueDay,
    futureLeagueDays,
  } = portal;

  function resolveResponse(day: PlayerPortalLeagueDay): AvailabilityResponse | null {
    return localResponses[day.id] ?? day.availability;
  }

  async function handleRespond(day: PlayerPortalLeagueDay, nextValue: Array<string>) {
    const chosen = nextValue[0];
    if (chosen !== "yes" && chosen !== "no" && chosen !== "maybe") {
      return;
    }
    const previous = resolveResponse(day);
    if (previous === chosen) {
      return;
    }

    setFeedback(null);
    setLocalResponses((curr) => ({ ...curr, [day.id]: chosen }));
    setSavingDayId(day.id);

    try {
      const result = await submitPlayerAvailabilityFn({
        data: {
          token,
          leagueDayId: day.id,
          response: chosen,
        },
      });
      const label = chosen === "yes" ? "Yes" : chosen === "maybe" ? "Maybe (Unconfirmed)" : "No";
      setFeedback({
        kind: "success",
        message: result.needsSubTriggered
          ? `Saved No for ${day.formattedDate}. Your published Lineup slot has been marked Needs Sub and the League Organizers have been alerted.`
          : `Saved ${label} for ${day.formattedDate}.`,
      });
      await router.invalidate();
    } catch (error) {
      setLocalResponses((curr) => {
        const next = { ...curr };
        if (previous) {
          next[day.id] = previous;
        } else {
          delete next[day.id];
        }
        return next;
      });
      setFeedback({
        kind: "error",
        message: toAppError(error).message,
      });
    } finally {
      setSavingDayId((curr) => (curr === day.id ? null : curr));
    }
  }

  return (
    <div className="min-h-dvh bg-bg flex flex-col">
      <PlayerHeader leagueName={league.name} />

      <main className="mx-auto w-full max-w-4xl flex-1 px-4 py-6 sm:px-6 sm:py-8">
        <div className="flex flex-col gap-6">
          <Card className="flex flex-col gap-4">
            <div className="flex flex-wrap items-start justify-between gap-3">
              <div className="min-w-0 flex-1 flex flex-col gap-1">
                <span className="text-caption font-medium text-text-muted">
                  Personal League Home
                </span>
                <h1 className="wrap-anywhere text-title1 text-text">Hi, {player.name}</h1>
              </div>

              <div className="flex flex-wrap items-center gap-2">
                <span className="rounded-full bg-primary-subtle px-3 py-1 text-caption font-medium text-primary-text">
                  {player.isSubList ? "Sub List" : "Regular Roster"}
                </span>
                {player.skillLabel ? (
                  <span className="rounded-full bg-bg-subtle px-3 py-1 text-caption font-medium text-text">
                    Skill: {player.skillLabel}
                  </span>
                ) : null}
              </div>
            </div>

            <div className="flex flex-wrap items-center gap-4 text-callout text-text-muted">
              <span className="inline-flex items-center gap-1.5">
                <BellIcon className="h-4 w-4" aria-hidden="true" />
                Notifications: {CHANNEL_LABELS[player.preferredChannel]}
              </span>
              <span>
                No account needed — bookmark this private link for your Availability and Lineups.
              </span>
            </div>
          </Card>

          {feedback ? (
            <div
              role={feedback.kind === "error" ? "alert" : "status"}
              className={
                feedback.kind === "error"
                  ? "rounded-md border border-danger bg-danger-subtle px-4 py-3 text-callout text-danger-text"
                  : "rounded-md border border-success bg-success-subtle px-4 py-3 text-callout text-success-text"
              }
            >
              {feedback.message}
            </div>
          ) : null}

          {player.isSubList ? (
            <Card className="flex flex-col gap-2">
              <div className="flex items-center gap-2">
                <CalendarIcon className="h-4 w-4 text-text-muted" aria-hidden="true" />
                <h2 className="text-title3 text-text">Sub List Availability</h2>
              </div>
              <p className="text-body text-text-muted">
                You are on the League&apos;s Sub List, so you won&apos;t receive routine weekly
                Availability asks. Your Organizer will send you a direct invite whenever an open
                spot needs a Sub.
              </p>
            </Card>
          ) : (
            <>
              <Card className="flex flex-col gap-4">
                <div className="flex flex-wrap items-start justify-between gap-3">
                  <div className="flex items-center gap-2">
                    <CalendarIcon className="h-4 w-4 text-text-muted" aria-hidden="true" />
                    <h2 className="text-title3 text-text">Next Upcoming League Day</h2>
                  </div>
                  {nextLeagueDay ? (
                    <div className="flex flex-wrap items-center gap-2">
                      {nextLeagueDay.status === "rescheduled" ? (
                        <span className="rounded-full bg-warning-subtle px-2.5 py-0.5 text-caption font-medium text-warning-text">
                          Rescheduled
                          {nextLeagueDay.formattedRescheduledFromDate
                            ? ` (from ${nextLeagueDay.formattedRescheduledFromDate})`
                            : ""}
                        </span>
                      ) : null}
                      <AvailabilityStatusBadge response={resolveResponse(nextLeagueDay)} />
                    </div>
                  ) : null}
                </div>

                {!nextLeagueDay ? (
                  <p className="text-callout text-text-muted">
                    No upcoming League Days are scheduled for your Season yet. Once your Organizer
                    publishes League Days and enrolls your roster, you can respond with one tap
                    right here.
                  </p>
                ) : (
                  <div className="flex flex-col gap-4">
                    <div className="flex flex-col gap-1.5 rounded-md border border-border bg-bg p-4">
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <span className="text-title2 text-text">{nextLeagueDay.formattedDate}</span>
                        <span className="font-mono tabular-nums text-caption text-text-muted">
                          {nextLeagueDay.date} · {nextLeagueDay.timezoneAbbr}
                        </span>
                      </div>

                      <div className="flex flex-wrap items-center gap-2 text-callout text-text-muted">
                        <span>{nextLeagueDay.seasonName}</span>
                        {nextLeagueDay.teamName ? (
                          <>
                            <span aria-hidden="true">·</span>
                            <span className="font-medium text-text">
                              Team: {nextLeagueDay.teamName}
                            </span>
                          </>
                        ) : null}
                      </div>

                      <div className="flex flex-wrap items-center gap-2 text-callout text-text-muted">
                        <MapPinIcon className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                        <span className="wrap-anywhere">{nextLeagueDay.venue}</span>
                        {nextLeagueDay.notes ? (
                          <span className="wrap-anywhere">· {nextLeagueDay.notes}</span>
                        ) : null}
                      </div>

                      <div className="mt-2 flex flex-wrap gap-2">
                        {nextLeagueDay.courtSlots.map((slot, index) => (
                          <span
                            key={`${slot.court}-${slot.startTime}-${index}`}
                            className="inline-flex items-center gap-1.5 rounded-md border border-border bg-bg-surface px-2.5 py-1 text-caption"
                          >
                            <span className="font-medium text-text">{slot.court}</span>
                            <span className="font-mono tabular-nums text-text-muted">
                              {slot.formattedTime}
                            </span>
                          </span>
                        ))}
                      </div>
                    </div>

                    {nextLeagueDay.lineupStatus === "published" &&
                    nextLeagueDay.playerAssignment ? (
                      <PlayerAssignmentCard
                        assignment={nextLeagueDay.playerAssignment}
                        venue={nextLeagueDay.venue}
                        canEditScore={nextLeagueDay.status !== "cancelled"}
                        onEnterScore={
                          nextLeagueDay.playerAssignment.kind === "match"
                            ? () => {
                                const a = nextLeagueDay.playerAssignment;
                                if (!a || a.kind !== "match") {
                                  return;
                                }
                                const mySide = [
                                  player.name,
                                  ...a.partners
                                    .map((p) => p.name)
                                    .filter((n): n is string => Boolean(n)),
                                ].join(" & ");
                                const oppSide =
                                  a.opponents
                                    .map((o) => o.name)
                                    .filter((n): n is string => Boolean(n))
                                    .join(" & ") || "Opponent";
                                setScoreTarget({
                                  matchId: a.matchId,
                                  title: [a.teamMatchLabel, a.lineLabel, a.court]
                                    .filter(Boolean)
                                    .join(" · "),
                                  subtitle: nextLeagueDay.formattedDate,
                                  sideALabel: (a.playerSide ?? "a") === "a" ? mySide : oppSide,
                                  sideBLabel: (a.playerSide ?? "a") === "b" ? mySide : oppSide,
                                  result: a.result ?? null,
                                });
                              }
                            : undefined
                        }
                      />
                    ) : null}

                    <div className="flex flex-col gap-2">
                      <span className="text-caption font-medium text-text-muted">
                        Can you play on {nextLeagueDay.formattedDate}?
                      </span>
                      <AvailabilityControls
                        day={nextLeagueDay}
                        value={resolveResponse(nextLeagueDay)}
                        disabled={savingDayId === nextLeagueDay.id}
                        size="lg"
                        onChange={(next) => handleRespond(nextLeagueDay, next)}
                      />
                      <p className="text-caption text-text-muted">
                        <strong>Maybe</strong> stays unconfirmed and continues receiving reminders
                        until you switch to Yes or No.
                      </p>
                    </div>
                  </div>
                )}
              </Card>

              {futureLeagueDays.length > 0 ? (
                <Card className="flex flex-col gap-4">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div className="flex items-center gap-2">
                      <CalendarDaysIcon className="h-4 w-4 text-text-muted" aria-hidden="true" />
                      <h2 className="text-title3 text-text">Upcoming Season Lookahead</h2>
                    </div>
                    <span className="text-caption text-text-muted">
                      Mark vacations and future conflicts ahead of time.
                    </span>
                  </div>

                  <div className="flex flex-col divide-y divide-border rounded-md border border-border bg-bg">
                    {futureLeagueDays.map((day) => {
                      const currentResponse = resolveResponse(day);
                      const isCancelled = day.status === "cancelled";

                      return (
                        <div
                          key={day.id}
                          className="flex flex-col gap-3 p-4 sm:flex-row sm:items-center sm:justify-between"
                        >
                          <div className="flex min-w-0 flex-col gap-1">
                            <div className="flex flex-wrap items-center gap-2">
                              <span className="text-body font-medium text-text">
                                {day.formattedDate}
                              </span>
                              <span className="font-mono tabular-nums text-caption text-text-muted">
                                {day.date}
                              </span>
                              {isCancelled ? (
                                <span className="rounded-full bg-danger-subtle px-2.5 py-0.5 text-caption font-medium text-danger-text">
                                  Cancelled
                                </span>
                              ) : (
                                <>
                                  {day.status === "rescheduled" ? (
                                    <span className="rounded-full bg-warning-subtle px-2.5 py-0.5 text-caption font-medium text-warning-text">
                                      Rescheduled
                                      {day.formattedRescheduledFromDate
                                        ? ` (from ${day.formattedRescheduledFromDate})`
                                        : ""}
                                    </span>
                                  ) : null}
                                  <AvailabilityStatusBadge response={currentResponse} />
                                </>
                              )}
                            </div>

                            <div className="flex flex-wrap items-center gap-2 text-caption text-text-muted">
                              <span>{day.venue}</span>
                              {day.courtSlots[0] ? (
                                <>
                                  <span aria-hidden="true">·</span>
                                  <span className="font-mono tabular-nums">
                                    {day.courtSlots[0].formattedTime}
                                    {day.courtSlots.length > 1
                                      ? ` (+${day.courtSlots.length - 1} slots)`
                                      : ""}
                                  </span>
                                </>
                              ) : null}
                            </div>
                          </div>

                          {!isCancelled ? (
                            <AvailabilityControls
                              day={day}
                              value={currentResponse}
                              disabled={savingDayId === day.id}
                              size="sm"
                              onChange={(next) => handleRespond(day, next)}
                            />
                          ) : null}
                        </div>
                      );
                    })}
                  </div>
                </Card>
              ) : null}
            </>
          )}

          <div className="grid gap-4 md:grid-cols-2">
            <Card className="flex flex-col gap-3">
              <div className="flex items-center gap-2">
                <MapPinIcon className="h-4 w-4 text-text-muted" aria-hidden="true" />
                <h2 className="text-title3 text-text">League &amp; Default Courts</h2>
              </div>
              <div className="flex flex-col gap-1 text-callout">
                <span className="font-medium text-text">{league.name}</span>
                <span className="text-text-muted">
                  <span className="capitalize">{league.discipline}</span> ·{" "}
                  <span className="capitalize">{league.format}</span> format
                </span>
                <span className="text-text-muted">
                  {league.defaultVenue} ({league.timezone})
                </span>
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

            <Card className="flex flex-col gap-3">
              <div className="flex items-center gap-2">
                <CalendarIcon className="h-4 w-4 text-text-muted" aria-hidden="true" />
                <h2 className="text-title3 text-text">Season Schedule &amp; League Days</h2>
              </div>
              {seasons.length === 0 || seasons.every((s) => s.leagueDays.length === 0) ? (
                <p className="text-callout text-text-muted">
                  No Season schedule is published yet. Once your Organizer adds League Days, you
                  will see your schedule and upcoming Team Matches right here.
                </p>
              ) : (
                <div className="flex flex-col gap-4">
                  {seasons.map((season) => (
                    <div key={season.id} className="flex flex-col gap-2.5">
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <div className="flex flex-col">
                          <span className="text-callout font-medium text-text">{season.name}</span>
                          <span className="font-mono tabular-nums text-caption text-text-muted">
                            {season.startDate} to {season.endDate}
                          </span>
                        </div>
                        {season.playerTeam ? (
                          <span className="rounded-full bg-primary-subtle px-2.5 py-0.5 text-caption font-medium text-primary-text">
                            Team: {season.playerTeam.name}
                          </span>
                        ) : null}
                      </div>

                      {season.leagueDays.length === 0 ? (
                        <p className="text-callout text-text-muted">
                          No League Days scheduled in {season.name} yet.
                        </p>
                      ) : (
                        <ul className="flex flex-col divide-y divide-border rounded-md border border-border bg-bg">
                          {season.leagueDays.map((day) => {
                            const playerMatch = season.playerTeam
                              ? day.teamMatches.find(
                                  (m) =>
                                    m.teamA.id === season.playerTeam?.id ||
                                    m.teamB.id === season.playerTeam?.id,
                                )
                              : undefined;
                            const playerOnBye = season.playerTeam
                              ? day.teamByes.some((b) => b.teamId === season.playerTeam?.id)
                              : false;

                            return (
                              <li key={day.id} className="flex flex-col gap-2 px-3 py-2.5">
                                <div className="flex flex-wrap items-center justify-between gap-2">
                                  <div className="flex flex-wrap items-center gap-2">
                                    <span className="text-callout font-medium text-text">
                                      {day.formattedDate}
                                    </span>
                                    <span className="font-mono tabular-nums text-caption text-text-muted">
                                      {day.date}
                                    </span>
                                  </div>
                                  {day.status === "cancelled" ? (
                                    <span className="rounded-full bg-danger-subtle px-2 py-0.5 text-caption font-medium text-danger-text">
                                      Cancelled
                                    </span>
                                  ) : day.status === "rescheduled" ? (
                                    <span className="rounded-full bg-warning-subtle px-2 py-0.5 text-caption font-medium text-warning-text">
                                      Rescheduled
                                      {day.formattedRescheduledFromDate
                                        ? ` (from ${day.formattedRescheduledFromDate})`
                                        : ""}
                                    </span>
                                  ) : playerMatch && season.playerTeam ? (
                                    <span className="rounded-full bg-primary-subtle px-2.5 py-0.5 text-caption font-medium text-primary-text">
                                      vs{" "}
                                      {playerMatch.teamA.id === season.playerTeam.id
                                        ? playerMatch.teamB.name
                                        : playerMatch.teamA.name}
                                    </span>
                                  ) : playerOnBye ? (
                                    <span className="rounded-full bg-bg-subtle px-2.5 py-0.5 text-caption font-medium text-text-muted">
                                      Bye
                                    </span>
                                  ) : null}
                                </div>

                                <div className="flex flex-wrap items-center gap-2 text-caption text-text-muted">
                                  <span>{day.venue}</span>
                                  <span aria-hidden="true">·</span>
                                  <span className="font-mono tabular-nums">
                                    {day.courtSlots
                                      .map((slot) => `${slot.court} ${slot.formattedTime}`)
                                      .join(", ")}{" "}
                                    {day.timezoneAbbr}
                                  </span>
                                </div>

                                {league.format === "team" &&
                                (day.teamMatches.length > 0 || day.teamByes.length > 0) ? (
                                  <div className="flex flex-wrap items-center gap-1.5 pt-0.5">
                                    {day.teamMatches.map((m) => (
                                      <span
                                        key={m.id}
                                        className="rounded-sm bg-bg-subtle px-2 py-0.5 text-caption text-text"
                                      >
                                        {m.teamA.name} <span className="text-text-muted">vs</span>{" "}
                                        {m.teamB.name}
                                      </span>
                                    ))}
                                    {day.teamByes.map((b) => (
                                      <span
                                        key={b.id}
                                        className="rounded-full bg-bg-subtle px-2 py-0.5 text-caption text-text-muted"
                                      >
                                        Bye: {b.teamName}
                                      </span>
                                    ))}
                                  </div>
                                ) : null}

                                {day.lineupStatus === "published" && day.publishedLineup ? (
                                  <PublishedLineupDetails
                                    format={league.format}
                                    publishedLineup={day.publishedLineup}
                                    currentPlayerId={player.id}
                                    canScoreDay={day.status !== "cancelled"}
                                    dayLabel={day.formattedDate}
                                    onSelectMatchForScore={setScoreTarget}
                                  />
                                ) : null}
                              </li>
                            );
                          })}
                        </ul>
                      )}
                    </div>
                  ))}
                </div>
              )}
            </Card>
          </div>

          {seasons.map((season) =>
            season.standings ? (
              <SeasonStandingsCard
                key={`standings-${season.id}`}
                standings={season.standings}
                highlightTeamId={season.playerTeam?.id ?? null}
                highlightPlayerId={player.id}
                title={`${season.name} Standings`}
              />
            ) : null,
          )}

          <Card className="flex flex-col gap-4">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex items-center gap-2">
                <UsersIcon className="h-4 w-4 text-text-muted" aria-hidden="true" />
                <h2 className="text-title3 text-text">League Players</h2>
              </div>
              <span className="text-caption text-text-muted">
                Names and skill labels only — contact info stays private.
              </span>
            </div>

            <div className="grid gap-4 md:grid-cols-2">
              <PublicPlayerGroup
                title="Regular Roster"
                players={rosterPlayers}
                emptyText="No active regular roster Players yet."
              />
              <PublicPlayerGroup
                title="Sub List"
                players={subListPlayers}
                emptyText="No active Sub List Players yet."
              />
            </div>
          </Card>
        </div>
      </main>

      <MatchScoreDialog
        open={scoreTarget !== null}
        onOpenChange={(next) => {
          if (!next) {
            setScoreTarget(null);
          }
        }}
        target={scoreTarget}
        mode="player"
        playerToken={token}
        onSaved={async () => {
          setFeedback({
            kind: "success",
            message: "Match score saved and Season standings updated.",
          });
          await router.invalidate();
        }}
      />
    </div>
  );
}

function AvailabilityControls({
  day,
  value,
  disabled,
  size,
  onChange,
}: {
  day: PlayerPortalLeagueDay;
  value: AvailabilityResponse | null;
  disabled: boolean;
  size: "sm" | "lg";
  onChange: (next: Array<string>) => void;
}) {
  const heightClass =
    size === "lg"
      ? "h-10 px-2.5 sm:px-4 text-callout sm:text-body flex-1 sm:flex-initial"
      : "h-9 px-2.5 sm:px-3";
  return (
    <ToggleGroup
      deselectable={false}
      disabled={disabled}
      value={value ? [value] : []}
      onValueChange={onChange}
      aria-label={`Availability for ${day.formattedDate}`}
      className={size === "lg" ? "w-full sm:w-fit" : "w-fit shrink-0"}
    >
      <Toggle value="yes" tone="success" className={heightClass}>
        <ToggleIcon>
          <CheckIcon className="h-4 w-4" aria-hidden="true" />
        </ToggleIcon>
        Yes
      </Toggle>
      <Toggle value="maybe" tone="warning" className={heightClass}>
        <ToggleIcon>
          <HelpCircleIcon className="h-4 w-4" aria-hidden="true" />
        </ToggleIcon>
        Maybe
      </Toggle>
      <Toggle value="no" tone="danger" className={heightClass}>
        <ToggleIcon>
          <XIcon className="h-4 w-4" aria-hidden="true" />
        </ToggleIcon>
        No
      </Toggle>
    </ToggleGroup>
  );
}

function AvailabilityStatusBadge({ response }: { response: AvailabilityResponse | null }) {
  if (response === "yes") {
    return (
      <span className="rounded-full bg-success-subtle px-2.5 py-0.5 text-caption font-medium text-success-text">
        Yes
      </span>
    );
  }
  if (response === "maybe") {
    return (
      <span className="rounded-full bg-warning-subtle px-2.5 py-0.5 text-caption font-medium text-warning-text">
        Maybe · Unconfirmed
      </span>
    );
  }
  if (response === "no") {
    return (
      <span className="rounded-full bg-danger-subtle px-2.5 py-0.5 text-caption font-medium text-danger-text">
        No
      </span>
    );
  }
  return (
    <span className="rounded-full bg-bg-subtle px-2.5 py-0.5 text-caption font-medium text-text-muted">
      No response
    </span>
  );
}

function PlayerHeader({ leagueName }: { leagueName?: string }) {
  return (
    <header className="border-b border-border bg-bg-surface">
      <div className="mx-auto flex w-full max-w-4xl items-center justify-between gap-3 px-4 py-3 sm:px-6">
        <div className="flex min-w-0 items-center gap-2.5">
          <BrandMark />
          <span className="text-title3 text-text shrink-0">Drawsheet</span>
          {leagueName ? (
            <>
              <span className="text-border-strong select-none" aria-hidden="true">
                /
              </span>
              <span className="truncate text-callout text-text-muted">{leagueName}</span>
            </>
          ) : null}
        </div>
        <ThemeSwitcher />
      </div>
    </header>
  );
}

function PublicPlayerGroup({
  title,
  players,
  emptyText,
}: {
  title: string;
  players: Array<PublicRosterPlayer>;
  emptyText: string;
}) {
  return (
    <div className="min-w-0 flex flex-col gap-2">
      <h3 className="text-callout font-medium text-text-muted">
        {title} (<span className="font-mono tabular-nums">{players.length}</span>)
      </h3>
      {players.length === 0 ? (
        <p className="rounded-md border border-border bg-bg px-3 py-2.5 text-callout text-text-muted">
          {emptyText}
        </p>
      ) : (
        <ul className="flex flex-col divide-y divide-border rounded-md border border-border bg-bg">
          {players.map((p) => (
            <li
              key={p.id}
              className="flex min-w-0 items-center justify-between gap-2 px-3 py-2 text-callout"
            >
              <span className="min-w-0 wrap-anywhere font-medium text-text">{p.name}</span>
              {p.skillLabel ? (
                <span className="shrink-0 rounded-full bg-bg-subtle px-2 py-0.5 text-caption text-text-muted">
                  {p.skillLabel}
                </span>
              ) : null}
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
