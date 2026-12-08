import { createFileRoute, Link, redirect } from "@tanstack/react-router";
import { z } from "zod";
import { getSessionOrganizerFn } from "#/features/auth/auth.functions.ts";
import { AuthShell } from "#/features/auth/components/auth-shell.tsx";
import { SignInForm } from "#/features/auth/components/sign-in-form.tsx";

const authSearchSchema = z.object({
  redirect: z.string().optional(),
});

function safeRedirect(raw: string | undefined): string | undefined {
  if (!raw) {
    return undefined;
  }
  return raw.startsWith("/") && !raw.startsWith("//") ? raw : undefined;
}

export const Route = createFileRoute("/sign-in")({
  validateSearch: authSearchSchema,
  beforeLoad: async ({ search }) => {
    const organizer = await getSessionOrganizerFn();
    if (organizer) {
      redirect({ href: safeRedirect(search.redirect) ?? "/", throw: true });
    }
  },
  component: SignInPage,
});

function SignInPage() {
  const search = Route.useSearch();
  const redirectTarget = safeRedirect(search.redirect);

  return (
    <AuthShell
      title="Organizer sign in"
      subtitle="Manage your Leagues, League Days, Availability, and Lineups."
      footer={
        <>
          New to Drawsheet?{" "}
          <Link
            to="/sign-up"
            search={redirectTarget ? { redirect: redirectTarget } : {}}
            className="text-primary-text font-medium hover:underline outline-none focus-visible:outline-solid focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary rounded-xs"
          >
            Create an organizer account
          </Link>
        </>
      }
    >
      <SignInForm redirectTo={redirectTarget} />
    </AuthShell>
  );
}
