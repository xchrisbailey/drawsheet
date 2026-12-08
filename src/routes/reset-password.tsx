import { createFileRoute, Link, redirect } from "@tanstack/react-router";
import { z } from "zod";
import { getSessionOrganizerFn } from "#/features/auth/auth.functions.ts";
import { AuthShell } from "#/features/auth/components/auth-shell.tsx";
import { ResetPasswordForm } from "#/features/auth/components/reset-password-form.tsx";

const resetSearchSchema = z.object({
  token: z.string().optional(),
  error: z.string().optional(),
});

export const Route = createFileRoute("/reset-password")({
  validateSearch: resetSearchSchema,
  beforeLoad: async () => {
    const organizer = await getSessionOrganizerFn();
    if (organizer) {
      redirect({ to: "/", throw: true });
    }
  },
  component: ResetPasswordPage,
});

function ResetPasswordPage() {
  const { token, error } = Route.useSearch();

  return (
    <AuthShell
      title="Choose a new password"
      subtitle="Set a new password for your Drawsheet organizer account."
      footer={
        <Link
          to="/sign-in"
          className="text-primary-text font-medium hover:underline outline-none focus-visible:outline-solid focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary rounded-xs"
        >
          Back to sign in
        </Link>
      }
    >
      <ResetPasswordForm token={token} tokenError={error} />
    </AuthShell>
  );
}
