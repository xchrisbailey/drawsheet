import { useQueryClient } from "@tanstack/react-query";
import { createFileRoute, Link, useRouter } from "@tanstack/react-router";
import { ArrowLeftIcon } from "lucide-react";
import { LeagueForm } from "#/features/leagues/components/league-form.tsx";
import { createLeagueFn } from "#/features/leagues/leagues.functions.ts";
import { leaguesKeys } from "#/features/leagues/leagues.queries.ts";

export const Route = createFileRoute("/_organizer/leagues/new")({
  component: NewLeaguePage,
});

function NewLeaguePage() {
  const queryClient = useQueryClient();
  const router = useRouter();

  return (
    <div className="mx-auto flex w-full max-w-3xl flex-col gap-6">
      <div className="flex flex-col gap-2">
        <Link
          to="/"
          className="inline-flex w-fit items-center gap-1.5 text-callout text-text-muted hover:text-text no-underline outline-none focus-visible:outline-solid focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary rounded-xs"
        >
          <ArrowLeftIcon className="h-4 w-4" aria-hidden="true" />
          All Leagues
        </Link>
        <h1 className="text-title1 text-text">Create a League</h1>
        <p className="text-body text-text-muted">
          Set your League&apos;s discipline, format, Timezone, default courts, and Availability
          schedule.
        </p>
      </div>

      <LeagueForm
        mode="create"
        submitLabel="Create League"
        pendingLabel="Creating League…"
        onCancel={() => {
          void router.navigate({ to: "/" });
        }}
        onSubmit={async (values) => {
          const created = await createLeagueFn({ data: values });
          await queryClient.invalidateQueries({ queryKey: leaguesKeys.all });
          await router.invalidate();
          await router.navigate({ to: "/leagues/$leagueId", params: { leagueId: created.id } });
        }}
      />
    </div>
  );
}
