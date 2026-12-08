import {
  Select as BaseSelect,
  SelectContent as BaseSelectContent,
  SelectGroup as BaseSelectGroup,
  SelectGroupLabel as BaseSelectGroupLabel,
  SelectItem as BaseSelectItem,
  SelectItemIndicator as BaseSelectItemIndicator,
  SelectLabel as BaseSelectLabel,
  SelectSeparator as BaseSelectSeparator,
  SelectTrigger as BaseSelectTrigger,
  SelectValue as BaseSelectValue,
} from "@ui-sdk/react/select";
import { CheckIcon, ChevronDownIcon } from "lucide-react";
import type { ComponentProps, ReactNode } from "react";

export const Select = BaseSelect;
export const SelectGroup = BaseSelectGroup;

export function SelectLabel({
  className = "",
  ...props
}: Omit<ComponentProps<typeof BaseSelectLabel>, "className"> & { className?: string }) {
  return (
    <BaseSelectLabel
      className={`text-callout font-medium text-text mb-1.5 block ${className}`.trim()}
      {...props}
    />
  );
}

export function SelectTrigger({
  className = "",
  children,
  ...props
}: Omit<ComponentProps<typeof BaseSelectTrigger>, "className" | "children"> & {
  className?: string;
  children?: ReactNode;
}) {
  return (
    <BaseSelectTrigger
      className={`flex h-10 w-full min-w-0 items-center justify-between gap-2 rounded-md border border-border-strong bg-bg-surface px-3 text-body text-text select-none touch-manipulation transition-[border-color,background-color] duration-150 hover:bg-bg-subtle data-open:border-primary outline-none focus-visible:outline-solid focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary data-disabled:opacity-50 data-disabled:pointer-events-none aria-invalid:border-danger ${className}`.trim()}
      {...props}
    >
      {children}
      <ChevronDownIcon className="h-4 w-4 shrink-0 text-text-muted" aria-hidden="true" />
    </BaseSelectTrigger>
  );
}

export function SelectValue({
  className = "",
  ...props
}: Omit<ComponentProps<typeof BaseSelectValue>, "className"> & { className?: string }) {
  return (
    <BaseSelectValue
      className={`min-w-0 truncate data-placeholder:text-text-subtle ${className}`.trim()}
      {...props}
    />
  );
}

export function SelectContent({
  className = "",
  sideOffset = 6,
  ...props
}: Omit<ComponentProps<typeof BaseSelectContent>, "className"> & { className?: string }) {
  return (
    <BaseSelectContent
      sideOffset={sideOffset}
      className={`w-(--anchor-width) min-w-44 max-h-(--available-height) overflow-auto rounded-md border border-border bg-bg-surface p-1 shadow-lg origin-(--transform-origin) transition-[opacity,scale] duration-150 ease-out data-starting-style:opacity-0 data-starting-style:scale-95 data-ending-style:opacity-0 data-ending-style:scale-95 motion-reduce:transition-opacity motion-reduce:data-starting-style:scale-100 motion-reduce:data-ending-style:scale-100 ${className}`.trim()}
      {...props}
    />
  );
}

export function SelectItem({
  className = "",
  children,
  ...props
}: Omit<ComponentProps<typeof BaseSelectItem>, "className" | "children"> & {
  className?: string;
  children?: ReactNode;
}) {
  return (
    <BaseSelectItem
      className={`flex w-full items-center justify-between gap-2 rounded-sm px-2.5 py-2 text-callout text-text select-none outline-none cursor-default data-highlighted:bg-bg-subtle data-selected:text-primary-text data-selected:font-medium data-disabled:opacity-50 data-disabled:pointer-events-none ${className}`.trim()}
      {...props}
    >
      <span className="truncate">{children}</span>
      <BaseSelectItemIndicator className="inline-flex h-4 w-4 shrink-0 items-center justify-center text-primary-text">
        <CheckIcon className="h-4 w-4" aria-hidden="true" />
      </BaseSelectItemIndicator>
    </BaseSelectItem>
  );
}

export function SelectGroupLabel({
  className = "",
  ...props
}: Omit<ComponentProps<typeof BaseSelectGroupLabel>, "className"> & { className?: string }) {
  return (
    <BaseSelectGroupLabel
      className={`px-2.5 py-1.5 text-caption font-medium text-text-muted ${className}`.trim()}
      {...props}
    />
  );
}

export function SelectSeparator({
  className = "",
  ...props
}: Omit<ComponentProps<typeof BaseSelectSeparator>, "className"> & { className?: string }) {
  return <BaseSelectSeparator className={`my-1 h-px bg-border ${className}`.trim()} {...props} />;
}

export const SelectItemIndicator = BaseSelectItemIndicator;
