import { createFileRoute, Link, redirect } from "@tanstack/react-router";
import { getSessionOrganizerFn } from "#/features/auth/auth.functions.ts";
import { AuthShell } from "#/features/auth/components/auth-shell.tsx";
import { SignInForm } from "#/features/auth/components/sign-in-form.tsx";

export const Route = createFileRoute("/sign-in")({
  beforeLoad: async () => {
    const organizer = await getSessionOrganizerFn();
    if (organizer) {
      redirect({ to: "/", throw: true });
    }
  },
  component: SignInPage,
});

function SignInPage() {
  return (
    <AuthShell
      title="Organizer sign in"
      subtitle="Manage your Leagues, League Days, Availability, and Lineups."
      footer={
        <>
          New to Drawsheet?{" "}
          <Link
            to="/sign-up"
            className="text-primary-text font-medium hover:underline outline-none focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary rounded-xs"
          >
            Create an organizer account
          </Link>
        </>
      }
    >
      <SignInForm />
    </AuthShell>
  );
}
