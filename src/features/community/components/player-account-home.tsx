import type { ReactNode } from "react";
import { Link } from "@tanstack/react-router";
import { LogOutIcon, UserRoundIcon, UsersRoundIcon } from "lucide-react";
import { useState } from "react";
import { BrandMark } from "#/components/brand-mark.tsx";
import { Button } from "#/components/ui/button.tsx";
import { Card } from "#/components/ui/card.tsx";
import { Checkbox, CheckboxIndicator } from "#/components/ui/checkbox.tsx";
import { ThemeSwitcher } from "#/components/ui/theme-switcher.tsx";
import type { AccountSession } from "#/features/auth/auth.server.ts";
import { homePathForAccount } from "#/features/auth/role-home.ts";
import { toAppError } from "#/server/errors.ts";

export type PlayerAccountActions = {
  activatePlayer: (input: { adultConfirmed: boolean }) => Promise<{ account: AccountSession }>;
  addOrganizerRole: () => Promise<{ account: AccountSession }>;
  signOut: () => Promise<void>;
};

export function PlayerAccountHome({
  account,
  content,
  actions,
  onAccountUpdated,
}: {
  account: AccountSession;
  content?: ReactNode;
  actions: PlayerAccountActions;
  onAccountUpdated: () => Promise<void> | void;
}) {
  const [adultConfirmed, setAdultConfirmed] = useState(false);
  const [activating, setActivating] = useState(false);
  const [addingOrganizer, setAddingOrganizer] = useState(false);
  const [signingOut, setSigningOut] = useState(false);
  const [activationError, setActivationError] = useState<string | null>(null);
  const [roleError, setRoleError] = useState<string | null>(null);

  async function handleActivate() {
    setActivationError(null);
    if (!adultConfirmed) {
      setActivationError("Confirm you are 18 or older to activate your player profile.");
      return;
    }
    setActivating(true);
    try {
      await actions.activatePlayer({ adultConfirmed });
      await onAccountUpdated();
    } catch (error) {
      setActivationError(toAppError(error).message);
    } finally {
      setActivating(false);
    }
  }

  async function handleAddOrganizer() {
    setRoleError(null);
    setAddingOrganizer(true);
    try {
      await actions.addOrganizerRole();
      await onAccountUpdated();
    } catch (error) {
      setRoleError(toAppError(error).message);
    } finally {
      setAddingOrganizer(false);
    }
  }

  async function handleSignOut() {
    setRoleError(null);
    setSigningOut(true);
    try {
      await actions.signOut();
    } catch (error) {
      setRoleError(toAppError(error).message);
      setSigningOut(false);
    }
  }

  return (
    <div className="min-h-dvh bg-bg flex flex-col">
      <header className="border-b border-border bg-bg-surface">
        <div className="mx-auto flex w-full max-w-3xl items-center justify-between gap-3 px-4 py-3 sm:px-6">
          <Link
            to={homePathForAccount(account)}
            className="inline-flex shrink-0 items-center gap-2.5 text-title3 text-text no-underline outline-none focus-visible:outline-solid focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary rounded-sm"
          >
            <BrandMark />
            <span>Drawsheet</span>
          </Link>

          <div className="flex shrink-0 items-center gap-2">
            <ThemeSwitcher />
            <Button
              variant="ghost"
              size="sm"
              onClick={handleSignOut}
              disabled={signingOut}
              aria-label="Sign out"
            >
              <LogOutIcon className="h-4 w-4" aria-hidden="true" />
              <span className="hidden sm:inline">{signingOut ? "Signing out…" : "Sign out"}</span>
            </Button>
          </div>
        </div>
      </header>

      <main className="mx-auto w-full max-w-3xl flex-1 px-4 py-6 sm:px-6 sm:py-8">
        <div className="flex min-w-0 flex-col gap-4 wrap-anywhere">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <h1 className="text-title1 text-text wrap-anywhere">
              {account.isPlayer ? account.name : "Your account"}
            </h1>
            {account.isOrganizer ? (
              <Button render={<Link to="/" />} variant="secondary" size="sm">
                Organizer dashboard
              </Button>
            ) : null}
          </div>
          {roleError ? (
            <div
              role="alert"
              className="rounded-md border border-danger bg-danger-subtle px-3 py-2 text-callout text-danger-text"
            >
              {roleError}
            </div>
          ) : null}

          {!account.isPlayer ? (
            <Card className="flex flex-col gap-4">
              <div className="flex items-start gap-3">
                <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full bg-accent-subtle text-accent-text">
                  <UserRoundIcon className="h-4 w-4" aria-hidden="true" />
                </div>
                <div className="flex flex-col gap-1">
                  <h2 className="text-title2 text-text">Activate your player profile</h2>
                  <p className="text-body text-text-muted">
                    Keep your organizer access and add a Player role to the same account.
                  </p>
                </div>
              </div>

              {activationError ? (
                <div
                  role="alert"
                  className="rounded-md border border-danger bg-danger-subtle px-3 py-2 text-callout text-danger-text"
                >
                  {activationError}
                </div>
              ) : null}

              <label className="flex items-start gap-2.5 rounded-md border border-border bg-bg p-3 text-callout text-text cursor-pointer">
                <Checkbox
                  checked={adultConfirmed}
                  onCheckedChange={(checked) => {
                    setAdultConfirmed(checked === true);
                    if (activationError) {
                      setActivationError(null);
                    }
                  }}
                  className="mt-0.5"
                >
                  <CheckboxIndicator />
                </Checkbox>
                <span className="flex flex-col gap-0.5">
                  <span className="font-medium text-text">I confirm I am 18 or older</span>
                  <span className="text-caption text-text-muted">
                    Player profiles are only available to adults.
                  </span>
                </span>
              </label>

              <div>
                <Button
                  type="button"
                  onClick={handleActivate}
                  disabled={activating || !adultConfirmed}
                >
                  {activating ? "Activating…" : "Activate player profile"}
                </Button>
              </div>
            </Card>
          ) : (
            content
          )}

          {!account.isOrganizer ? (
            <Card className="flex flex-col gap-3">
              <div className="flex items-start gap-3">
                <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full bg-primary-subtle text-primary-text">
                  <UsersRoundIcon className="h-4 w-4" aria-hidden="true" />
                </div>
                <div className="flex flex-col gap-1">
                  <h2 className="text-title2 text-text">Organize Leagues too</h2>
                  <p className="text-body text-text-muted">
                    Add organizer access to this account to create and run Leagues.
                  </p>
                </div>
              </div>
              <div>
                <Button
                  type="button"
                  variant="secondary"
                  onClick={handleAddOrganizer}
                  disabled={addingOrganizer}
                >
                  {addingOrganizer ? "Adding organizer role…" : "Add organizer role"}
                </Button>
              </div>
            </Card>
          ) : null}
        </div>
      </main>
    </div>
  );
}
