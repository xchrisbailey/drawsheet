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

const VARIANT_CLASSES: Record<ButtonVariant, string> = {
  primary: "bg-primary text-on-primary border-transparent hover:bg-primary-hover",
  secondary: "bg-bg-subtle text-text border-border-strong hover:bg-bg-muted",
  ghost: "bg-transparent text-text-muted border-transparent hover:bg-bg-subtle hover:text-text",
  danger: "bg-danger text-on-danger border-transparent hover:opacity-90",
};

const SIZE_CLASSES: Record<ButtonSize, string> = {
  sm: "h-8 px-3 text-callout gap-1.5",
  md: "h-10 px-4 text-body gap-2",
  lg: "h-11 px-5 text-body gap-2",
  icon: "h-8 w-8 p-0",
};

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
  return (
    <BaseDialogTrigger
      className={`inline-flex items-center justify-center rounded-md border font-medium select-none touch-manipulation transition-colors duration-150 outline-none focus-visible:outline-solid focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary data-disabled:opacity-50 data-disabled:pointer-events-none ${VARIANT_CLASSES[variant]} ${SIZE_CLASSES[size]} ${className}`.trim()}
      {...props}
    />
  );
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
  return (
    <BaseDialogClose
      className={`inline-flex items-center justify-center rounded-md border font-medium select-none touch-manipulation transition-colors duration-150 outline-none focus-visible:outline-solid focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary data-disabled:opacity-50 data-disabled:pointer-events-none ${VARIANT_CLASSES[variant]} ${SIZE_CLASSES[size]} ${className}`.trim()}
      {...props}
    />
  );
}
