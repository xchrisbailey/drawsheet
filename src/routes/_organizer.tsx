import { useSuspenseQuery } from "@tanstack/react-query";
import {
  createFileRoute,
  Link,
  Outlet,
  redirect,
  useParams,
  useRouter,
} from "@tanstack/react-router";
import { ChevronDownIcon, LogOutIcon, PlusIcon } from "lucide-react";
import { BrandMark } from "#/components/brand-mark.tsx";
import { Button } from "#/components/ui/button.tsx";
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
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "#/components/ui/select.tsx";
import { ThemeSwitcher } from "#/components/ui/theme-switcher.tsx";
import { getSessionAccountFn, signOutAccountFn } from "#/features/auth/auth.functions.ts";
import { leaguesQueryOptions } from "#/features/leagues/leagues.queries.ts";

export const Route = createFileRoute("/_organizer")({
  beforeLoad: async () => {
    const account = await getSessionAccountFn();
    if (!account) {
      redirect({ to: "/sign-in", throw: true });
      throw new Error("Redirect to sign-in");
    }
    if (!account.isOrganizer) {
      redirect({ to: "/play", throw: true });
      throw new Error("Redirect to player home");
    }
    const organizer = { id: account.id, name: account.name, email: account.email };
    return { organizer, account };
  },
  loader: ({ context }) => context.queryClient.ensureQueryData(leaguesQueryOptions()),
  component: OrganizerShell,
});

function OrganizerShell() {
  const { organizer, account } = Route.useRouteContext();
  const { data: leagues } = useSuspenseQuery(leaguesQueryOptions());
  const params = useParams({ strict: false });
  const router = useRouter();

  const activeLeagueId =
    "leagueId" in params && typeof params.leagueId === "string" ? params.leagueId : null;

  const leagueItems = leagues.map((l) => ({ value: l.id, label: l.name }));

  async function handleSignOut() {
    await signOutAccountFn();
    router.options.context.queryClient.clear();
    await router.invalidate();
    await router.navigate({ to: "/sign-in" });
  }

  return (
    <div className="min-h-dvh bg-bg flex flex-col">
      <header className="border-b border-border bg-bg-surface">
        <div className="mx-auto flex w-full max-w-5xl flex-wrap items-center justify-between gap-3 px-4 py-3 sm:flex-nowrap sm:px-6">
          <div className="flex min-w-0 flex-1 items-center gap-3">
            <Link
              to="/"
              className="inline-flex shrink-0 items-center gap-2.5 text-title3 text-text no-underline outline-none focus-visible:outline-solid focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary rounded-sm"
            >
              <BrandMark />
              <span className="hidden sm:inline">Drawsheet</span>
            </Link>

            {leagues.length > 0 ? (
              <div className="flex min-w-0 flex-1 items-center gap-2 sm:max-w-xs">
                <span className="text-border-strong select-none" aria-hidden="true">
                  /
                </span>
                <Select
                  items={leagueItems}
                  value={activeLeagueId}
                  placeholder="Switch League…"
                  onValueChange={(nextLeagueId) => {
                    if (typeof nextLeagueId === "string" && nextLeagueId !== activeLeagueId) {
                      void router.navigate({
                        to: "/leagues/$leagueId",
                        params: { leagueId: nextLeagueId },
                      });
                    }
                  }}
                >
                  <SelectTrigger
                    aria-label="Switch League"
                    className="h-9 min-w-0 flex-1 text-callout"
                  >
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    {leagues.map((l) => (
                      <SelectItem key={l.id} value={l.id}>
                        {l.name}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>
            ) : null}
          </div>

          <div className="flex shrink-0 items-center gap-2">
            <Button
              render={<Link to="/leagues/new" />}
              variant="ghost"
              size="sm"
              aria-label="New League"
            >
              <PlusIcon className="h-4 w-4" aria-hidden="true" />
              <span className="hidden md:inline">New League</span>
            </Button>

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
                <MenuItem value="all-leagues" render={<Link to="/" />}>
                  All Leagues
                </MenuItem>
                <MenuItem value="new-league" render={<Link to="/leagues/new" />}>
                  Create League
                </MenuItem>
                <MenuItem value="player-account" render={<Link to="/play" />}>
                  {account.isPlayer ? "Player home" : "Activate player profile"}
                </MenuItem>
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
  const trimmed = name.trim();
  if (!trimmed) {
    return "O";
  }
  if (typeof Intl !== "undefined" && typeof Intl.Segmenter === "function") {
    const segmenter = new Intl.Segmenter(undefined, { granularity: "grapheme" });
    const first = segmenter.segment(trimmed)[Symbol.iterator]().next().value?.segment;
    if (first) {
      return first.toLocaleUpperCase();
    }
  }
  const firstCodePoint = Array.from(trimmed)[0];
  return firstCodePoint ? firstCodePoint.toLocaleUpperCase() : "O";
}
