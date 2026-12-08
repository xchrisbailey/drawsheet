import { createFileRoute, Link, redirect } from "@tanstack/react-router";
import { z } from "zod";
import { getSessionOrganizerFn } from "#/features/auth/auth.functions.ts";
import { AuthShell } from "#/features/auth/components/auth-shell.tsx";
import { SignUpForm } from "#/features/auth/components/sign-up-form.tsx";

const authSearchSchema = z.object({
  redirect: z.string().optional(),
});

function safeRedirect(raw: string | undefined): string | undefined {
  if (!raw) {
    return undefined;
  }
  return raw.startsWith("/") && !raw.startsWith("//") ? raw : undefined;
}

export const Route = createFileRoute("/sign-up")({
  validateSearch: authSearchSchema,
  beforeLoad: async ({ search }) => {
    const organizer = await getSessionOrganizerFn();
    if (organizer) {
      redirect({ href: safeRedirect(search.redirect) ?? "/", throw: true });
    }
  },
  component: SignUpPage,
});

function SignUpPage() {
  const search = Route.useSearch();
  const redirectTarget = safeRedirect(search.redirect);

  return (
    <AuthShell
      title="Create organizer account"
      subtitle="Set up your account to run recurring singles or doubles Leagues."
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
      <SignUpForm redirectTo={redirectTarget} />
    </AuthShell>
  );
}
