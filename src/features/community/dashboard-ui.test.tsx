import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { settle } from "@ui-sdk/core/testing";
import type { AnchorHTMLAttributes, ReactNode } from "react";
import { beforeEach, describe, expect, it, vi } from "vite-plus/test";
import { Dashboard } from "./dashboard.tsx";
import type { PlayerDashboard } from "./dashboard.server.ts";

const { getDashboardFnMock, setAvailabilityFnMock, getPlayerInboxFnMock } = vi.hoisted(() => ({
  getDashboardFnMock: vi.fn(),
  setAvailabilityFnMock: vi.fn(),
  getPlayerInboxFnMock: vi.fn(),
}));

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

vi.mock("./dashboard.functions.ts", () => ({
  getDashboardFn: getDashboardFnMock,
  setAvailabilityFn: setAvailabilityFnMock,
}));

vi.mock("./inbox.functions.ts", () => ({
  getPlayerInboxFn: getPlayerInboxFnMock,
}));

vi.mock("./stats.tsx", () => ({
  RecentResults: () => null,
}));

vi.mock("./volunteer.tsx", () => ({
  MySubLists: () => null,
}));

const SAMPLE_DASHBOARD: PlayerDashboard = {
  memberships: [
    {
      leagueName: "Sunrise singles",
      seasonId: "season-1",
      seasonName: "Spring 2027",
    },
  ],
  matches: [],
  days: [
    {
      leagueDayId: "day-1",
      playerId: "player-1",
      leagueName: "Sunrise singles",
      date: "2027-05-05",
      response: "yes",
    },
  ],
};

function renderDashboard() {
  const queryClient = new QueryClient({
    defaultOptions: { queries: { staleTime: Infinity, retry: false } },
  });
  render(
    <QueryClientProvider client={queryClient}>
      <Dashboard />
    </QueryClientProvider>,
  );
  return queryClient;
}

describe("community Dashboard availability UI (@ui-sdk/react)", () => {
  beforeEach(() => {
    getDashboardFnMock.mockReset();
    setAvailabilityFnMock.mockReset();
    getPlayerInboxFnMock.mockReset();
    getDashboardFnMock.mockResolvedValue(SAMPLE_DASHBOARD);
    setAvailabilityFnMock.mockResolvedValue({ ok: true });
    getPlayerInboxFnMock.mockResolvedValue({
      invitations: [],
      applications: [],
      subEnrollments: [],
    });
  });

  it("renders availability as a ToggleGroup with roving keyboard navigation and non-deselectable state", async () => {
    const user = userEvent.setup();
    renderDashboard();

    const group = await screen.findByRole("group", {
      name: "Availability for 2027-05-05 · Sunrise singles",
    });
    expect(group.isConnected).toBe(true);

    const available = screen.getByRole("button", { name: "Available" });
    const maybe = screen.getByRole("button", { name: "Maybe" });
    const unavailable = screen.getByRole("button", { name: "Unavailable" });

    expect(available.getAttribute("aria-pressed")).toBe("true");
    expect(maybe.getAttribute("aria-pressed")).toBe("false");
    expect(unavailable.getAttribute("aria-pressed")).toBe("false");

    // Clicking the already-selected toggle must not deselect or re-submit.
    await user.click(available);
    await settle();
    expect(setAvailabilityFnMock).not.toHaveBeenCalled();

    // Roving focus moves across toggles with ArrowRight and activates with Space.
    available.focus();
    await user.keyboard("{ArrowRight}");
    await settle();
    expect(document.activeElement).toBe(maybe);

    getDashboardFnMock.mockResolvedValueOnce({
      ...SAMPLE_DASHBOARD,
      days: [{ ...SAMPLE_DASHBOARD.days[0], response: "maybe" }],
    });
    await user.keyboard(" ");
    await waitFor(() => {
      expect(setAvailabilityFnMock).toHaveBeenCalledWith({
        data: { playerId: "player-1", leagueDayId: "day-1", response: "maybe" },
      });
    });
    await waitFor(() => {
      expect(maybe.getAttribute("aria-pressed")).toBe("true");
      expect(available.getAttribute("aria-pressed")).toBe("false");
    });
  });
});
