import { createFileRoute, Link, redirect } from "@tanstack/react-router";
import { useEffect, useState } from "react";
import { z } from "zod";
import { getSessionAccountFn } from "#/features/auth/auth.functions.ts";
import { AuthShell } from "#/features/auth/components/auth-shell.tsx";
import { ResetPasswordForm } from "#/features/auth/components/reset-password-form.tsx";
import { homePathForAccount } from "#/features/auth/role-home.ts";

const resetSearchSchema = z.object({
  token: z.string().optional(),
  error: z.string().optional(),
});

export const Route = createFileRoute("/reset-password")({
  validateSearch: resetSearchSchema,
  beforeLoad: async () => {
    const account = await getSessionAccountFn();
    if (account) {
      redirect({ href: homePathForAccount(account), throw: true });
    }
  },
  component: ResetPasswordPage,
});

function ResetPasswordPage() {
  const { token, error } = Route.useSearch();
  const [capturedToken] = useState(() => token);

  useEffect(() => {
    if (token && typeof window !== "undefined" && window.location.search.includes("token=")) {
      const nextUrl = error
        ? `/reset-password?error=${encodeURIComponent(error)}`
        : "/reset-password";
      window.history.replaceState(null, "", nextUrl);
    }
  }, [token, error]);

  return (
    <AuthShell
      title="Choose a new password"
      subtitle="Set a new password for your Drawsheet account."
      footer={
        <Link
          to="/sign-in"
          className="text-primary-text font-medium hover:underline outline-none focus-visible:outline-solid focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary rounded-xs"
        >
          Back to sign in
        </Link>
      }
    >
      <ResetPasswordForm token={capturedToken} tokenError={error} />
    </AuthShell>
  );
}
