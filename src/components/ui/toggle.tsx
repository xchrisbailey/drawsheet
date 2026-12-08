import {
  Toggle as BaseToggle,
  ToggleGroup as BaseToggleGroup,
  ToggleIcon as BaseToggleIcon,
} from "@ui-sdk/react/toggle";
import type { ComponentProps } from "react";

export function ToggleGroup<T extends string = string>({
  className = "",
  ...props
}: Omit<ComponentProps<typeof BaseToggleGroup<T>>, "className"> & { className?: string }) {
  return (
    <BaseToggleGroup
      className={`inline-flex flex-wrap items-center gap-1 rounded-md border border-border-strong bg-bg-subtle p-1 data-disabled:opacity-50 ${className}`.trim()}
      {...props}
    />
  );
}

export type ToggleTone = "default" | "success" | "warning" | "danger";

const TONE_CLASSES: Record<ToggleTone, string> = {
  default:
    "data-pressed:border-primary data-pressed:bg-primary-subtle data-pressed:text-primary-text",
  success:
    "data-pressed:border-success data-pressed:bg-success-subtle data-pressed:text-success-text",
  warning:
    "data-pressed:border-warning data-pressed:bg-warning-subtle data-pressed:text-warning-text",
  danger: "data-pressed:border-danger data-pressed:bg-danger-subtle data-pressed:text-danger-text",
};

export function Toggle({
  tone = "default",
  className = "",
  ...props
}: Omit<ComponentProps<typeof BaseToggle>, "className"> & {
  tone?: ToggleTone;
  className?: string;
}) {
  return (
    <BaseToggle
      className={`inline-flex h-8 min-w-8 items-center justify-center gap-1.5 rounded-sm border border-transparent px-2.5 text-callout font-medium text-text-muted select-none touch-manipulation transition-colors duration-150 hover:text-text hover:bg-bg-surface ${TONE_CLASSES[tone]} outline-none focus-visible:outline-solid focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary data-disabled:opacity-50 data-disabled:pointer-events-none ${className}`.trim()}
      {...props}
    />
  );
}

export function ToggleIcon({
  className = "",
  ...props
}: Omit<ComponentProps<typeof BaseToggleIcon>, "className"> & { className?: string }) {
  return (
    <BaseToggleIcon
      className={`inline-flex shrink-0 items-center justify-center ${className}`.trim()}
      {...props}
    />
  );
}
