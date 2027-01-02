import { useForm } from "@tanstack/react-form";
import { useRouter } from "@tanstack/react-router";
import { useState } from "react";
import { Button } from "#/components/ui/button.tsx";
import { Checkbox, CheckboxIndicator } from "#/components/ui/checkbox.tsx";
import { Field, FieldDescription, FieldError, FieldLabel } from "#/components/ui/field.tsx";
import { Input } from "#/components/ui/input.tsx";
import { PasswordInput } from "#/components/ui/password-input.tsx";
import { signUpPlayerFn } from "#/features/auth/auth.functions.ts";
import { signUpPlayerSchema } from "#/features/auth/auth.schema.ts";
import { toAppError } from "#/server/errors.ts";

export function SignUpForm({ redirectTo }: { redirectTo?: string }) {
  const router = useRouter();
  const [adultConfirmed, setAdultConfirmed] = useState(false);
  const [serverError, setServerError] = useState<{ field?: string; message: string } | null>(null);

  const form = useForm({
    defaultValues: {
      name: "",
      email: "",
      password: "",
    },
    onSubmit: async ({ value }) => {
      setServerError(null);

      const parsed = signUpPlayerSchema.safeParse({ ...value, adultConfirmed });
      if (!parsed.success) {
        const issue = parsed.error.issues[0];
        setServerError({
          field: issue?.path.length ? String(issue.path[0]) : undefined,
          message: issue?.message ?? "Check your account details.",
        });
        return;
      }

      try {
        await signUpPlayerFn({ data: parsed.data });
        router.options.context.queryClient.clear();
        await router.invalidate();
        await router.navigate({ href: redirectTo ?? "/play" });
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

      <div className="flex flex-col gap-1.5">
        <label className="flex items-start gap-2.5 rounded-md border border-border bg-bg p-3 text-callout text-text cursor-pointer">
          <Checkbox
            checked={adultConfirmed}
            onCheckedChange={(checked) => {
              setAdultConfirmed(checked === true);
              if (serverError?.field === "adultConfirmed") {
                setServerError(null);
              }
            }}
            aria-invalid={serverError?.field === "adultConfirmed" ? true : undefined}
            className="mt-0.5"
          >
            <CheckboxIndicator />
          </Checkbox>
          <span className="flex flex-col gap-0.5">
            <span className="font-medium text-text">I confirm I am 18 or older</span>
            <span className="text-caption text-text-muted">
              Player accounts are for adults only.
            </span>
          </span>
        </label>
        {serverError?.field === "adultConfirmed" ? (
          <div
            role="alert"
            className="rounded-md border border-danger bg-danger-subtle px-3 py-2 text-callout text-danger-text"
          >
            {serverError.message}
          </div>
        ) : null}
      </div>

      <form.Subscribe selector={(state) => state.isSubmitting}>
        {(isSubmitting) => (
          <Button type="submit" disabled={isSubmitting} className="mt-2 w-full">
            {isSubmitting ? "Creating account…" : "Create player account"}
          </Button>
        )}
      </form.Subscribe>
    </form>
  );
}
