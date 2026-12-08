import { createFileRoute, Link, Outlet, redirect, useRouter } from "@tanstack/react-router";
import { ChevronDownIcon, LogOutIcon } from "lucide-react";
import { BrandMark } from "#/components/brand-mark.tsx";
import {
  Menu,
  MenuContent,
  MenuGroup,
  MenuGroupLabel,
  MenuItem,
  MenuItemIcon,
  MenuSeparator,
  MenuTrigger,
} from "#/components/ui/menu.tsx";
import { ThemeSwitcher } from "#/components/ui/theme-switcher.tsx";
import { getSessionOrganizerFn, signOutOrganizerFn } from "#/features/auth/auth.functions.ts";

export const Route = createFileRoute("/_organizer")({
  beforeLoad: async () => {
    const organizer = await getSessionOrganizerFn();
    if (!organizer) {
      redirect({ to: "/sign-in", throw: true });
      throw new Error("Redirect to sign-in");
    }
    return { organizer };
  },
  component: OrganizerShell,
});

function OrganizerShell() {
  const { organizer } = Route.useRouteContext();
  const router = useRouter();

  async function handleSignOut() {
    await signOutOrganizerFn();
    router.options.context.queryClient.clear();
    await router.invalidate();
    await router.navigate({ to: "/sign-in" });
  }

  return (
    <div className="min-h-dvh bg-bg flex flex-col">
      <header className="border-b border-border bg-bg-surface">
        <div className="mx-auto flex w-full max-w-5xl items-center justify-between gap-3 px-4 py-3 sm:px-6">
          <Link
            to="/"
            className="inline-flex items-center gap-2.5 text-title3 text-text no-underline outline-none focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary rounded-sm"
          >
            <BrandMark />
            <span>Drawsheet</span>
          </Link>

          <div className="flex items-center gap-2">
            <ThemeSwitcher />

            <Menu>
              <MenuTrigger aria-label={`Organizer menu for ${organizer.name}`}>
                <span className="inline-flex h-6 w-6 items-center justify-center rounded-full bg-primary-subtle text-caption font-semibold text-primary-text">
                  {initialOf(organizer.name)}
                </span>
                <span className="hidden max-w-36 truncate sm:inline">{organizer.name}</span>
                <ChevronDownIcon className="h-4 w-4 text-text-muted" aria-hidden="true" />
              </MenuTrigger>
              <MenuContent align="end" className="w-56">
                <MenuGroup>
                  <MenuGroupLabel className="truncate">{organizer.email}</MenuGroupLabel>
                </MenuGroup>
                <MenuSeparator />
                <MenuItem value="sign-out" onSelect={handleSignOut}>
                  <MenuItemIcon>
                    <LogOutIcon className="h-4 w-4" aria-hidden="true" />
                  </MenuItemIcon>
                  Sign out
                </MenuItem>
              </MenuContent>
            </Menu>
          </div>
        </div>
      </header>

      <main className="mx-auto w-full max-w-5xl flex-1 px-4 py-6 sm:px-6 sm:py-8">
        <Outlet />
      </main>
    </div>
  );
}

function initialOf(name: string): string {
  return name.trim().charAt(0).toUpperCase() || "O";
}
