import type { QueryClient } from "@tanstack/react-query";
import {
  createRootRouteWithContext,
  HeadContent,
  Link,
  Outlet,
  Scripts,
} from "@tanstack/react-router";
import type { ReactNode } from "react";
import { Button } from "#/components/ui/button.tsx";
import { AppPreferences, colorSchemeScript } from "#/components/ui/preferences.tsx";
import appCss from "#/styles/app.css?url";

const KATAGAMI_CSS_URL = "https://katagami.kevinliu.studio/fonts/katagami.css";

export const Route = createRootRouteWithContext<{ queryClient: QueryClient }>()({
  head: () => ({
    meta: [
      // oxlint-disable-next-line unicorn/text-encoding-identifier-case -- HTML5 requires utf-8
      { charSet: "utf-8" },
      { name: "viewport", content: "width=device-width, initial-scale=1, viewport-fit=cover" },
      { name: "referrer", content: "no-referrer" },
      { title: "Drawsheet" },
    ],
    links: [
      { rel: "stylesheet", href: KATAGAMI_CSS_URL, referrerPolicy: "no-referrer" },
      { rel: "stylesheet", href: appCss },
    ],
  }),
  shellComponent: RootDocument,
  component: () => <Outlet />,
  notFoundComponent: () => (
    <main className="min-h-dvh bg-bg flex items-center justify-center p-6">
      <div className="max-w-sm w-full flex flex-col items-start gap-3">
        <h1 className="text-title1 text-text">Page not found</h1>
        <p className="text-body text-text-muted">That page does not exist or has moved.</p>
        <Button render={<Link to="/" />} variant="secondary">
          Back home
        </Button>
      </div>
    </main>
  ),
});

function RootDocument({ children }: { children: ReactNode }) {
  return (
    <html lang="en" data-font="katagami" suppressHydrationWarning>
      <head>
        <script dangerouslySetInnerHTML={{ __html: colorSchemeScript }} />
        <HeadContent />
      </head>
      <body className="bg-bg text-text antialiased">
        <AppPreferences>{children}</AppPreferences>
        <Scripts />
      </body>
    </html>
  );
}
