import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import type { ReactNode } from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vite-plus/test";
import { ClaimPanel, LinkedPlayers } from "./claims.tsx";
import type { ClaimPlayers, GeneratedClaim, LinkedPlayer } from "./claims.server.ts";

const {
  listClaimPlayersFnMock,
  generateClaimFnMock,
  revokeClaimFnMock,
  listLinkedPlayersFnMock,
  consumeClaimFnMock,
  unlinkPlayerFnMock,
} = vi.hoisted(() => ({
  listClaimPlayersFnMock: vi.fn(),
  generateClaimFnMock: vi.fn(),
  revokeClaimFnMock: vi.fn(),
  listLinkedPlayersFnMock: vi.fn(),
  consumeClaimFnMock: vi.fn(),
  unlinkPlayerFnMock: vi.fn(),
}));

vi.mock("#/features/community/claims.functions.ts", () => ({
  listClaimPlayersFn: listClaimPlayersFnMock,
  generateClaimFn: generateClaimFnMock,
  revokeClaimFn: revokeClaimFnMock,
  listLinkedPlayersFn: listLinkedPlayersFnMock,
  consumeClaimFn: consumeClaimFnMock,
  unlinkPlayerFn: unlinkPlayerFnMock,
}));

const CLAIM_PLAYERS: ClaimPlayers = {
  leagueId: "league-1",
  players: [
    {
      playerId: "player-1",
      name: "Alex Rivera",
      active: true,
      linked: false,
      claim: null,
    },
    {
      playerId: "player-2",
      name: "Blair Chen",
      active: true,
      linked: false,
      claim: { expiresAt: new Date("2026-04-20T12:00:00.000Z"), expired: false },
    },
  ],
};

const GENERATED: GeneratedClaim = {
  playerId: "player-1",
  leagueId: "league-1",
  expiresAt: new Date("2026-04-17T12:00:00.000Z"),
  claimPath: "/play?view=links#claim=secret-token",
  claimUrl: "http://localhost:3000/play?view=links#claim=secret-token",
};

function renderWithClient(ui: ReactNode) {
  const queryClient = new QueryClient({
    defaultOptions: { queries: { staleTime: Infinity, retry: false } },
  });
  return {
    queryClient,
    ...render(<QueryClientProvider client={queryClient}>{ui}</QueryClientProvider>),
  };
}

describe("claims UI (@ui-sdk/react)", () => {
  beforeEach(() => {
    listClaimPlayersFnMock.mockReset();
    generateClaimFnMock.mockReset();
    revokeClaimFnMock.mockReset();
    listLinkedPlayersFnMock.mockReset();
    consumeClaimFnMock.mockReset();
    unlinkPlayerFnMock.mockReset();
    window.history.replaceState(null, "", "/play");
  });

  afterEach(() => {
    window.history.replaceState(null, "", "/play");
  });

  it("generates a private single-use link for a selected Player and revokes another link", async () => {
    const user = userEvent.setup();
    listClaimPlayersFnMock.mockResolvedValue(CLAIM_PLAYERS);
    generateClaimFnMock.mockResolvedValue(GENERATED);
    revokeClaimFnMock.mockResolvedValue({ playerId: "player-2", revoked: true });

    renderWithClient(<ClaimPanel leagueId="league-1" />);

    expect(await screen.findByText("Alex Rivera")).toBeTruthy();
    expect(listClaimPlayersFnMock).toHaveBeenCalledWith({ data: { leagueId: "league-1" } });

    await user.click(screen.getByRole("button", { name: "Generate claim link for Alex Rivera" }));
    await waitFor(() => {
      expect(generateClaimFnMock).toHaveBeenCalledWith({
        data: { leagueId: "league-1", playerId: "player-1" },
      });
    });
    const linkInput = await screen.findByLabelText<HTMLInputElement>(
      "Private claim link for Alex Rivera",
    );
    expect(linkInput.value).toBe("http://localhost:3000/play?view=links#claim=secret-token");
    expect(screen.getByText(/Single-use link/)).toBeTruthy();

    await user.click(screen.getByRole("button", { name: "Revoke claim link for Blair Chen" }));
    await waitFor(() => {
      expect(revokeClaimFnMock).toHaveBeenCalledWith({
        data: { leagueId: "league-1", playerId: "player-2" },
      });
    });
    expect(await screen.findByText("Claim link revoked for Blair Chen.")).toBeTruthy();
  });

  it("consumes a claim from the URL hash or pasted link and unlinks linked Players", async () => {
    const user = userEvent.setup();
    const linked: Array<LinkedPlayer> = [
      {
        playerId: "player-1",
        leagueId: "league-1",
        leagueName: "Thursday Doubles",
        playerName: "Alex Rivera",
        active: true,
      },
    ];
    listLinkedPlayersFnMock.mockResolvedValue(linked);
    consumeClaimFnMock.mockResolvedValue({
      playerId: "player-1",
      leagueId: "league-1",
      leagueName: "Thursday Doubles",
      playerName: "Alex Rivera",
    });
    unlinkPlayerFnMock.mockResolvedValue({
      playerId: "player-1",
      leagueId: "league-1",
      playerName: "Alex Rivera",
      leagueName: "Thursday Doubles",
    });

    window.history.replaceState(null, "", "/play?view=links#claim=secret-token");
    renderWithClient(<LinkedPlayers />);
    expect(consumeClaimFnMock).not.toHaveBeenCalled();
    await user.click(await screen.findByRole("button", { name: "Link Player" }));

    await waitFor(() => {
      expect(consumeClaimFnMock).toHaveBeenCalledWith({ data: { token: "secret-token" } });
    });
    expect(await screen.findByText(/Linked to Alex Rivera in Thursday Doubles/)).toBeTruthy();
    expect(window.location.hash).toBe("");

    const input = await screen.findByLabelText<HTMLInputElement>("Claim code or link");
    await user.type(input, "/play?view=links#claim=pasted-token");
    await user.click(screen.getByRole("button", { name: "Link Player" }));
    await waitFor(() => {
      expect(consumeClaimFnMock).toHaveBeenLastCalledWith({ data: { token: "pasted-token" } });
    });

    await user.click(screen.getByRole("button", { name: /^Unlink$/ }));
    await user.click(await screen.findByRole("button", { name: "Unlink Player" }));
    await waitFor(() => {
      expect(unlinkPlayerFnMock).toHaveBeenCalledWith({ data: { playerId: "player-1" } });
    });
    expect(await screen.findByText(/Unlinked from Alex Rivera in Thursday Doubles/)).toBeTruthy();
  });
});
