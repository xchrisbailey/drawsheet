import { createFileRoute } from "@tanstack/react-router";
import {
  BellIcon,
  CalendarIcon,
  ClockIcon,
  MapPinIcon,
  ShieldAlertIcon,
  UsersIcon,
} from "lucide-react";
import { BrandMark } from "#/components/brand-mark.tsx";
import { Card } from "#/components/ui/card.tsx";
import { ThemeSwitcher } from "#/components/ui/theme-switcher.tsx";
import { getPlayerPortalFn } from "#/features/players/players.functions.ts";
import type { PublicRosterPlayer } from "#/features/players/players.server.ts";
import type { PlayerNotificationChannel } from "#/server/schema.ts";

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
  const portal = Route.useLoaderData();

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

  const { league, player, rosterPlayers, subListPlayers, seasons } = portal;

  return (
    <div className="min-h-dvh bg-bg flex flex-col">
      <PlayerHeader leagueName={league.name} />

      <main className="mx-auto w-full max-w-4xl flex-1 px-4 py-6 sm:px-6 sm:py-8">
        <div className="flex flex-col gap-6">
          <Card className="flex flex-col gap-4">
            <div className="flex flex-wrap items-start justify-between gap-3">
              <div className="flex flex-col gap-1">
                <span className="text-caption font-medium text-text-muted">
                  Personal League Home
                </span>
                <h1 className="text-title1 text-text">Hi, {player.name}</h1>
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

          <div className="grid gap-4 md:grid-cols-2">
            <Card className="flex flex-col gap-3">
              <div className="flex items-center gap-2">
                <MapPinIcon className="h-4 w-4 text-text-muted" aria-hidden="true" />
                <h2 className="text-title3 text-text">League &amp; Courts</h2>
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
                                  {day.status !== "scheduled" ? (
                                    <span className="rounded-full bg-warning-subtle px-2 py-0.5 text-caption font-medium text-warning-text capitalize">
                                      {day.status}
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

          <Card className="flex flex-col gap-4">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex items-center gap-2">
                <UsersIcon className="h-4 w-4 text-text-muted" aria-hidden="true" />
                <h2 className="text-title3 text-text">League Players</h2>
              </div>
              <span className="text-caption text-text-muted">
                Names and skill labels only — personal contact details stay private.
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
    </div>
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
    <div className="flex flex-col gap-2">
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
              className="flex items-center justify-between gap-2 px-3 py-2 text-callout"
            >
              <span className="truncate font-medium text-text">{p.name}</span>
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
