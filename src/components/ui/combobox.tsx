import {
  Combobox as BaseCombobox,
  ComboboxClear as BaseComboboxClear,
  ComboboxContent as BaseComboboxContent,
  ComboboxEmpty as BaseComboboxEmpty,
  ComboboxInput as BaseComboboxInput,
  ComboboxItem as BaseComboboxItem,
  ComboboxItemIndicator as BaseComboboxItemIndicator,
  ComboboxLabel as BaseComboboxLabel,
  ComboboxList as BaseComboboxList,
  ComboboxTrigger as BaseComboboxTrigger,
} from "@ui-sdk/react/combobox";
import { CheckIcon, ChevronDownIcon, XIcon } from "lucide-react";
import type { ComponentProps, ReactNode } from "react";

export const Combobox = BaseCombobox;
export const ComboboxList = BaseComboboxList;

export function ComboboxLabel({
  className = "",
  ...props
}: Omit<ComponentProps<typeof BaseComboboxLabel>, "className"> & { className?: string }) {
  return (
    <BaseComboboxLabel
      className={`text-callout font-medium text-text mb-1.5 block ${className}`.trim()}
      {...props}
    />
  );
}

export function ComboboxInput({
  className = "",
  ...props
}: Omit<ComponentProps<typeof BaseComboboxInput>, "className"> & { className?: string }) {
  return (
    <BaseComboboxInput
      className={`h-10 w-full rounded-md border border-border-strong bg-bg-surface px-3 text-body text-text placeholder:text-text-subtle outline-none transition-[border-color,box-shadow] duration-150 focus-visible:border-primary focus-visible:outline-solid focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary aria-invalid:border-danger data-disabled:opacity-50 data-disabled:pointer-events-none ${className}`.trim()}
      {...props}
    />
  );
}

export function ComboboxTrigger({
  className = "",
  children,
  ...props
}: Omit<ComponentProps<typeof BaseComboboxTrigger>, "className"> & { className?: string }) {
  return (
    <BaseComboboxTrigger
      className={`inline-flex h-10 w-10 shrink-0 items-center justify-center rounded-md border border-border-strong bg-bg-surface text-text-muted hover:bg-bg-subtle hover:text-text outline-none focus-visible:outline-solid focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary data-disabled:opacity-50 ${className}`.trim()}
      {...props}
    >
      {children ?? <ChevronDownIcon className="h-4 w-4" aria-hidden="true" />}
    </BaseComboboxTrigger>
  );
}

export function ComboboxClear({
  className = "",
  children,
  ...props
}: Omit<ComponentProps<typeof BaseComboboxClear>, "className"> & { className?: string }) {
  return (
    <BaseComboboxClear
      className={`inline-flex h-7 w-7 items-center justify-center rounded-sm text-text-muted hover:bg-bg-subtle hover:text-text outline-none focus-visible:outline-solid focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary ${className}`.trim()}
      {...props}
    >
      {children ?? <XIcon className="h-4 w-4" aria-hidden="true" />}
    </BaseComboboxClear>
  );
}

export function ComboboxContent({
  className = "",
  sideOffset = 6,
  ...props
}: Omit<ComponentProps<typeof BaseComboboxContent>, "className"> & { className?: string }) {
  return (
    <BaseComboboxContent
      sideOffset={sideOffset}
      className={`w-(--anchor-width) min-w-56 max-h-64 overflow-auto rounded-md border border-border bg-bg-surface p-1 shadow-lg origin-(--transform-origin) transition-[opacity,scale] duration-150 ease-out data-starting-style:opacity-0 data-starting-style:scale-95 data-ending-style:opacity-0 data-ending-style:scale-95 motion-reduce:transition-opacity motion-reduce:data-starting-style:scale-100 motion-reduce:data-ending-style:scale-100 ${className}`.trim()}
      {...props}
    />
  );
}

export function ComboboxEmpty({
  className = "",
  ...props
}: Omit<ComponentProps<typeof BaseComboboxEmpty>, "className"> & { className?: string }) {
  return (
    <BaseComboboxEmpty
      className={`px-3 py-2 text-callout text-text-muted ${className}`.trim()}
      {...props}
    />
  );
}

export function ComboboxItem({
  className = "",
  children,
  ...props
}: Omit<ComponentProps<typeof BaseComboboxItem>, "className" | "children"> & {
  className?: string;
  children?: ReactNode;
}) {
  return (
    <BaseComboboxItem
      className={`flex w-full items-center justify-between gap-2 rounded-sm px-2.5 py-2 text-callout text-text select-none outline-none cursor-default data-highlighted:bg-bg-subtle data-selected:text-primary-text data-selected:font-medium data-disabled:opacity-50 data-disabled:pointer-events-none ${className}`.trim()}
      {...props}
    >
      <span className="truncate">{children}</span>
      <BaseComboboxItemIndicator className="inline-flex h-4 w-4 shrink-0 items-center justify-center text-primary-text">
        <CheckIcon className="h-4 w-4" aria-hidden="true" />
      </BaseComboboxItemIndicator>
    </BaseComboboxItem>
  );
}
