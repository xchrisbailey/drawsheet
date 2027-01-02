import { createFileRoute, Link, useRouter } from "@tanstack/react-router";
import { CheckCircle2Icon, LogOutIcon, ShieldAlertIcon, UserPlusIcon } from "lucide-react";
import { useState } from "react";
import { Button } from "#/components/ui/button.tsx";
import { getSessionAccountFn, signOutAccountFn } from "#/features/auth/auth.functions.ts";
import { AuthShell } from "#/features/auth/components/auth-shell.tsx";
import { InviteOrganizerSignUpForm } from "#/features/auth/components/invite-organizer-sign-up-form.tsx";
import {
  acceptOrganizerInviteFn,
  previewOrganizerInviteFn,
  signUpWithOrganizerInviteFn,
} from "#/features/auth/organizer-invites.functions.ts";
import { toAppError } from "#/server/errors.ts";

export const Route = createFileRoute("/invites/organizer-access/$token")({
  loader: async ({ params }) => {
    const [preview, account] = await Promise.all([
      previewOrganizerInviteFn({ data: { token: params.token } }),
      getSessionAccountFn(),
    ]);
    return { preview, account };
  },
  component: AcceptOrganizerAccessInvitePage,
});

function AcceptOrganizerAccessInvitePage() {
  const { token } = Route.useParams();
  const { preview, account } = Route.useLoaderData();
  const router = useRouter();
  const [submitting, setSubmitting] = useState(false);
  const [signingOut, setSigningOut] = useState(false);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);

  const redirectPath = `/invites/organizer-access/${encodeURIComponent(token)}`;

  async function handleAcceptSignedIn() {
    setErrorMessage(null);
    setSubmitting(true);
    try {
      await acceptOrganizerInviteFn({ data: { token } });
      router.options.context.queryClient.clear();
      await router.invalidate();
      await router.navigate({ to: "/" });
    } catch (error) {
      setErrorMessage(toAppError(error).message);
      setSubmitting(false);
    }
  }

  async function handleSignOutToSwitch() {
    setErrorMessage(null);
    setSigningOut(true);
    try {
      await signOutAccountFn();
      router.options.context.queryClient.clear();
      await router.invalidate();
    } catch (error) {
      setErrorMessage(toAppError(error).message);
    } finally {
      setSigningOut(false);
    }
  }

  if (preview.status !== "valid") {
    const statusMessage: Record<Exclude<typeof preview.status, "valid">, string> = {
      invalid: "This organizer invite link is invalid.",
      expired: "This organizer invite link has expired. Ask an administrator for a new one.",
      used: "This organizer invite link has already been used.",
    };

    return (
      <AuthShell title="Organizer invite unavailable" subtitle={statusMessage[preview.status]}>
        <div className="flex flex-col items-start gap-4">
          <div className="flex items-center gap-2 rounded-md border border-warning bg-warning-subtle px-3 py-2 text-callout text-warning-text">
            <ShieldAlertIcon className="h-4 w-4 shrink-0" aria-hidden="true" />
            <span>You can still sign in to an existing Drawsheet account.</span>
          </div>
          <Button render={<Link to="/sign-in" />} variant="secondary" className="w-full">
            Go to sign in
          </Button>
        </div>
      </AuthShell>
    );
  }

  const emailMismatch =
    Boolean(account && preview.email) &&
    account?.email.trim().toLowerCase() !== preview.email?.trim().toLowerCase();

  return (
    <AuthShell
      title="Accept organizer invite"
      subtitle="Organizer accounts on Drawsheet are invite-only. Use this single-use link to create or upgrade your account."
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

            {emailMismatch ? (
              <>
                <div
                  role="alert"
                  className="rounded-md border border-danger bg-danger-subtle px-3 py-2 text-callout text-danger-text wrap-anywhere"
                >
                  This invite is restricted to {preview.email}. Sign out and sign in with that email
                  address to accept it.
                </div>
                <Button
                  type="button"
                  variant="secondary"
                  disabled={signingOut}
                  onClick={handleSignOutToSwitch}
                  className="w-full"
                >
                  <LogOutIcon className="h-4 w-4" aria-hidden="true" />
                  {signingOut ? "Signing out…" : "Sign out & switch account"}
                </Button>
              </>
            ) : account.isOrganizer ? (
              <>
                <p className="text-callout text-text-muted">
                  Your account already has Organizer access. This invite link has not been used.
                </p>
                <Button render={<Link to="/" />} className="w-full">
                  Go to Organizer dashboard
                </Button>
              </>
            ) : (
              <>
                <p className="text-callout text-text-muted">
                  Accepting adds Organizer access to your account while keeping your Player profile
                  intact.
                </p>
                <Button
                  type="button"
                  disabled={submitting}
                  onClick={handleAcceptSignedIn}
                  className="w-full"
                >
                  <UserPlusIcon className="h-4 w-4" aria-hidden="true" />
                  {submitting ? "Activating Organizer access…" : "Accept organizer invite"}
                </Button>
              </>
            )}
          </>
        ) : (
          <div className="flex flex-col gap-4">
            <InviteOrganizerSignUpForm
              key={token}
              restrictedEmail={preview.email}
              submitLabel="Create organizer account"
              onSubmit={async (values) => {
                await signUpWithOrganizerInviteFn({
                  data: { ...values, token },
                });
                router.options.context.queryClient.clear();
                await router.invalidate();
                await router.navigate({ to: "/" });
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
