import {
  Checkbox as BaseCheckbox,
  CheckboxGroup as BaseCheckboxGroup,
  CheckboxIndicator as BaseCheckboxIndicator,
} from "@ui-sdk/react/checkbox";
import { CheckIcon } from "lucide-react";
import type { ComponentProps, ReactNode } from "react";

export const CheckboxGroup = BaseCheckboxGroup;

export function Checkbox({
  className = "",
  ...props
}: Omit<ComponentProps<typeof BaseCheckbox>, "className"> & { className?: string }) {
  return (
    <BaseCheckbox
      className={`inline-flex h-5 w-5 shrink-0 items-center justify-center rounded-xs border border-border-strong bg-bg-surface text-on-primary select-none touch-manipulation transition-colors duration-150 data-checked:border-primary data-checked:bg-primary data-indeterminate:border-primary data-indeterminate:bg-primary data-disabled:opacity-50 data-disabled:pointer-events-none outline-none focus-visible:outline-solid focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary ${className}`.trim()}
      {...props}
    />
  );
}

export function CheckboxIndicator({
  className = "",
  children,
  ...props
}: Omit<ComponentProps<typeof BaseCheckboxIndicator>, "className" | "children"> & {
  className?: string;
  children?: ReactNode;
}) {
  return (
    <BaseCheckboxIndicator
      className={`inline-flex items-center justify-center transition-[opacity,scale] duration-150 ease-out data-starting-style:opacity-0 data-starting-style:scale-90 data-ending-style:opacity-0 data-ending-style:scale-90 motion-reduce:transition-opacity motion-reduce:data-starting-style:scale-100 motion-reduce:data-ending-style:scale-100 ${className}`.trim()}
      {...props}
    >
      {children ?? <CheckIcon className="h-3.5 w-3.5 stroke-[2.5]" aria-hidden="true" />}
    </BaseCheckboxIndicator>
  );
}
