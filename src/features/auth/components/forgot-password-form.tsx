import { useForm } from "@tanstack/react-form";
import { Link } from "@tanstack/react-router";
import { useState } from "react";
import { Button } from "#/components/ui/button.tsx";
import { Field, FieldError, FieldLabel } from "#/components/ui/field.tsx";
import { Input } from "#/components/ui/input.tsx";
import { requestPasswordResetFn } from "#/features/auth/auth.functions.ts";
import { forgotPasswordSchema } from "#/features/auth/auth.schema.ts";
import { toAppError } from "#/server/errors.ts";

export function ForgotPasswordForm() {
  const [sentTo, setSentTo] = useState<string | null>(null);
  const [serverError, setServerError] = useState<{ field?: string; message: string } | null>(null);

  const form = useForm({
    defaultValues: { email: "" },
    onSubmit: async ({ value }) => {
      setServerError(null);
      const parsed = forgotPasswordSchema.safeParse(value);
      if (!parsed.success) {
        const issue = parsed.error.issues[0];
        setServerError({
          field: issue?.path.length ? String(issue.path[0]) : undefined,
          message: issue?.message ?? "Enter a valid email address.",
        });
        return;
      }

      try {
        await requestPasswordResetFn({ data: parsed.data });
        setSentTo(parsed.data.email);
      } catch (error) {
        const appError = toAppError(error);
        setServerError({ field: appError.field, message: appError.message });
      }
    },
  });

  if (sentTo) {
    return (
      <div className="flex flex-col gap-4">
        <div
          role="status"
          className="rounded-md border border-success bg-success-subtle px-3 py-3 text-callout text-success-text"
        >
          If an account exists for <span className="font-medium">{sentTo}</span>, a password reset
          link has been sent.
        </div>
        <Button render={<Link to="/sign-in" />} variant="secondary" className="w-full">
          Back to sign in
        </Button>
      </div>
    );
  }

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
              placeholder="organizer@clubtennis.org"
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

      <form.Subscribe selector={(state) => state.isSubmitting}>
        {(isSubmitting) => (
          <Button type="submit" disabled={isSubmitting} className="mt-2 w-full">
            {isSubmitting ? "Sending link…" : "Send reset link"}
          </Button>
        )}
      </form.Subscribe>
    </form>
  );
}
