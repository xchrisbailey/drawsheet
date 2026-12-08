import {
  SegmentedControl as BaseSegmentedControl,
  SegmentedControlIndicator as BaseSegmentedControlIndicator,
  SegmentedControlItem as BaseSegmentedControlItem,
} from "@ui-sdk/react/segmented-control";
import type { ComponentProps } from "react";

export function SegmentedControl({
  className = "",
  ...props
}: Omit<ComponentProps<typeof BaseSegmentedControl>, "className"> & { className?: string }) {
  return (
    <BaseSegmentedControl
      className={`relative isolate inline-flex w-full max-w-full flex-wrap sm:w-fit sm:flex-nowrap rounded-md border border-border-strong bg-bg-subtle p-1 gap-1 data-disabled:opacity-50 ${className}`.trim()}
      {...props}
    />
  );
}

export function SegmentedControlIndicator({
  className = "",
  ...props
}: Omit<ComponentProps<typeof BaseSegmentedControlIndicator>, "className"> & {
  className?: string;
}) {
  return (
    <BaseSegmentedControlIndicator
      className={`pointer-events-none absolute -z-10 top-(--segmented-control-indicator-top) left-(--segmented-control-indicator-left) h-(--segmented-control-indicator-height) w-(--segmented-control-indicator-width) rounded-sm border border-border bg-bg-surface opacity-0 data-visible:opacity-100 transition-[top,left,width,height,opacity] duration-150 ease-out data-[activation-direction=none]:transition-none motion-reduce:transition-none ${className}`.trim()}
      {...props}
    />
  );
}

export function SegmentedControlItem({
  className = "",
  ...props
}: Omit<ComponentProps<typeof BaseSegmentedControlItem>, "className"> & { className?: string }) {
  return (
    <BaseSegmentedControlItem
      className={`flex-1 sm:flex-initial inline-flex min-w-0 h-8 items-center justify-center whitespace-nowrap rounded-sm px-2.5 sm:px-3 text-callout font-medium text-text-muted select-none touch-manipulation transition-colors duration-150 hover:text-text data-checked:text-text outline-none focus-visible:outline-solid focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary data-disabled:opacity-50 data-disabled:pointer-events-none ${className}`.trim()}
      {...props}
    />
  );
}
