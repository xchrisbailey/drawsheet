import { useForm } from "@tanstack/react-form";
import { Link } from "@tanstack/react-router";
import { useState } from "react";
import { Button } from "#/components/ui/button.tsx";
import { Field, FieldDescription, FieldError, FieldLabel } from "#/components/ui/field.tsx";
import { PasswordInput } from "#/components/ui/password-input.tsx";
import { resetPasswordFn } from "#/features/auth/auth.functions.ts";
import { resetPasswordSchema } from "#/features/auth/auth.schema.ts";
import { toAppError } from "#/server/errors.ts";

export function ResetPasswordForm({ token, tokenError }: { token?: string; tokenError?: string }) {
  const [completed, setCompleted] = useState(false);
  const [serverError, setServerError] = useState<{ field?: string; message: string } | null>(null);

  const form = useForm({
    defaultValues: { newPassword: "" },
    onSubmit: async ({ value }) => {
      setServerError(null);
      const parsed = resetPasswordSchema.safeParse({
        token: token ?? "",
        newPassword: value.newPassword,
      });
      if (!parsed.success) {
        const issue = parsed.error.issues[0];
        setServerError({
          field: issue?.path.length ? String(issue.path[0]) : undefined,
          message: issue?.message ?? "Enter a valid new password.",
        });
        return;
      }

      try {
        await resetPasswordFn({ data: parsed.data });
        setCompleted(true);
      } catch (error) {
        const appError = toAppError(error);
        setServerError({ field: appError.field, message: appError.message });
      }
    },
  });

  if (tokenError || !token) {
    return (
      <div className="flex flex-col gap-4">
        <div
          role="alert"
          className="rounded-md border border-danger bg-danger-subtle px-3 py-3 text-callout text-danger-text"
        >
          This password reset link is invalid or has expired. Request a new one to continue.
        </div>
        <Button render={<Link to="/forgot-password" />} variant="primary" className="w-full">
          Request new reset link
        </Button>
      </div>
    );
  }

  if (completed) {
    return (
      <div className="flex flex-col gap-4">
        <div
          role="status"
          className="rounded-md border border-success bg-success-subtle px-3 py-3 text-callout text-success-text"
        >
          Your password has been updated. You can now sign in with your new password.
        </div>
        <Button render={<Link to="/sign-in" />} variant="primary" className="w-full">
          Sign in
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

      <form.Field name="newPassword">
        {(field) => (
          <Field
            name={field.name}
            invalid={serverError?.field === "newPassword" ? true : undefined}
          >
            <FieldLabel>New password</FieldLabel>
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
            {serverError?.field === "newPassword" ? (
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
            {isSubmitting ? "Updating password…" : "Update password"}
          </Button>
        )}
      </form.Subscribe>
    </form>
  );
}
