import type { ComponentProps } from "react";

export function Card({ className = "", ...props }: ComponentProps<"section">) {
  return (
    <section
      className={`rounded-md border border-border bg-bg-surface p-6 ${className}`.trim()}
      {...props}
    />
  );
}
