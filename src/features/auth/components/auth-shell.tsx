import { Link } from "@tanstack/react-router";
import type { ReactNode } from "react";
import { BrandMark } from "#/components/brand-mark.tsx";
import { Card } from "#/components/ui/card.tsx";
import { ThemeSwitcher } from "#/components/ui/theme-switcher.tsx";

export function AuthShell({
  title,
  subtitle,
  children,
  footer,
}: {
  title: string;
  subtitle: string;
  children: ReactNode;
  footer?: ReactNode;
}) {
  return (
    <div className="min-h-dvh bg-bg flex flex-col">
      <header className="mx-auto flex w-full max-w-4xl items-center justify-between px-4 py-4 sm:px-6">
        <Link
          to="/sign-in"
          className="inline-flex items-center gap-2.5 text-title3 text-text no-underline outline-none focus-visible:outline-solid focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary rounded-sm"
        >
          <BrandMark />
          <span>Drawsheet</span>
        </Link>
        <ThemeSwitcher />
      </header>

      <main className="flex flex-1 items-center justify-center px-4 pb-12 pt-4 sm:px-6">
        <div className="w-full max-w-sm flex flex-col gap-6">
          <div className="flex flex-col gap-1">
            <h1 className="text-title1 text-text">{title}</h1>
            <p className="text-body text-text-muted">{subtitle}</p>
          </div>

          <Card className="p-6">{children}</Card>

          {footer ? <div className="text-center text-callout text-text-muted">{footer}</div> : null}
        </div>
      </main>
    </div>
  );
}
