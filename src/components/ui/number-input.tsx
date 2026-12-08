import {
  NumberInput as BaseNumberInput,
  NumberInputControl as BaseNumberInputControl,
  NumberInputDecrement as BaseNumberInputDecrement,
  NumberInputGroup as BaseNumberInputGroup,
  NumberInputIncrement as BaseNumberInputIncrement,
} from "@ui-sdk/react/number-input";
import { MinusIcon, PlusIcon } from "lucide-react";
import type { ComponentProps } from "react";

export const NumberInput = BaseNumberInput;

export function NumberInputGroup({
  className = "",
  ...props
}: Omit<ComponentProps<typeof BaseNumberInputGroup>, "className"> & { className?: string }) {
  return (
    <BaseNumberInputGroup
      className={`inline-flex h-10 w-full items-center rounded-md border border-border-strong bg-bg-surface text-body text-text has-[input:focus-visible]:border-primary has-[input:focus-visible]:outline-2 has-[input:focus-visible]:outline-offset-2 has-[input:focus-visible]:outline-primary has-[input[aria-invalid=true]]:border-danger data-disabled:opacity-50 ${className}`.trim()}
      {...props}
    />
  );
}

export function NumberInputControl({
  className = "",
  ...props
}: Omit<ComponentProps<typeof BaseNumberInputControl>, "className"> & { className?: string }) {
  return (
    <BaseNumberInputControl
      className={`h-full w-full min-w-0 bg-transparent px-3 text-center font-mono tabular-nums text-body text-text outline-none placeholder:text-text-subtle ${className}`.trim()}
      {...props}
    />
  );
}

export function NumberInputDecrement({
  className = "",
  children,
  ...props
}: Omit<ComponentProps<typeof BaseNumberInputDecrement>, "className"> & { className?: string }) {
  return (
    <BaseNumberInputDecrement
      className={`inline-flex h-full w-10 shrink-0 items-center justify-center border-r border-border text-text-muted hover:bg-bg-subtle hover:text-text outline-none focus-visible:outline-solid focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary data-disabled:opacity-40 data-disabled:pointer-events-none ${className}`.trim()}
      {...props}
    >
      {children ?? <MinusIcon className="h-4 w-4" aria-hidden="true" />}
    </BaseNumberInputDecrement>
  );
}

export function NumberInputIncrement({
  className = "",
  children,
  ...props
}: Omit<ComponentProps<typeof BaseNumberInputIncrement>, "className"> & { className?: string }) {
  return (
    <BaseNumberInputIncrement
      className={`inline-flex h-full w-10 shrink-0 items-center justify-center border-l border-border text-text-muted hover:bg-bg-subtle hover:text-text outline-none focus-visible:outline-solid focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary data-disabled:opacity-40 data-disabled:pointer-events-none ${className}`.trim()}
      {...props}
    >
      {children ?? <PlusIcon className="h-4 w-4" aria-hidden="true" />}
    </BaseNumberInputIncrement>
  );
}
