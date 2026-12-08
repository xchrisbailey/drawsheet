import {
  Input as BaseInput,
  InputClear as BaseInputClear,
  InputGroup as BaseInputGroup,
} from "@ui-sdk/react/input";
import type { ComponentProps } from "react";

const INPUT_CLASSES =
  "h-10 w-full rounded-md border border-border-strong bg-bg-surface px-3 text-body text-text placeholder:text-text-subtle outline-none transition-[border-color,box-shadow] duration-150 focus-visible:border-primary focus-visible:outline-solid focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary aria-invalid:border-danger data-disabled:opacity-50 data-disabled:pointer-events-none data-readonly:bg-bg-subtle";

export type InputProps = Omit<ComponentProps<typeof BaseInput>, "className"> & {
  className?: string;
};

export function Input({ className = "", ...props }: InputProps) {
  return <BaseInput className={`${INPUT_CLASSES} ${className}`.trim()} {...props} />;
}

export type InputGroupProps = Omit<ComponentProps<typeof BaseInputGroup>, "className"> & {
  className?: string;
};

export function InputGroup({ className = "", ...props }: InputGroupProps) {
  return (
    <BaseInputGroup
      className={`flex items-center gap-2 rounded-md border border-border-strong bg-bg-surface px-3 text-body text-text has-[input:focus-visible]:border-primary has-[input:focus-visible]:outline-2 has-[input:focus-visible]:outline-offset-2 has-[input:focus-visible]:outline-primary has-[input[aria-invalid=true]]:border-danger data-disabled:opacity-50 ${className}`.trim()}
      {...props}
    />
  );
}

export type InputClearProps = Omit<ComponentProps<typeof BaseInputClear>, "className"> & {
  className?: string;
};

export function InputClear({ className = "", ...props }: InputClearProps) {
  return (
    <BaseInputClear
      className={`inline-flex h-7 w-7 items-center justify-center rounded-sm text-text-muted hover:bg-bg-subtle hover:text-text outline-none focus-visible:outline-solid focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary ${className}`.trim()}
      {...props}
    />
  );
}
