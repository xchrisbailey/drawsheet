import { Button as BaseButton } from "@ui-sdk/react/button";
import type { ComponentProps } from "react";

export type ButtonVariant = "primary" | "secondary" | "ghost" | "danger";
export type ButtonSize = "sm" | "md" | "lg" | "icon";

export const BUTTON_VARIANT_CLASSES: Record<ButtonVariant, string> = {
  primary:
    "bg-primary text-on-primary border border-transparent hover:bg-primary-hover active:scale-[0.98] motion-reduce:active:scale-100",
  secondary:
    "bg-bg-subtle text-text border border-border-strong hover:bg-bg-muted active:scale-[0.98] motion-reduce:active:scale-100",
  ghost:
    "bg-transparent text-text-muted border border-transparent hover:bg-bg-subtle hover:text-text active:scale-[0.98] motion-reduce:active:scale-100",
  danger:
    "bg-danger text-on-danger border border-transparent hover:opacity-90 active:scale-[0.98] motion-reduce:active:scale-100",
};

export const BUTTON_SIZE_CLASSES: Record<ButtonSize, string> = {
  sm: "h-8 px-3 text-callout gap-1.5",
  md: "h-10 px-4 text-body gap-2",
  lg: "h-11 px-5 text-body gap-2",
  icon: "h-10 w-10 p-0",
};

const BASE_CLASSES =
  "inline-flex items-center justify-center rounded-md font-medium select-none touch-manipulation transition-[background-color,border-color,color,transform,opacity] duration-150 ease-out outline-none focus-visible:outline-solid focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary data-disabled:opacity-50 data-disabled:pointer-events-none data-pending:opacity-80 data-pending:cursor-wait";

export function buttonVariants(
  variant: ButtonVariant = "primary",
  size: ButtonSize = "md",
  className = "",
): string {
  return `${BASE_CLASSES} ${BUTTON_VARIANT_CLASSES[variant]} ${BUTTON_SIZE_CLASSES[size]} ${className}`.trim();
}

export type ButtonProps = Omit<ComponentProps<typeof BaseButton>, "className"> & {
  variant?: ButtonVariant;
  size?: ButtonSize;
  className?: string;
};

export function Button({
  variant = "primary",
  size = "md",
  className = "",
  ...props
}: ButtonProps) {
  return <BaseButton className={buttonVariants(variant, size, className)} {...props} />;
}
