import { useForm } from "@tanstack/react-form";
import { useRouter } from "@tanstack/react-router";
import { useState } from "react";
import { Button } from "#/components/ui/button.tsx";
import { Field, FieldDescription, FieldError, FieldLabel } from "#/components/ui/field.tsx";
import { Input } from "#/components/ui/input.tsx";
import { PasswordInput } from "#/components/ui/password-input.tsx";
import { signUpOrganizerFn } from "#/features/auth/auth.functions.ts";
import { signUpSchema } from "#/features/auth/auth.schema.ts";
import { toAppError } from "#/server/errors.ts";

export function SignUpForm({ redirectTo }: { redirectTo?: string }) {
  const router = useRouter();
  const [serverError, setServerError] = useState<{ field?: string; message: string } | null>(null);

  const form = useForm({
    defaultValues: {
      name: "",
      email: "",
      password: "",
    },
    onSubmit: async ({ value }) => {
      setServerError(null);
      const parsed = signUpSchema.safeParse(value);
      if (!parsed.success) {
        const issue = parsed.error.issues[0];
        setServerError({
          field: issue?.path.length ? String(issue.path[0]) : undefined,
          message: issue?.message ?? "Check your account details.",
        });
        return;
      }

      try {
        await signUpOrganizerFn({ data: parsed.data });
        await router.invalidate();
        await router.navigate({ href: redirectTo ?? "/" });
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
            {isSubmitting ? "Creating account…" : "Create organizer account"}
          </Button>
        )}
      </form.Subscribe>
    </form>
  );
}
