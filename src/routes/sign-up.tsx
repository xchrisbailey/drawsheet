import { createFileRoute, Link, redirect } from "@tanstack/react-router";
import { z } from "zod";
import { getSessionAccountFn } from "#/features/auth/auth.functions.ts";
import { AuthShell } from "#/features/auth/components/auth-shell.tsx";
import { SignUpForm } from "#/features/auth/components/sign-up-form.tsx";
import { homePathForAccount } from "#/features/auth/role-home.ts";
import { safeRedirectPath } from "#/features/auth/safe-redirect.ts";

const authSearchSchema = z.object({
  redirect: z.string().optional(),
  role: z.enum(["player", "organizer"]).optional(),
});

export const Route = createFileRoute("/sign-up")({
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
  component: SignUpPage,
});

function SignUpPage() {
  const search = Route.useSearch();
  const redirectTarget = safeRedirectPath(search.redirect);

  return (
    <AuthShell
      title="Create your account"
      subtitle="Join as a Player or Organizer—one account works for both."
      footer={
        <>
          Already have an account?{" "}
          <Link
            to="/sign-in"
            search={redirectTarget ? { redirect: redirectTarget } : {}}
            className="text-primary-text font-medium hover:underline outline-none focus-visible:outline-solid focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary rounded-xs"
          >
            Sign in
          </Link>
        </>
      }
    >
      <SignUpForm redirectTo={redirectTarget} initialRole={search.role} />
    </AuthShell>
  );
}
