import type { SetPlayerAvailabilityInput } from "./availability.server.ts";
import { MySubLists } from "./volunteer.tsx";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { Link } from "@tanstack/react-router";
import { Button } from "#/components/ui/button.tsx";
import { Card } from "#/components/ui/card.tsx";
import { toAppError } from "#/server/errors.ts";
import { getDashboardFn, setAvailabilityFn } from "./dashboard.functions.ts";
import { inboxQueryOptions } from "./inbox.queries.ts";
import { RecentResults } from "./stats.tsx";

const choices = [
  ["yes", "Available"],
  ["maybe", "Maybe"],
  ["no", "Unavailable"],
] as const;

export function Dashboard() {
  const client = useQueryClient();
  const dashboard = useQuery({
    queryKey: ["community", "dashboard"],
    queryFn: () => getDashboardFn(),
  });
  const inbox = useQuery(inboxQueryOptions());
  const update = useMutation({
    mutationFn: (data: SetPlayerAvailabilityInput) => setAvailabilityFn({ data }),
    onSuccess: async () => {
      await client.invalidateQueries({ queryKey: ["community"] });
    },
  });
  if (dashboard.isError) {
    return <p role="alert">{toAppError(dashboard.error).message}</p>;
  }
  if (!dashboard.data) {
    return <p role="status">Loading your schedule…</p>;
  }
  const { days, matches, memberships } = dashboard.data;
  const invitations = inbox.data?.invitations.filter((i) => i.status === "pending") ?? [];
  const entries =
    inbox.data?.applications.filter((a) => a.status === "pending" || a.status === "waitlisted") ??
    [];
  return (
    <>
      {matches.length > 0 ? (
        <Card className="grid min-w-0 gap-3">
          <h2 className="text-title2">Upcoming matches</h2>
          {matches.map((m) => (
            <div key={m.matchId} className="grid min-w-0 gap-1 border-t border-border pt-3">
              <h3 className="text-title3">
                {m.date} · {m.leagueName}
              </h3>
              <p>
                {m.seasonName}
                {m.isSub ? " · Substitute" : ""}
              </p>
              <p>{m.details}</p>
              <p className="text-callout text-text-muted">{m.venue}</p>
            </div>
          ))}
        </Card>
      ) : null}
      {days.length > 0 ? (
        <Card className="grid min-w-0 gap-4">
          <h2 className="text-title2">Availability</h2>
          {days.map((d) => (
            <fieldset
              key={d.leagueDayId}
              disabled={update.isPending}
              className="min-w-0 disabled:cursor-wait"
            >
              <legend className="mb-2">
                {d.date} · {d.leagueName}
              </legend>
              <div className="flex flex-wrap gap-2">
                {choices.map(([response, label]) => (
                  <Button
                    key={response}
                    aria-pressed={d.response === response}
                    variant={d.response === response ? "primary" : "secondary"}
                    disabled={update.isPending}
                    onClick={() =>
                      update.mutate({ playerId: d.playerId, leagueDayId: d.leagueDayId, response })
                    }
                  >
                    {label}
                  </Button>
                ))}
              </div>
            </fieldset>
          ))}
          {update.isError ? <p role="alert">{toAppError(update.error).message}</p> : null}
        </Card>
      ) : null}
      {entries.length > 0 || invitations.length > 0 ? (
        <Card className="grid gap-2">
          <h2 className="text-title2">Recruitment</h2>
          {invitations.map((i) => (
            <p key={i.id}>
              {i.leagueName} · {i.seasonName}:{" "}
              {i.kind === "sub" ? "Sub List invitation" : "Regular spot invitation"}
            </p>
          ))}
          {entries.map((a) => (
            <p key={a.seasonId}>
              {a.leagueName} · {a.seasonName}: {a.status}
            </p>
          ))}
          <Button variant="secondary" render={<Link to="/play" search={{ view: "inbox" }} />}>
            Review in Inbox
          </Button>
        </Card>
      ) : null}
      {memberships.length > 0 ? (
        <Card className="grid min-w-0 gap-2">
          <h2 className="text-title2">My leagues</h2>
          {memberships.map((m) => (
            <p key={m.seasonId}>
              {m.leagueName} · {m.seasonName}
            </p>
          ))}
        </Card>
      ) : (
        <Card className="grid gap-3">
          <h2 className="text-title2">Where do you want to play?</h2>
          <p>
            Find a regular spot or volunteer as a substitute. If you already play, ask your
            organizer for a private claim link.
          </p>
          <Button render={<Link to="/play" search={{ view: "discover" }} />}>Browse leagues</Button>
        </Card>
      )}
      {inbox.data?.subEnrollments.some((s) => s.status === "pending" || s.status === "approved") ? (
        <MySubLists />
      ) : null}
      <RecentResults />
    </>
  );
}
