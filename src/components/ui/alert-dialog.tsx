import {
  AlertDialog as BaseAlertDialog,
  AlertDialogBackdrop as BaseAlertDialogBackdrop,
  AlertDialogClose as BaseAlertDialogClose,
  AlertDialogContent as BaseAlertDialogContent,
  AlertDialogDescription as BaseAlertDialogDescription,
  AlertDialogTitle as BaseAlertDialogTitle,
  AlertDialogTrigger as BaseAlertDialogTrigger,
} from "@ui-sdk/react/alert-dialog";
import type { ComponentProps } from "react";
import type { ButtonVariant } from "./button.tsx";

export const AlertDialog = BaseAlertDialog;

export function AlertDialogTrigger({
  variant = "secondary",
  className = "",
  ...props
}: Omit<ComponentProps<typeof BaseAlertDialogTrigger>, "className"> & {
  variant?: ButtonVariant;
  className?: string;
}) {
  const variantClasses: Record<ButtonVariant, string> = {
    primary: "bg-primary text-on-primary border-transparent hover:bg-primary-hover",
    secondary: "bg-bg-subtle text-text border-border-strong hover:bg-bg-muted",
    ghost: "bg-transparent text-text-muted border-transparent hover:bg-bg-subtle hover:text-text",
    danger: "bg-danger text-on-danger border-transparent hover:opacity-90",
  };

  return (
    <BaseAlertDialogTrigger
      className={`inline-flex h-9 items-center justify-center gap-2 rounded-md border px-3 text-callout font-medium select-none touch-manipulation transition-colors duration-150 outline-none focus-visible:outline-solid focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary data-disabled:opacity-50 data-disabled:pointer-events-none ${variantClasses[variant]} ${className}`.trim()}
      {...props}
    />
  );
}

export function AlertDialogBackdrop({
  className = "",
  ...props
}: Omit<ComponentProps<typeof BaseAlertDialogBackdrop>, "className"> & { className?: string }) {
  return (
    <BaseAlertDialogBackdrop
      className={`fixed inset-0 bg-scrim transition-opacity duration-150 ease-out data-starting-style:opacity-0 data-ending-style:opacity-0 motion-reduce:transition-opacity ${className}`.trim()}
      {...props}
    />
  );
}

export function AlertDialogContent({
  className = "",
  ...props
}: Omit<ComponentProps<typeof BaseAlertDialogContent>, "className"> & { className?: string }) {
  return (
    <BaseAlertDialogContent
      className={`fixed top-1/2 left-1/2 -translate-x-1/2 -translate-y-1/2 w-[calc(100vw-2rem)] max-w-md rounded-lg border border-border bg-bg-surface p-6 shadow-lg flex flex-col gap-4 transition-[opacity,scale] duration-150 ease-out data-starting-style:opacity-0 data-starting-style:scale-95 data-ending-style:opacity-0 data-ending-style:scale-95 motion-reduce:transition-opacity motion-reduce:data-starting-style:scale-100 motion-reduce:data-ending-style:scale-100 ${className}`.trim()}
      {...props}
    />
  );
}

export function AlertDialogTitle({
  className = "",
  ...props
}: Omit<ComponentProps<typeof BaseAlertDialogTitle>, "className"> & { className?: string }) {
  return (
    <BaseAlertDialogTitle className={`text-title2 text-text ${className}`.trim()} {...props} />
  );
}

export function AlertDialogDescription({
  className = "",
  ...props
}: Omit<ComponentProps<typeof BaseAlertDialogDescription>, "className"> & { className?: string }) {
  return (
    <BaseAlertDialogDescription
      className={`text-body text-text-muted ${className}`.trim()}
      {...props}
    />
  );
}

export function AlertDialogClose({
  variant = "secondary",
  className = "",
  ...props
}: Omit<ComponentProps<typeof BaseAlertDialogClose>, "className"> & {
  variant?: ButtonVariant;
  className?: string;
}) {
  const variantClasses: Record<ButtonVariant, string> = {
    primary: "bg-primary text-on-primary border-transparent hover:bg-primary-hover",
    secondary: "bg-bg-subtle text-text border-border-strong hover:bg-bg-muted",
    ghost: "bg-transparent text-text-muted border-transparent hover:bg-bg-subtle hover:text-text",
    danger: "bg-danger text-on-danger border-transparent hover:opacity-90",
  };

  return (
    <BaseAlertDialogClose
      className={`inline-flex h-10 items-center justify-center rounded-md border px-4 text-callout font-medium select-none touch-manipulation transition-colors duration-150 outline-none focus-visible:outline-solid focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary ${variantClasses[variant]} ${className}`.trim()}
      {...props}
    />
  );
}
