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

export function Toggle({
  className = "",
  ...props
}: Omit<ComponentProps<typeof BaseToggle>, "className"> & { className?: string }) {
  return (
    <BaseToggle
      className={`inline-flex h-8 min-w-8 items-center justify-center gap-1.5 rounded-sm border border-transparent px-2.5 text-callout font-medium text-text-muted select-none touch-manipulation transition-colors duration-150 hover:text-text hover:bg-bg-surface data-pressed:border-primary data-pressed:bg-primary-subtle data-pressed:text-primary-text outline-none focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary data-disabled:opacity-50 data-disabled:pointer-events-none ${className}`.trim()}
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
