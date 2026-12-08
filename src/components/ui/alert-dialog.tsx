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
import type { ButtonSize, ButtonVariant } from "./button.tsx";
import { buttonVariants } from "./button.tsx";

export const AlertDialog = BaseAlertDialog;

export function AlertDialogTrigger({
  variant = "secondary",
  size = "sm",
  className = "",
  ...props
}: Omit<ComponentProps<typeof BaseAlertDialogTrigger>, "className"> & {
  variant?: ButtonVariant;
  size?: ButtonSize;
  className?: string;
}) {
  return <BaseAlertDialogTrigger className={buttonVariants(variant, size, className)} {...props} />;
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
  size = "md",
  className = "",
  ...props
}: Omit<ComponentProps<typeof BaseAlertDialogClose>, "className"> & {
  variant?: ButtonVariant;
  size?: ButtonSize;
  className?: string;
}) {
  return <BaseAlertDialogClose className={buttonVariants(variant, size, className)} {...props} />;
}
