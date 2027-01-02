import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import type { ReactNode } from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vite-plus/test";
import { Performance, RecentResults } from "./stats.tsx";
import type { PlayerPerformance, RecentResult } from "./stats.server.ts";

const { getPlayerPerformanceFnMock, getPlayerRecentResultsFnMock } = vi.hoisted(() => ({
  getPlayerPerformanceFnMock: vi.fn(),
  getPlayerRecentResultsFnMock: vi.fn(),
}));

vi.mock("#/features/community/stats.functions.ts", () => ({
  getPlayerPerformanceFn: getPlayerPerformanceFnMock,
  getPlayerRecentResultsFn: getPlayerRecentResultsFnMock,
}));

const PERFORMANCE: PlayerPerformance = {
  totals: {
    matchesPlayed: 7,
    wins: 5,
    losses: 2,
    winPct: 5 / 7,
    currentStreak: { result: "win", count: 3 },
    longestWinStreak: 3,
    longestLossStreak: 2,
    subAppearances: 1,
  },
  partners: [
    {
      playerId: "partner-1",
      playerName: "Sam Partner",
      matchesPlayed: 2,
      wins: 1,
      losses: 1,
      winPct: 0.5,
    },
  ],
  opponents: [
    {
      playerId: "opponent-1",
      playerName: "Morgan Pool",
      matchesPlayed: 3,
      wins: 2,
      losses: 1,
      winPct: 2 / 3,
    },
  ],
  leagues: [
    {
      leagueId: "league-1",
      leagueName: "Team Doubles",
      discipline: "doubles",
      format: "team",
      matchesPlayed: 3,
      wins: 2,
      losses: 1,
      winPct: 2 / 3,
      currentStreak: { result: "win", count: 1 },
      longestWinStreak: 1,
      longestLossStreak: 1,
      subAppearances: 0,
      seasons: [
        {
          seasonId: "season-1",
          seasonName: "Team Spring 2026",
          startDate: "2026-05-01",
          endDate: "2026-06-30",
          matchesPlayed: 3,
          wins: 2,
          losses: 1,
          winPct: 2 / 3,
          currentStreak: { result: "win", count: 1 },
          longestWinStreak: 1,
          longestLossStreak: 1,
          subAppearances: 0,
        },
      ],
    },
  ],
};

const RECENT: Array<RecentResult> = [
  {
    matchId: "match-1",
    leagueId: "league-1",
    leagueName: "Team Doubles",
    seasonId: "season-1",
    seasonName: "Team Spring 2026",
    date: "2026-05-19",
    result: "win",
    formattedScore: "6-4, 6-3",
    partnerName: "Sam Partner",
    opponentNames: ["Alex One", "Blair Two"],
    isSub: false,
  },
  {
    matchId: "match-2",
    leagueId: "league-1",
    leagueName: "Team Doubles",
    seasonId: "season-1",
    seasonName: "Team Spring 2026",
    date: "2026-05-12",
    result: "loss",
    formattedScore: "5-7, 4-6",
    partnerName: null,
    opponentNames: ["Morgan Pool"],
    isSub: true,
  },
];

function renderWithClient(ui: ReactNode) {
  const queryClient = new QueryClient({
    defaultOptions: { queries: { staleTime: Infinity, retry: false } },
  });
  return {
    queryClient,
    ...render(<QueryClientProvider client={queryClient}>{ui}</QueryClientProvider>),
  };
}

describe("performance and recent results UI (@ui-sdk/react)", () => {
  beforeEach(() => {
    getPlayerPerformanceFnMock.mockReset();
    getPlayerRecentResultsFnMock.mockReset();
  });

  afterEach(() => {
    vi.restoreAllMocks();
  });

  it("renders consolidated record, streaks, partner records, frequent opponents and league breakdown", async () => {
    getPlayerPerformanceFnMock.mockResolvedValue(PERFORMANCE);
    renderWithClient(<Performance />);

    expect(await screen.findByRole("heading", { name: "Performance" })).toBeTruthy();
    expect(screen.getByText("5-2")).toBeTruthy();
    expect(screen.getByText("71.4%")).toBeTruthy();
    expect(screen.getByText("3 wins in a row")).toBeTruthy();
    expect(screen.getByText("7 played · 1 as sub")).toBeTruthy();

    expect(screen.getByText("Sam Partner")).toBeTruthy();
    expect(screen.getByText("50.0%")).toBeTruthy();
    expect(screen.getByText("Morgan Pool")).toBeTruthy();
    expect(screen.getAllByText("66.7%").length).toBeGreaterThan(0);
    expect(screen.getByText("Team Doubles")).toBeTruthy();
    expect(screen.getByText("Team Spring 2026")).toBeTruthy();
  });

  it("shows empty history and retries a failed recent results load", async () => {
    const user = userEvent.setup();
    getPlayerPerformanceFnMock.mockResolvedValue({
      totals: {
        matchesPlayed: 0,
        wins: 0,
        losses: 0,
        winPct: 0,
        currentStreak: null,
        longestWinStreak: 0,
        longestLossStreak: 0,
        subAppearances: 0,
      },
      partners: [],
      opponents: [],
      leagues: [],
    });
    getPlayerRecentResultsFnMock
      .mockRejectedValueOnce(new Error("stats unavailable"))
      .mockResolvedValueOnce(RECENT);

    renderWithClient(
      <>
        <Performance />
        <RecentResults />
      </>,
    );

    expect(await screen.findByText("No completed matches yet")).toBeTruthy();
    expect(await screen.findByText("Something went wrong. Try again.")).toBeTruthy();

    await user.click(screen.getByRole("button", { name: /Try again/i }));
    await waitFor(() => {
      expect(screen.getByText("with Sam Partner vs Alex One & Blair Two")).toBeTruthy();
    });
    expect(screen.getByText("6-4, 6-3")).toBeTruthy();
    expect(screen.getByText(/Sub/)).toBeTruthy();
  });
});
