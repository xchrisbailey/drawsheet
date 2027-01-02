import { createFileRoute, Link, redirect } from "@tanstack/react-router";
import { getSessionAccountFn } from "#/features/auth/auth.functions.ts";
import { AuthShell } from "#/features/auth/components/auth-shell.tsx";
import { ForgotPasswordForm } from "#/features/auth/components/forgot-password-form.tsx";
import { homePathForAccount } from "#/features/auth/role-home.ts";

export const Route = createFileRoute("/forgot-password")({
  beforeLoad: async () => {
    const account = await getSessionAccountFn();
    if (account) {
      redirect({ href: homePathForAccount(account), throw: true });
    }
  },
  component: ForgotPasswordPage,
});

function ForgotPasswordPage() {
  return (
    <AuthShell
      title="Reset password"
      subtitle="Enter your account email and we’ll send you a reset link."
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
