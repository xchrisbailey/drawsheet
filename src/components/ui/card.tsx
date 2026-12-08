import type { ComponentProps } from "react";

export function Card({ className = "", ...props }: ComponentProps<"section">) {
  return (
    <section
      className={`min-w-0 rounded-md border border-border bg-bg-surface p-6 ${className}`.trim()}
      {...props}
    />
  );
}
