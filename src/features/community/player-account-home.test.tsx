import { render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { settle } from "@ui-sdk/core/testing";
import type { AnchorHTMLAttributes, ReactNode } from "react";
import { describe, expect, it, vi } from "vite-plus/test";
import { AppPreferences } from "#/components/ui/preferences.tsx";
import type { AccountSession } from "#/features/auth/auth.server.ts";
import type { PlayerAccountActions } from "./components/player-account-home.tsx";
import { PlayerAccountHome } from "./components/player-account-home.tsx";

vi.mock("@tanstack/react-router", () => ({
  Link: ({
    to,
    children,
    ...props
  }: { to: string; children?: ReactNode } & AnchorHTMLAttributes<HTMLAnchorElement>) => (
    <a href={to} {...props}>
      {children}
    </a>
  ),
}));

function buildAccount(overrides?: Partial<AccountSession>): AccountSession {
  return {
    id: "user-1",
    name: "Dana Dual",
    email: "dana@clubtennis.org",
    isOrganizer: true,
    isPlayer: true,
    ...overrides,
  };
}

function buildActions(account: AccountSession) {
  const actions: PlayerAccountActions = {
    activatePlayer: vi.fn(async () => ({
      account: { ...account, isPlayer: true },
    })),
    addOrganizerRole: vi.fn(async () => ({
      account: { ...account, isOrganizer: true },
    })),
    signOut: vi.fn(async () => {}),
  };
  return actions;
}

describe("Player account home UI (@ui-sdk/react)", () => {
  it("shows both role links for a dual-role account", () => {
    const account = buildAccount();
    const actions = buildActions(account);

    render(
      <AppPreferences>
        <PlayerAccountHome account={account} actions={actions} onAccountUpdated={vi.fn()} />
      </AppPreferences>,
    );

    expect(screen.getByRole("link", { name: /Organizer dashboard/i }).getAttribute("href")).toBe(
      "/",
    );
    expect(screen.getByRole("link", { name: /Player home/i }).getAttribute("href")).toBe("/play");
    expect(screen.getByText("Player profile active").isConnected).toBe(true);
    expect(screen.queryByRole("button", { name: /Activate player profile/i })).toBeNull();
    expect(screen.queryByRole("button", { name: /Add organizer role/i })).toBeNull();
  });

  it("requires adult confirmation before an organizer can activate their player profile", async () => {
    const user = userEvent.setup();
    const account = buildAccount({ isOrganizer: true, isPlayer: false });
    const actions = buildActions(account);
    const onAccountUpdated = vi.fn();

    render(
      <AppPreferences>
        <PlayerAccountHome
          account={account}
          actions={actions}
          onAccountUpdated={onAccountUpdated}
        />
      </AppPreferences>,
    );

    const activateButton = screen.getByRole("button", { name: /Activate player profile/i });
    expect(activateButton.hasAttribute("data-disabled")).toBe(true);

    await user.click(screen.getByRole("checkbox", { name: /I confirm I am 18 or older/i }));
    await settle();

    expect(activateButton.hasAttribute("data-disabled")).toBe(false);
    await user.click(activateButton);
    await waitFor(() => {
      expect(actions.activatePlayer).toHaveBeenCalledWith({ adultConfirmed: true });
      expect(onAccountUpdated).toHaveBeenCalledTimes(1);
    });
  });

  it("lets a player-only account explicitly add organizer role", async () => {
    const user = userEvent.setup();
    const account = buildAccount({ isOrganizer: false, isPlayer: true });
    const actions = buildActions(account);
    const onAccountUpdated = vi.fn();

    render(
      <AppPreferences>
        <PlayerAccountHome
          account={account}
          actions={actions}
          onAccountUpdated={onAccountUpdated}
        />
      </AppPreferences>,
    );

    expect(screen.queryByRole("link", { name: /Organizer dashboard/i })).toBeNull();
    await user.click(screen.getByRole("button", { name: /Add organizer role/i }));
    await waitFor(() => {
      expect(actions.addOrganizerRole).toHaveBeenCalledTimes(1);
      expect(onAccountUpdated).toHaveBeenCalledTimes(1);
    });
  });
});
