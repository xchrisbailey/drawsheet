import { useQueryClient, useSuspenseQuery } from "@tanstack/react-query";
import { createFileRoute, useRouter } from "@tanstack/react-router";
import { Trash2Icon } from "lucide-react";
import { useState } from "react";
import {
  AlertDialog,
  AlertDialogBackdrop,
  AlertDialogClose,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogTitle,
  AlertDialogTrigger,
} from "#/components/ui/alert-dialog.tsx";
import { Card } from "#/components/ui/card.tsx";
import { CoOrganizersPanel } from "#/features/leagues/components/co-organizers-panel.tsx";
import { LeagueForm } from "#/features/leagues/components/league-form.tsx";
import { deleteLeagueFn, updateLeagueFn } from "#/features/leagues/leagues.functions.ts";
import { leagueDetailQueryOptions, leaguesKeys } from "#/features/leagues/leagues.queries.ts";
import { toAppError } from "#/server/errors.ts";

export const Route = createFileRoute("/_organizer/leagues/$leagueId/settings")({
  component: LeagueSettingsPage,
});

function LeagueSettingsPage() {
  const { leagueId } = Route.useParams();
  const { organizer } = Route.useRouteContext();
  const { data: league } = useSuspenseQuery(leagueDetailQueryOptions(leagueId));
  const queryClient = useQueryClient();
  const router = useRouter();
  const [deleteError, setDeleteError] = useState<string | null>(null);

  async function handleDeleteLeague() {
    setDeleteError(null);
    try {
      await deleteLeagueFn({ data: { leagueId: league.id } });
      await queryClient.invalidateQueries({ queryKey: leaguesKeys.all });
      await router.invalidate();
      await router.navigate({ to: "/" });
    } catch (error) {
      setDeleteError(toAppError(error).message);
    }
  }

  return (
    <div className="mx-auto flex w-full max-w-3xl flex-col gap-8">
      <LeagueForm
        key={`${league.id}-${league.updatedAt.toString()}`}
        mode="edit"
        lockStructure={league.hasSeasons}
        initialValues={{
          name: league.name,
          discipline: league.discipline,
          format: league.format,
          genderCategory: league.genderCategory,
          timezone: league.timezone,
          defaultVenue: league.defaultVenue,
          defaultCourtSlots: league.defaultCourtSlots,
          teamLinesPerMatch: league.teamLinesPerMatch,
          teamStandingsMode: league.teamStandingsMode,
          defaultAskDaysBefore: league.defaultAskDaysBefore,
          defaultReminderDaysBefore: league.defaultReminderDaysBefore,
          fee: league.fee,
        }}
        submitLabel="Save settings"
        pendingLabel="Saving…"
        onSubmit={async (values) => {
          await updateLeagueFn({ data: { leagueId: league.id, ...values } });
          await queryClient.invalidateQueries({ queryKey: leaguesKeys.all });
          await router.invalidate();
        }}
      />

      <CoOrganizersPanel league={league} currentUserId={organizer.id} />

      <Card className="flex flex-col gap-3 border-danger-subtle">
        <h2 className="text-title3 text-danger-text">Delete League</h2>
        <p className="text-callout text-text-muted">
          Permanently delete <span className="font-medium text-text">{league.name}</span> and all of
          its settings and co-organizer invites. This cannot be undone.
        </p>

        {deleteError ? (
          <div
            role="alert"
            className="rounded-md border border-danger bg-danger-subtle px-3 py-2 text-callout text-danger-text"
          >
            {deleteError}
          </div>
        ) : null}

        <div className="pt-1">
          <AlertDialog
            onOpenChange={(open, details) => {
              if (!open && details.reason === "close-press" && details.returnValue === "confirm") {
                void handleDeleteLeague();
              }
            }}
          >
            <AlertDialogTrigger variant="danger">
              <Trash2Icon className="h-4 w-4" aria-hidden="true" />
              Delete League
            </AlertDialogTrigger>
            <AlertDialogBackdrop />
            <AlertDialogContent>
              <AlertDialogTitle>Delete {league.name}?</AlertDialogTitle>
              <AlertDialogDescription>
                All Organizers will lose access to this League and its configuration permanently.
              </AlertDialogDescription>
              <div className="flex justify-end gap-2 pt-2">
                <AlertDialogClose>Cancel</AlertDialogClose>
                <AlertDialogClose variant="danger" value="confirm">
                  Delete permanently
                </AlertDialogClose>
              </div>
            </AlertDialogContent>
          </AlertDialog>
        </div>
      </Card>
    </div>
  );
}
