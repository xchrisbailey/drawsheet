import { createFileRoute, Link, redirect } from "@tanstack/react-router";
import { getSessionOrganizerFn } from "#/features/auth/auth.functions.ts";
import { AuthShell } from "#/features/auth/components/auth-shell.tsx";
import { SignUpForm } from "#/features/auth/components/sign-up-form.tsx";

export const Route = createFileRoute("/sign-up")({
  beforeLoad: async () => {
    const organizer = await getSessionOrganizerFn();
    if (organizer) {
      redirect({ to: "/", throw: true });
    }
  },
  component: SignUpPage,
});

function SignUpPage() {
  return (
    <AuthShell
      title="Create organizer account"
      subtitle="Set up your account to run recurring singles or doubles Leagues."
      footer={
        <>
          Already have an account?{" "}
          <Link
            to="/sign-in"
            className="text-primary-text font-medium hover:underline outline-none focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary rounded-xs"
          >
            Sign in
          </Link>
        </>
      }
    >
      <SignUpForm />
    </AuthShell>
  );
}
