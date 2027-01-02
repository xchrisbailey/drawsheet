import { useForm } from "@tanstack/react-form";
import { Link, useRouter } from "@tanstack/react-router";
import { useState } from "react";
import { Button } from "#/components/ui/button.tsx";
import { Field, FieldError, FieldLabel } from "#/components/ui/field.tsx";
import { Input } from "#/components/ui/input.tsx";
import { PasswordInput } from "#/components/ui/password-input.tsx";
import { signInAccountFn } from "#/features/auth/auth.functions.ts";
import { signInSchema } from "#/features/auth/auth.schema.ts";
import { homePathForAccount } from "#/features/auth/role-home.ts";
import { toAppError } from "#/server/errors.ts";

export function SignInForm({ redirectTo }: { redirectTo?: string }) {
  const router = useRouter();
  const [serverError, setServerError] = useState<{ field?: string; message: string } | null>(null);

  const form = useForm({
    defaultValues: {
      email: "",
      password: "",
    },
    onSubmit: async ({ value }) => {
      setServerError(null);
      const parsed = signInSchema.safeParse(value);
      if (!parsed.success) {
        const issue = parsed.error.issues[0];
        setServerError({
          field: issue?.path.length ? String(issue.path[0]) : undefined,
          message: issue?.message ?? "Check your email and password.",
        });
        return;
      }

      try {
        const result = await signInAccountFn({ data: parsed.data });
        router.options.context.queryClient.clear();
        await router.invalidate();
        await router.navigate({
          href: redirectTo ?? homePathForAccount(result.account),
        });
      } catch (error) {
        const appError = toAppError(error);
        setServerError({ field: appError.field, message: appError.message });
      }
    },
  });

  return (
    <form
      className="flex flex-col gap-4"
      noValidate
      onSubmit={(event) => {
        event.preventDefault();
        void form.handleSubmit();
      }}
    >
      {serverError && !serverError.field ? (
        <div
          role="alert"
          className="rounded-md border border-danger bg-danger-subtle px-3 py-2 text-callout text-danger-text"
        >
          {serverError.message}
        </div>
      ) : null}

      <form.Field name="email">
        {(field) => (
          <Field name={field.name} invalid={serverError?.field === "email" ? true : undefined}>
            <FieldLabel>Email</FieldLabel>
            <Input
              type="email"
              autoComplete="email"
              autoCapitalize="none"
              autoCorrect="off"
              placeholder="you@clubtennis.org"
              required
              value={field.state.value}
              onValueChange={(next) => {
                field.handleChange(next);
                if (serverError) {
                  setServerError(null);
                }
              }}
            />
            {serverError?.field === "email" ? (
              <FieldError match>{serverError.message}</FieldError>
            ) : (
              <FieldError />
            )}
          </Field>
        )}
      </form.Field>

      <form.Field name="password">
        {(field) => (
          <Field name={field.name} invalid={serverError?.field === "password" ? true : undefined}>
            <div className="flex items-center justify-between gap-2">
              <FieldLabel>Password</FieldLabel>
              <Link
                to="/forgot-password"
                className="text-caption text-primary-text hover:underline outline-none focus-visible:outline-solid focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary rounded-xs"
              >
                Forgot password?
              </Link>
            </div>
            <PasswordInput
              autoComplete="current-password"
              required
              value={field.state.value}
              onValueChange={(next) => {
                field.handleChange(next);
                if (serverError) {
                  setServerError(null);
                }
              }}
            />
            {serverError?.field === "password" ? (
              <FieldError match>{serverError.message}</FieldError>
            ) : (
              <FieldError />
            )}
          </Field>
        )}
      </form.Field>

      <form.Subscribe selector={(state) => state.isSubmitting}>
        {(isSubmitting) => (
          <Button type="submit" disabled={isSubmitting} className="mt-2 w-full">
            {isSubmitting ? "Signing in…" : "Sign in"}
          </Button>
        )}
      </form.Subscribe>
    </form>
  );
}
