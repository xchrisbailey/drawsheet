import {
  Radio as BaseRadio,
  RadioGroup as BaseRadioGroup,
  RadioIndicator as BaseRadioIndicator,
} from "@ui-sdk/react/radio";
import type { ComponentProps } from "react";

export function RadioGroup({
  className = "",
  ...props
}: Omit<ComponentProps<typeof BaseRadioGroup>, "className"> & { className?: string }) {
  return <BaseRadioGroup className={`flex flex-col gap-2 ${className}`.trim()} {...props} />;
}

export function Radio({
  className = "",
  ...props
}: Omit<ComponentProps<typeof BaseRadio>, "className"> & { className?: string }) {
  return (
    <BaseRadio
      className={`inline-flex h-5 w-5 shrink-0 items-center justify-center rounded-full border border-border-strong bg-bg-surface select-none touch-manipulation transition-colors duration-150 data-checked:border-primary data-checked:bg-primary data-disabled:opacity-50 data-disabled:pointer-events-none outline-none focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary ${className}`.trim()}
      {...props}
    />
  );
}

export function RadioIndicator({
  className = "",
  ...props
}: Omit<ComponentProps<typeof BaseRadioIndicator>, "className"> & { className?: string }) {
  return (
    <BaseRadioIndicator
      className={`h-2 w-2 rounded-full bg-on-primary transition-[opacity,scale] duration-150 data-starting-style:opacity-0 data-starting-style:scale-50 data-ending-style:opacity-0 data-ending-style:scale-50 motion-reduce:transition-none ${className}`.trim()}
      {...props}
    />
  );
}
