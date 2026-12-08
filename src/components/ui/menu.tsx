import {
  Menu as BaseMenu,
  MenuContent as BaseMenuContent,
  MenuGroup as BaseMenuGroup,
  MenuGroupLabel as BaseMenuGroupLabel,
  MenuItem as BaseMenuItem,
  MenuItemIcon as BaseMenuItemIcon,
  MenuItemIndicator as BaseMenuItemIndicator,
  MenuRadioGroup as BaseMenuRadioGroup,
  MenuRadioItem as BaseMenuRadioItem,
  MenuSeparator as BaseMenuSeparator,
  MenuTrigger as BaseMenuTrigger,
} from "@ui-sdk/react/menu";
import type { ComponentProps } from "react";

export const Menu = BaseMenu;
export const MenuGroup = BaseMenuGroup;
export const MenuRadioGroup = BaseMenuRadioGroup;

export function MenuTrigger({
  className = "",
  ...props
}: Omit<ComponentProps<typeof BaseMenuTrigger>, "className"> & { className?: string }) {
  return (
    <BaseMenuTrigger
      className={`inline-flex h-9 items-center justify-center gap-2 rounded-md border border-border-strong bg-bg-surface px-3 text-callout font-medium text-text select-none touch-manipulation transition-colors duration-150 hover:bg-bg-subtle data-open:border-primary outline-none focus-visible:outline-solid focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary data-disabled:opacity-50 ${className}`.trim()}
      {...props}
    />
  );
}

export function MenuContent({
  className = "",
  sideOffset = 6,
  ...props
}: Omit<ComponentProps<typeof BaseMenuContent>, "className"> & { className?: string }) {
  return (
    <BaseMenuContent
      sideOffset={sideOffset}
      className={`min-w-44 max-h-(--available-height) overflow-auto rounded-md border border-border bg-bg-surface p-1 shadow-lg origin-(--transform-origin) transition-[opacity,scale] duration-150 ease-out data-starting-style:opacity-0 data-starting-style:scale-95 data-ending-style:opacity-0 data-ending-style:scale-95 motion-reduce:transition-opacity motion-reduce:data-starting-style:scale-100 motion-reduce:data-ending-style:scale-100 ${className}`.trim()}
      {...props}
    />
  );
}

const ITEM_CLASSES =
  "flex w-full items-center gap-2 rounded-sm px-2.5 py-2 text-callout text-text select-none outline-none cursor-default data-highlighted:bg-bg-subtle data-disabled:opacity-50 data-disabled:pointer-events-none";

export function MenuItem({
  className = "",
  destructive,
  ...props
}: Omit<ComponentProps<typeof BaseMenuItem>, "className"> & { className?: string }) {
  return (
    <BaseMenuItem
      destructive={destructive}
      className={`${ITEM_CLASSES} ${destructive ? "text-danger-text" : ""} ${className}`.trim()}
      {...props}
    />
  );
}

export function MenuRadioItem({
  className = "",
  ...props
}: Omit<ComponentProps<typeof BaseMenuRadioItem>, "className"> & { className?: string }) {
  return <BaseMenuRadioItem className={`${ITEM_CLASSES} ${className}`.trim()} {...props} />;
}

export function MenuItemIcon({
  className = "",
  ...props
}: Omit<ComponentProps<typeof BaseMenuItemIcon>, "className"> & { className?: string }) {
  return (
    <BaseMenuItemIcon
      className={`inline-flex h-4 w-4 shrink-0 items-center justify-center text-text-muted ${className}`.trim()}
      {...props}
    />
  );
}

export function MenuItemIndicator({
  className = "",
  ...props
}: Omit<ComponentProps<typeof BaseMenuItemIndicator>, "className"> & { className?: string }) {
  return (
    <BaseMenuItemIndicator
      className={`ms-auto inline-flex h-4 w-4 items-center justify-center text-primary-text ${className}`.trim()}
      {...props}
    />
  );
}

export function MenuGroupLabel({
  className = "",
  ...props
}: Omit<ComponentProps<typeof BaseMenuGroupLabel>, "className"> & { className?: string }) {
  return (
    <BaseMenuGroupLabel
      className={`px-2.5 py-1.5 text-caption font-medium text-text-muted ${className}`.trim()}
      {...props}
    />
  );
}

export function MenuSeparator({
  className = "",
  ...props
}: Omit<ComponentProps<typeof BaseMenuSeparator>, "className"> & { className?: string }) {
  return <BaseMenuSeparator className={`my-1 h-px bg-border ${className}`.trim()} {...props} />;
}
