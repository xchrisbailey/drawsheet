import { createFileRoute } from "@tanstack/react-router";
import { CalendarDaysIcon, TrophyIcon, UsersIcon } from "lucide-react";
import { Card } from "#/components/ui/card.tsx";

export const Route = createFileRoute("/_organizer/")({
  component: OrganizerHomePage,
});

function OrganizerHomePage() {
  const { organizer } = Route.useRouteContext();

  return (
    <div className="flex flex-col gap-6">
      <div className="flex flex-col gap-1">
        <h1 className="text-title1 text-text">Leagues</h1>
        <p className="text-body text-text-muted">
          Signed in as <span className="font-medium text-text">{organizer.name}</span>. Your
          organizer workspace is ready.
        </p>
      </div>

      <Card className="flex flex-col gap-4">
        <div className="flex flex-col gap-1">
          <div className="inline-flex w-fit items-center gap-2 rounded-full bg-accent-subtle px-3 py-1 text-caption font-medium text-accent-text">
            Ready for your first League
          </div>
          <h2 className="mt-2 text-title2 text-text">No Leagues yet</h2>
          <p className="max-w-xl text-body text-text-muted">
            Leagues organize recurring singles or doubles tennis competitions in Team or Pool
            format—turning Player Availability into confirmed League Day Lineups and standings.
          </p>
        </div>

        <div className="grid gap-3 pt-2 sm:grid-cols-3">
          <div className="flex items-start gap-3 rounded-md border border-border bg-bg p-4">
            <TrophyIcon className="mt-0.5 h-4 w-4 shrink-0 text-text-muted" aria-hidden="true" />
            <div className="flex flex-col gap-0.5">
              <span className="text-callout font-medium text-text">Team &amp; Pool formats</span>
              <span className="text-caption text-text-muted">
                Configure singles or doubles, courts, and Timezone defaults.
              </span>
            </div>
          </div>

          <div className="flex items-start gap-3 rounded-md border border-border bg-bg p-4">
            <UsersIcon className="mt-0.5 h-4 w-4 shrink-0 text-text-muted" aria-hidden="true" />
            <div className="flex flex-col gap-0.5">
              <span className="text-callout font-medium text-text">Magic-link Players</span>
              <span className="text-caption text-text-muted">
                Players answer Yes, No, or Maybe without creating an account.
              </span>
            </div>
          </div>

          <div className="flex items-start gap-3 rounded-md border border-border bg-bg p-4">
            <CalendarDaysIcon
              className="mt-0.5 h-4 w-4 shrink-0 text-text-muted"
              aria-hidden="true"
            />
            <div className="flex flex-col gap-0.5">
              <span className="text-callout font-medium text-text">League Day Lineups</span>
              <span className="text-caption text-text-muted">
                Build drafts, handle Subs, and publish court assignments.
              </span>
            </div>
          </div>
        </div>
      </Card>
    </div>
  );
}
