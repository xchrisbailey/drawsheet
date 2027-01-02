import { createFileRoute, Link, redirect } from "@tanstack/react-router";
import { z } from "zod";
import { getSessionAccountFn } from "#/features/auth/auth.functions.ts";
import { AuthShell } from "#/features/auth/components/auth-shell.tsx";
import { SignInForm } from "#/features/auth/components/sign-in-form.tsx";
import { homePathForAccount } from "#/features/auth/role-home.ts";
import { safeRedirectPath } from "#/features/auth/safe-redirect.ts";

const authSearchSchema = z.object({
  redirect: z.string().optional(),
});

export const Route = createFileRoute("/sign-in")({
  validateSearch: authSearchSchema,
  beforeLoad: async ({ search }) => {
    const account = await getSessionAccountFn();
    if (account) {
      redirect({
        href: safeRedirectPath(search.redirect) ?? homePathForAccount(account),
        throw: true,
      });
    }
  },
  component: SignInPage,
});

function SignInPage() {
  const search = Route.useSearch();
  const redirectTarget = safeRedirectPath(search.redirect);

  return (
    <AuthShell
      title="Sign in"
      subtitle="Manage your Leagues as an Organizer or your Player account."
      footer={
        <>
          New to Drawsheet?{" "}
          <Link
            to="/sign-up"
            search={redirectTarget ? { redirect: redirectTarget } : {}}
            className="text-primary-text font-medium hover:underline outline-none focus-visible:outline-solid focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary rounded-xs"
          >
            Create a player account
          </Link>
        </>
      }
    >
      <SignInForm redirectTo={redirectTarget} />
    </AuthShell>
  );
}
