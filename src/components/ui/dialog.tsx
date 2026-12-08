import {
  Dialog as BaseDialog,
  DialogBackdrop as BaseDialogBackdrop,
  DialogClose as BaseDialogClose,
  DialogContent as BaseDialogContent,
  DialogDescription as BaseDialogDescription,
  DialogTitle as BaseDialogTitle,
  DialogTrigger as BaseDialogTrigger,
} from "@ui-sdk/react/dialog";
import type { ComponentProps } from "react";
import type { ButtonSize, ButtonVariant } from "./button.tsx";
import { buttonVariants } from "./button.tsx";

export const Dialog = BaseDialog;

export function DialogTrigger({
  variant = "secondary",
  size = "md",
  className = "",
  ...props
}: Omit<ComponentProps<typeof BaseDialogTrigger>, "className"> & {
  variant?: ButtonVariant;
  size?: ButtonSize;
  className?: string;
}) {
  return <BaseDialogTrigger className={buttonVariants(variant, size, className)} {...props} />;
}

export function DialogBackdrop({
  className = "",
  ...props
}: Omit<ComponentProps<typeof BaseDialogBackdrop>, "className"> & { className?: string }) {
  return (
    <BaseDialogBackdrop
      className={`fixed inset-0 bg-scrim transition-opacity duration-150 ease-out data-starting-style:opacity-0 data-ending-style:opacity-0 motion-reduce:transition-opacity ${className}`.trim()}
      {...props}
    />
  );
}

export function DialogContent({
  className = "",
  ...props
}: Omit<ComponentProps<typeof BaseDialogContent>, "className"> & { className?: string }) {
  return (
    <BaseDialogContent
      className={`fixed top-1/2 left-1/2 -translate-x-1/2 -translate-y-1/2 w-[calc(100vw-2rem)] max-w-lg max-h-[calc(100dvh-2rem)] overflow-y-auto rounded-lg border border-border bg-bg-surface p-6 shadow-lg flex flex-col gap-4 transition-[opacity,scale] duration-150 ease-out data-starting-style:opacity-0 data-starting-style:scale-95 data-ending-style:opacity-0 data-ending-style:scale-95 motion-reduce:transition-opacity motion-reduce:data-starting-style:scale-100 motion-reduce:data-ending-style:scale-100 ${className}`.trim()}
      {...props}
    />
  );
}

export function DialogTitle({
  className = "",
  ...props
}: Omit<ComponentProps<typeof BaseDialogTitle>, "className"> & { className?: string }) {
  return <BaseDialogTitle className={`text-title2 text-text ${className}`.trim()} {...props} />;
}

export function DialogDescription({
  className = "",
  ...props
}: Omit<ComponentProps<typeof BaseDialogDescription>, "className"> & { className?: string }) {
  return (
    <BaseDialogDescription
      className={`text-callout text-text-muted ${className}`.trim()}
      {...props}
    />
  );
}

export function DialogClose({
  variant = "secondary",
  size = "md",
  className = "",
  ...props
}: Omit<ComponentProps<typeof BaseDialogClose>, "className"> & {
  variant?: ButtonVariant;
  size?: ButtonSize;
  className?: string;
}) {
  return <BaseDialogClose className={buttonVariants(variant, size, className)} {...props} />;
}
