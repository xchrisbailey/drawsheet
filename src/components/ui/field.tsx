import {
  Field as BaseField,
  FieldDescription as BaseFieldDescription,
  FieldError as BaseFieldError,
  FieldGroup as BaseFieldGroup,
  FieldLabel as BaseFieldLabel,
  FieldLegend as BaseFieldLegend,
  FieldSet as BaseFieldSet,
} from "@ui-sdk/react/field";
import type { ComponentProps } from "react";

/** A field-scoped validation message held in form state, e.g. `fee.amountCents`. */
export type FieldErrorState = { field?: string; message: string } | null;

export function Field({
  className = "",
  ...props
}: Omit<ComponentProps<typeof BaseField>, "className"> & { className?: string }) {
  return <BaseField className={`flex flex-col gap-1.5 ${className}`.trim()} {...props} />;
}

export function FieldLabel({
  className = "",
  ...props
}: Omit<ComponentProps<typeof BaseFieldLabel>, "className"> & { className?: string }) {
  return (
    <BaseFieldLabel
      className={`text-callout font-medium text-text data-disabled:opacity-50 ${className}`.trim()}
      {...props}
    />
  );
}

export function FieldDescription({
  className = "",
  ...props
}: Omit<ComponentProps<typeof BaseFieldDescription>, "className"> & { className?: string }) {
  return (
    <BaseFieldDescription
      className={`text-caption text-text-muted ${className}`.trim()}
      {...props}
    />
  );
}

export function FieldError({
  className = "",
  ...props
}: Omit<ComponentProps<typeof BaseFieldError>, "className"> & { className?: string }) {
  return (
    <BaseFieldError className={`text-caption text-danger-text ${className}`.trim()} {...props} />
  );
}

export function FieldSet({
  className = "",
  ...props
}: Omit<ComponentProps<typeof BaseFieldSet>, "className"> & { className?: string }) {
  return (
    <BaseFieldSet className={`flex flex-col gap-4 border-0 p-0 ${className}`.trim()} {...props} />
  );
}

export function FieldLegend({
  className = "",
  ...props
}: Omit<ComponentProps<typeof BaseFieldLegend>, "className"> & { className?: string }) {
  return <BaseFieldLegend className={`text-title3 text-text ${className}`.trim()} {...props} />;
}

export function FieldGroup({
  className = "",
  ...props
}: Omit<ComponentProps<typeof BaseFieldGroup>, "className"> & { className?: string }) {
  return <BaseFieldGroup className={`flex flex-col gap-4 ${className}`.trim()} {...props} />;
}
