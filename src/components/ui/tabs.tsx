import {
  Tabs as BaseTabs,
  TabsIndicator as BaseTabsIndicator,
  TabsList as BaseTabsList,
  TabsPanel as BaseTabsPanel,
  TabsTab as BaseTabsTab,
} from "@ui-sdk/react/tabs";
import type { ComponentProps } from "react";

export function Tabs({
  className = "",
  ...props
}: Omit<ComponentProps<typeof BaseTabs>, "className"> & { className?: string }) {
  return <BaseTabs className={`flex flex-col gap-4 ${className}`.trim()} {...props} />;
}

export function TabsList({
  className = "",
  ...props
}: Omit<ComponentProps<typeof BaseTabsList>, "className"> & { className?: string }) {
  return (
    <BaseTabsList
      className={`relative flex max-w-full items-center gap-1 overflow-x-auto overflow-y-hidden border-b border-border ${className}`.trim()}
      {...props}
    />
  );
}

export function TabsTab({
  className = "",
  ...props
}: Omit<ComponentProps<typeof BaseTabsTab>, "className"> & { className?: string }) {
  return (
    <BaseTabsTab
      className={`relative shrink-0 whitespace-nowrap inline-flex items-center gap-2 border-b-2 border-transparent px-3 py-2.5 text-callout text-text-muted select-none touch-manipulation transition-colors duration-150 hover:text-text data-selected:text-text data-selected:font-medium data-disabled:opacity-50 data-disabled:pointer-events-none outline-none focus-visible:outline-solid focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary rounded-t-xs ${className}`.trim()}
      {...props}
    />
  );
}

export function TabsIndicator({
  className = "",
  ...props
}: Omit<ComponentProps<typeof BaseTabsIndicator>, "className"> & { className?: string }) {
  return (
    <BaseTabsIndicator
      className={`pointer-events-none absolute bottom-0 left-(--active-tab-left) w-(--active-tab-width) h-0.5 bg-primary opacity-0 data-visible:opacity-100 transition-[left,width,opacity] duration-150 ease-out data-[activation-direction=none]:transition-none motion-reduce:transition-none ${className}`.trim()}
      {...props}
    />
  );
}

export function TabsPanel({
  className = "",
  ...props
}: Omit<ComponentProps<typeof BaseTabsPanel>, "className"> & { className?: string }) {
  return (
    <BaseTabsPanel
      className={`min-w-0 outline-none focus-visible:outline-solid focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary rounded-md ${className}`.trim()}
      {...props}
    />
  );
}
