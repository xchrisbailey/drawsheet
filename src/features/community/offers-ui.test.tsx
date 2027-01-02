import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { beforeEach, describe, expect, it, vi } from "vite-plus/test";
import type { SubInviteMatchSummary } from "#/features/subs/subs.server.ts";
import { AppError } from "#/server/errors.ts";
import { MatchOffers } from "./offers.tsx";

const { listMatchOffersFnMock, respondToMatchOfferFnMock } = vi.hoisted(() => ({
  listMatchOffersFnMock: vi.fn(),
  respondToMatchOfferFnMock: vi.fn(),
}));

vi.mock("#/features/community/offers.functions.ts", () => ({
  listMatchOffersFn: listMatchOffersFnMock,
  respondToMatchOfferFn: respondToMatchOfferFnMock,
}));

const SAMPLE_SUMMARY: SubInviteMatchSummary = {
  leagueId: "league-1",
  leagueName: "Wednesday Team Doubles",
  discipline: "doubles",
  format: "team",
  genderCategory: "open",
  seasonName: "Spring 2026",
  leagueDayId: "day-1",
  date: "2026-05-06",
  formattedDate: "Wed, May 6",
  timezoneAbbr: "EDT",
  venue: "Oakridge Tennis Center",
  court: "Court 1",
  startTime: "18:30",
  formattedTime: "6:30 PM EDT",
  lineLabel: "Doubles 1",
  teamMatchLabel: "Alpha vs Beta",
  side: "a",
  position: 2,
  candidateName: "Vera Volunteer",
  fee: {
    amountCents: 1500,
    amount: "$15",
    label: "per League Day played",
    paymentNote: "Pay at the desk",
  },
  partners: [{ status: "assigned", isSub: false, name: "Alice Alpha", skillLabel: "4.0" }],
  opponents: [
    { status: "assigned", isSub: false, name: "Bob Beta", skillLabel: "4.0" },
    { status: "assigned", isSub: false, name: "Bea Beta", skillLabel: "4.0" },
  ],
};

function renderMatchOffers() {
  const client = new QueryClient({
    defaultOptions: { queries: { retry: false } },
  });
  return render(
    <QueryClientProvider client={client}>
      <MatchOffers />
    </QueryClientProvider>,
  );
}

describe("MatchOffers UI (@ui-sdk/react)", () => {
  beforeEach(() => {
    listMatchOffersFnMock.mockReset();
    respondToMatchOfferFnMock.mockReset();
  });

  it("lists pending in-app offers and accepts one through the session-backed server function", async () => {
    const user = userEvent.setup();
    listMatchOffersFnMock
      .mockResolvedValueOnce([{ inviteId: "invite-1", summary: SAMPLE_SUMMARY }])
      .mockResolvedValue([]);
    respondToMatchOfferFnMock.mockResolvedValue({ status: "accepted" });

    renderMatchOffers();

    expect(await screen.findByText("Wednesday Team Doubles")).toBeTruthy();
    expect(screen.getByText("Wed, May 6")).toBeTruthy();
    expect(screen.getByText(/Partner:/)).toBeTruthy();

    await user.click(screen.getByRole("button", { name: /Accept/i }));

    await waitFor(() => {
      expect(respondToMatchOfferFnMock).toHaveBeenCalledWith({
        data: { inviteId: "invite-1", decision: "accept" },
      });
    });
    expect(await screen.findByText("No pending Match offers.")).toBeTruthy();
  });

  it("declines an offer and surfaces server errors", async () => {
    const user = userEvent.setup();
    listMatchOffersFnMock.mockResolvedValue([{ inviteId: "invite-2", summary: SAMPLE_SUMMARY }]);
    respondToMatchOfferFnMock.mockRejectedValue(
      new AppError("CONFLICT", "This Match offer is no longer available."),
    );

    renderMatchOffers();
    expect(await screen.findByText("Wednesday Team Doubles")).toBeTruthy();

    await user.click(screen.getByRole("button", { name: /Decline/i }));

    await waitFor(() => {
      expect(respondToMatchOfferFnMock).toHaveBeenCalledWith({
        data: { inviteId: "invite-2", decision: "decline" },
      });
    });
    const alert = await screen.findByRole("alert");
    expect(alert.textContent).toContain("This Match offer is no longer available.");
  });
});
