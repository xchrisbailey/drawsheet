import { useForm } from "@tanstack/react-form";
import { useState } from "react";
import { Button } from "#/components/ui/button.tsx";
import { Field, FieldDescription, FieldError, FieldLabel } from "#/components/ui/field.tsx";
import { Input } from "#/components/ui/input.tsx";
import { PasswordInput } from "#/components/ui/password-input.tsx";
import type { SignUpInput } from "#/features/auth/auth.schema.ts";
import { signUpSchema } from "#/features/auth/auth.schema.ts";
import { toAppError } from "#/server/errors.ts";

export function InviteOrganizerSignUpForm({
  restrictedEmail,
  submitLabel,
  submittingLabel = "Creating account…",
  onSubmit,
}: {
  restrictedEmail?: string | null;
  submitLabel: string;
  submittingLabel?: string;
  onSubmit: (values: SignUpInput) => Promise<void>;
}) {
  const [serverError, setServerError] = useState<{ field?: string; message: string } | null>(null);
  const lockedEmail = restrictedEmail?.trim().toLowerCase() ?? "";

  const form = useForm({
    defaultValues: {
      name: "",
      email: lockedEmail,
      password: "",
    },
    onSubmit: async ({ value }) => {
      setServerError(null);
      const parsed = signUpSchema.safeParse({
        ...value,
        email: lockedEmail || value.email,
      });
      if (!parsed.success) {
        const issue = parsed.error.issues[0];
        setServerError({
          field: issue?.path.length ? String(issue.path[0]) : undefined,
          message: issue?.message ?? "Check your account details.",
        });
        return;
      }

      try {
        await onSubmit(parsed.data);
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

      <form.Field name="name">
        {(field) => (
          <Field name={field.name} invalid={serverError?.field === "name" ? true : undefined}>
            <FieldLabel>Name</FieldLabel>
            <Input
              type="text"
              autoComplete="name"
              placeholder="Alex Morgan"
              required
              value={field.state.value}
              onValueChange={(next) => {
                field.handleChange(next);
                if (serverError) {
                  setServerError(null);
                }
              }}
            />
            {serverError?.field === "name" ? (
              <FieldError match>{serverError.message}</FieldError>
            ) : (
              <FieldError />
            )}
          </Field>
        )}
      </form.Field>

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
              readOnly={Boolean(lockedEmail)}
              value={lockedEmail || field.state.value}
              onValueChange={(next) => {
                if (lockedEmail) {
                  return;
                }
                field.handleChange(next);
                if (serverError) {
                  setServerError(null);
                }
              }}
            />
            {lockedEmail ? (
              <FieldDescription>This invite is restricted to this email address.</FieldDescription>
            ) : null}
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
            <FieldLabel>Password</FieldLabel>
            <PasswordInput
              autoComplete="new-password"
              required
              value={field.state.value}
              onValueChange={(next) => {
                field.handleChange(next);
                if (serverError) {
                  setServerError(null);
                }
              }}
            />
            <FieldDescription>At least 8 characters.</FieldDescription>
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
            {isSubmitting ? submittingLabel : submitLabel}
          </Button>
        )}
      </form.Subscribe>
    </form>
  );
}
