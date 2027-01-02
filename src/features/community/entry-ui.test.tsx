import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import type { ReactNode } from "react";
import { beforeEach, describe, expect, it, vi } from "vite-plus/test";
import { ApplicationsPanel, DiscoverLeagues } from "./entry.tsx";
import type { ApplicationView, DiscoverListing } from "./entry.server.ts";

const {
  approveApplicationFnMock,
  listApplicationsFnMock,
  listDiscoverListingsFnMock,
  rejectApplicationFnMock,
  requestEntryFnMock,
  withdrawEntryFnMock,
} = vi.hoisted(() => ({
  approveApplicationFnMock: vi.fn(),
  listApplicationsFnMock: vi.fn(),
  listDiscoverListingsFnMock: vi.fn(),
  rejectApplicationFnMock: vi.fn(),
  requestEntryFnMock: vi.fn(),
  withdrawEntryFnMock: vi.fn(),
}));

vi.mock("#/features/community/entry.functions.ts", () => ({
  approveApplicationFn: approveApplicationFnMock,
  getEntryStatusFn: vi.fn(),
  listApplicationsFn: listApplicationsFnMock,
  listDiscoverListingsFn: listDiscoverListingsFnMock,
  rejectApplicationFn: rejectApplicationFnMock,
  requestEntryFn: requestEntryFnMock,
  withdrawEntryFn: withdrawEntryFnMock,
}));

vi.mock("./volunteer.tsx", () => ({
  SubEnrollment: ({ seasonId }: { seasonId: string }) => (
    <div data-testid="sub-enrollment">Sub enrollment for {seasonId}</div>
  ),
}));

const FEES = {
  kind: "none" as const,
  amountCents: null,
  subPerPlayCents: null,
  paymentNote: null,
};

const LISTINGS: Array<DiscoverListing> = [
  {
    seasonId: "season-instant",
    leagueId: "league-1",
    leagueName: "Thursday Doubles",
    seasonName: "Spring 2026",
    location: "Oakridge Tennis Center",
    schedule: "Tuesdays 6:30 PM",
    level: "3.5 NTRP",
    capacity: 4,
    subOpen: true,
    entry: "instant",
    remaining: 2,
    format: "team",
    discipline: "doubles",
    fee: FEES,
    status: "none",
  },
  {
    seasonId: "season-full",
    leagueId: "league-2",
    leagueName: "Riverside Pool",
    seasonName: "Spring 2026",
    location: "Riverside Courts",
    schedule: "Mondays 7:00 PM",
    level: "4.0 NTRP",
    capacity: 2,
    subOpen: false,
    entry: "approval",
    remaining: 0,
    format: "pool",
    discipline: "doubles",
    fee: FEES,
    status: "waitlisted",
  },
];

const APPLICATIONS: Array<ApplicationView> = [
  {
    applicationId: "app-pending-handle",
    name: "Pia Pending",
    status: "pending",
    updatedAt: new Date("2026-04-10T14:00:00.000Z"),
  },
  {
    applicationId: "app-waitlist-handle",
    name: "Cal Waitlist",
    status: "waitlisted",
    updatedAt: new Date("2026-04-10T15:00:00.000Z"),
  },
];

function renderWithQuery(ui: ReactNode) {
  const queryClient = new QueryClient({
    defaultOptions: { queries: { staleTime: Infinity, retry: false } },
  });
  return render(<QueryClientProvider client={queryClient}>{ui}</QueryClientProvider>);
}

describe("community entry UI (@ui-sdk/react)", () => {
  beforeEach(() => {
    approveApplicationFnMock.mockReset();
    listApplicationsFnMock.mockReset();
    listDiscoverListingsFnMock.mockReset();
    rejectApplicationFnMock.mockReset();
    requestEntryFnMock.mockReset();
    withdrawEntryFnMock.mockReset();
  });

  it("lists discoverable leagues, filters by location, shows status, includes Sub Enrollment, and requests entry", async () => {
    const user = userEvent.setup();
    listDiscoverListingsFnMock.mockResolvedValue(LISTINGS);
    requestEntryFnMock.mockResolvedValue(undefined);

    renderWithQuery(<DiscoverLeagues />);

    expect(await screen.findByText("Thursday Doubles")).toBeTruthy();
    expect(screen.getByText("Riverside Pool")).toBeTruthy();
    expect(screen.getByText("2 remaining of 4")).toBeTruthy();
    expect(screen.getByText("On waitlist")).toBeTruthy();
    expect(screen.getByTestId("sub-enrollment").textContent).toContain("season-instant");
    expect(screen.getByRole("button", { name: "Join league" })).toBeTruthy();
    expect(screen.queryByRole("button", { name: "Join waitlist" })).toBeNull();

    await user.click(screen.getByRole("button", { name: "Join league" }));
    await waitFor(() => {
      expect(requestEntryFnMock).toHaveBeenCalledWith({ data: { seasonId: "season-instant" } });
    });
    expect(await screen.findByText(/Entry request saved/)).toBeTruthy();

    await user.type(screen.getByLabelText("Location"), "Oak");
    await waitFor(() => {
      expect(listDiscoverListingsFnMock).toHaveBeenCalledWith({
        data: expect.objectContaining({ location: "Oak" }),
      });
    });
  });

  it("lets an organizer approve pending and waitlisted applications without contact details", async () => {
    const user = userEvent.setup();
    listApplicationsFnMock.mockResolvedValue(APPLICATIONS);
    approveApplicationFnMock.mockResolvedValue(undefined);
    rejectApplicationFnMock.mockResolvedValue(undefined);

    renderWithQuery(<ApplicationsPanel leagueId="league-1" seasonId="season-1" />);

    expect(await screen.findByText("Pia Pending")).toBeTruthy();
    expect(screen.getByText("Cal Waitlist")).toBeTruthy();
    expect(screen.queryByText(/@/)).toBeNull();

    await user.click(screen.getByRole("button", { name: "Approve Pia Pending" }));
    await waitFor(() => {
      expect(approveApplicationFnMock).toHaveBeenCalledWith({
        data: {
          leagueId: "league-1",
          seasonId: "season-1",
          applicationId: "app-pending-handle",
        },
      });
    });
    expect(await screen.findByText(/Pia Pending approved/)).toBeTruthy();

    await user.click(screen.getByRole("button", { name: "Decline Cal Waitlist" }));
    await waitFor(() => {
      expect(rejectApplicationFnMock).toHaveBeenCalledWith({
        data: {
          leagueId: "league-1",
          seasonId: "season-1",
          applicationId: "app-waitlist-handle",
        },
      });
    });
  });
});
