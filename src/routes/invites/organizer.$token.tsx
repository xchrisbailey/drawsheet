import { useQueryClient } from "@tanstack/react-query";
import { createFileRoute, Link, useRouter } from "@tanstack/react-router";
import { CheckCircle2Icon, ShieldAlertIcon, UserPlusIcon } from "lucide-react";
import { useState } from "react";
import { Button } from "#/components/ui/button.tsx";
import { getSessionAccountFn } from "#/features/auth/auth.functions.ts";
import { AuthShell } from "#/features/auth/components/auth-shell.tsx";
import { InviteOrganizerSignUpForm } from "#/features/auth/components/invite-organizer-sign-up-form.tsx";
import {
  acceptCoOrganizerInviteFn,
  previewCoOrganizerInviteFn,
  signUpWithCoOrganizerInviteFn,
} from "#/features/leagues/leagues.functions.ts";
import { leaguesKeys } from "#/features/leagues/leagues.queries.ts";
import { toAppError } from "#/server/errors.ts";

export const Route = createFileRoute("/invites/organizer/$token")({
  loader: async ({ params }) => {
    const [preview, account] = await Promise.all([
      previewCoOrganizerInviteFn({ data: { token: params.token } }),
      getSessionAccountFn(),
    ]);
    return { preview, account };
  },
  component: AcceptCoOrganizerInvitePage,
});

function AcceptCoOrganizerInvitePage() {
  const { token } = Route.useParams();
  const { preview, account } = Route.useLoaderData();
  const queryClient = useQueryClient();
  const router = useRouter();
  const [submitting, setSubmitting] = useState(false);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);

  const redirectPath = `/invites/organizer/${encodeURIComponent(token)}`;

  async function handleAccept() {
    setErrorMessage(null);
    setSubmitting(true);
    try {
      const result = await acceptCoOrganizerInviteFn({ data: { token } });
      await queryClient.invalidateQueries({ queryKey: leaguesKeys.all });
      await router.invalidate();
      await router.navigate({
        to: "/leagues/$leagueId",
        params: { leagueId: result.leagueId },
      });
    } catch (error) {
      setErrorMessage(toAppError(error).message);
      setSubmitting(false);
    }
  }

  if (preview.status !== "valid") {
    const statusMessage: Record<Exclude<typeof preview.status, "valid">, string> = {
      invalid: "This co-organizer invite link is invalid.",
      expired: "This co-organizer invite link has expired. Ask an Organizer to send a new one.",
      used: "This co-organizer invite link has already been accepted.",
      revoked: "This co-organizer invite link was revoked by an Organizer.",
    };

    return (
      <AuthShell title="Co-organizer invite unavailable" subtitle={statusMessage[preview.status]}>
        <div className="flex flex-col items-start gap-4">
          <div className="flex items-center gap-2 rounded-md border border-warning bg-warning-subtle px-3 py-2 text-callout text-warning-text">
            <ShieldAlertIcon className="h-4 w-4 shrink-0" aria-hidden="true" />
            <span>You can still sign in to manage your existing Leagues.</span>
          </div>
          <Button render={<Link to="/" />} variant="secondary" className="w-full">
            Go to Drawsheet
          </Button>
        </div>
      </AuthShell>
    );
  }

  return (
    <AuthShell
      title={`Co-organize ${preview.leagueName}`}
      subtitle={`${preview.inviterName} invited you to share equal Organizer access for this League.`}
    >
      <div className="flex flex-col gap-4">
        {errorMessage ? (
          <div
            role="alert"
            className="rounded-md border border-danger bg-danger-subtle px-3 py-2 text-callout text-danger-text"
          >
            {errorMessage}
          </div>
        ) : null}

        {account ? (
          <>
            <div className="flex items-start gap-3 rounded-md border border-border bg-bg p-3">
              <CheckCircle2Icon
                className="mt-0.5 h-4 w-4 shrink-0 text-success-text"
                aria-hidden="true"
              />
              <div className="min-w-0 flex flex-col gap-0.5 text-callout">
                <span className="font-medium text-text wrap-anywhere">
                  Signed in as {account.name}
                </span>
                <span className="truncate text-caption text-text-muted">{account.email}</span>
              </div>
            </div>

            <Button type="button" disabled={submitting} onClick={handleAccept} className="w-full">
              <UserPlusIcon className="h-4 w-4" aria-hidden="true" />
              {submitting
                ? "Joining League…"
                : account.isOrganizer
                  ? "Accept & join League"
                  : "Accept invite & join League"}
            </Button>
          </>
        ) : (
          <div className="flex flex-col gap-4">
            <InviteOrganizerSignUpForm
              submitLabel="Create account & join League"
              onSubmit={async (values) => {
                const result = await signUpWithCoOrganizerInviteFn({
                  data: { ...values, token },
                });
                router.options.context.queryClient.clear();
                await router.invalidate();
                await router.navigate({
                  to: "/leagues/$leagueId",
                  params: { leagueId: result.leagueId },
                });
              }}
            />

            <div className="flex flex-col gap-2 border-t border-border pt-4">
              <p className="text-center text-caption text-text-muted">
                Already have a Drawsheet account?
              </p>
              <Button
                render={<Link to="/sign-in" search={{ redirect: redirectPath }} />}
                variant="secondary"
                className="w-full"
              >
                Sign in to existing account
              </Button>
            </div>
          </div>
        )}
      </div>
    </AuthShell>
  );
}
