import { createFileRoute, Link, redirect } from "@tanstack/react-router";
import { getSessionOrganizerFn } from "#/features/auth/auth.functions.ts";
import { AuthShell } from "#/features/auth/components/auth-shell.tsx";
import { ForgotPasswordForm } from "#/features/auth/components/forgot-password-form.tsx";

export const Route = createFileRoute("/forgot-password")({
  beforeLoad: async () => {
    const organizer = await getSessionOrganizerFn();
    if (organizer) {
      redirect({ to: "/", throw: true });
    }
  },
  component: ForgotPasswordPage,
});

function ForgotPasswordPage() {
  return (
    <AuthShell
      title="Reset password"
      subtitle="Enter your organizer email and we’ll send you a reset link."
      footer={
        <Link
          to="/sign-in"
          className="text-primary-text font-medium hover:underline outline-none focus-visible:outline-solid focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary rounded-xs"
        >
          Back to sign in
        </Link>
      }
    >
      <ForgotPasswordForm />
    </AuthShell>
  );
}
