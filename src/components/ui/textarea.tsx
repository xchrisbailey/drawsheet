import { Textarea as BaseTextarea } from "@ui-sdk/react/textarea";
import type { ComponentProps } from "react";

const TEXTAREA_CLASSES =
  "min-h-24 w-full rounded-md border border-border-strong bg-bg-surface px-3 py-2 text-body text-text placeholder:text-text-subtle outline-none transition-[border-color,box-shadow] duration-150 focus-visible:border-primary focus-visible:outline-solid focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary aria-invalid:border-danger data-disabled:opacity-50 data-disabled:pointer-events-none data-readonly:bg-bg-subtle";

export type TextareaProps = Omit<ComponentProps<typeof BaseTextarea>, "className"> & {
  className?: string;
};

export function Textarea({ className = "", ...props }: TextareaProps) {
  return <BaseTextarea className={`${TEXTAREA_CLASSES} ${className}`.trim()} {...props} />;
}
