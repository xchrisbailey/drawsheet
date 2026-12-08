import {
  PasswordInput as BasePasswordInput,
  PasswordInputControl as BasePasswordInputControl,
  PasswordInputToggle as BasePasswordInputToggle,
} from "@ui-sdk/react/password-input";
import { EyeIcon, EyeOffIcon } from "lucide-react";
import type { ComponentProps } from "react";

export type PasswordInputProps = Omit<
  ComponentProps<typeof BasePasswordInput>,
  "children" | "className"
> & {
  id?: string;
  placeholder?: string;
  className?: string;
};

export function PasswordInput({ id, placeholder, className = "", ...props }: PasswordInputProps) {
  return (
    <BasePasswordInput
      className={`flex h-10 w-full items-center rounded-md border border-border-strong bg-bg-surface pr-1 text-body text-text focus-within:border-primary focus-within:outline-2 focus-within:outline-offset-2 focus-within:outline-primary has-[input[aria-invalid=true]]:border-danger data-disabled:opacity-50 data-disabled:pointer-events-none ${className}`.trim()}
      {...props}
    >
      <BasePasswordInputControl
        id={id}
        placeholder={placeholder}
        className="h-full min-w-0 flex-1 rounded-md bg-transparent px-3 text-body text-text placeholder:text-text-subtle outline-none"
      />
      <BasePasswordInputToggle
        aria-label="Show password"
        className="inline-flex h-8 w-8 shrink-0 items-center justify-center rounded-sm text-text-muted select-none touch-manipulation hover:bg-bg-subtle hover:text-text outline-none focus-visible:outline-solid focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary"
      >
        {(state) =>
          state.visible ? (
            <EyeOffIcon className="h-4 w-4" aria-hidden="true" />
          ) : (
            <EyeIcon className="h-4 w-4" aria-hidden="true" />
          )
        }
      </BasePasswordInputToggle>
    </BasePasswordInput>
  );
}
