import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { beforeEach, describe, expect, it, vi } from "vite-plus/test";
import { AppError } from "#/server/errors.ts";
import { PlayerSearch } from "./search.tsx";
import type { PlayerSearchResult, SeasonInvitationView } from "./search.server.ts";

const {
  searchPlayersFnMock,
  listSeasonInvitationsFnMock,
  sendRecruitmentInviteFnMock,
  revokeRecruitmentInviteFnMock,
} = vi.hoisted(() => ({
  searchPlayersFnMock: vi.fn(),
  listSeasonInvitationsFnMock: vi.fn(),
  sendRecruitmentInviteFnMock: vi.fn(),
  revokeRecruitmentInviteFnMock: vi.fn(),
}));

vi.mock("#/features/community/search.functions.ts", () => ({
  searchPlayersFn: searchPlayersFnMock,
  listSeasonInvitationsFn: listSeasonInvitationsFnMock,
  sendRecruitmentInviteFn: sendRecruitmentInviteFnMock,
  revokeRecruitmentInviteFn: revokeRecruitmentInviteFnMock,
}));

const AVERY: PlayerSearchResult = {
  searchId: "opaque-avery",
  displayName: "Avery Stone",
  photo: null,
  location: "Portland, OR",
  radius: 25,
  timezone: "America/Los_Angeles",
  availability: "Tue and Thu after 6pm",
  preferences: ["singles", "competitive"],
  ntrp: 4,
  utr: 6.25,
  regular: true,
  sub: true,
  canInvite: ["regular", "sub"],
  pendingInvites: [],
};

const BLAKE: PlayerSearchResult = {
  ...AVERY,
  searchId: "opaque-blake",
  displayName: "Blake Rivera",
  location: "Seattle, WA",
  regular: true,
  sub: false,
  canInvite: ["regular"],
  preferences: ["doubles"],
  ntrp: 3.5,
  utr: 5,
};

const PENDING_INVITE: SeasonInvitationView = {
  id: "invite-1",
  displayName: "Avery Stone",
  kind: "regular",
  status: "pending",
  expiresAt: new Date("2026-04-17T14:00:00.000Z"),
  createdAt: new Date("2026-04-10T14:00:00.000Z"),
};

function renderSearch() {
  const queryClient = new QueryClient({
    defaultOptions: { queries: { staleTime: Infinity, retry: false } },
  });
  render(
    <QueryClientProvider client={queryClient}>
      <PlayerSearch leagueId="league-1" seasonId="season-1" />
    </QueryClientProvider>,
  );
  return queryClient;
}

describe("community PlayerSearch UI (@ui-sdk/react)", () => {
  beforeEach(() => {
    searchPlayersFnMock.mockReset();
    listSeasonInvitationsFnMock.mockReset();
    sendRecruitmentInviteFnMock.mockReset();
    revokeRecruitmentInviteFnMock.mockReset();
  });

  it("shows safe Player summaries, filters by location, and sends an invitation", async () => {
    const user = userEvent.setup();
    searchPlayersFnMock.mockResolvedValue([AVERY, BLAKE]);
    listSeasonInvitationsFnMock.mockResolvedValueOnce([]).mockResolvedValue([PENDING_INVITE]);
    sendRecruitmentInviteFnMock.mockResolvedValue(PENDING_INVITE);

    renderSearch();

    expect(await screen.findByText("Avery Stone")).toBeTruthy();
    expect(
      screen.getByText("Portland, OR · travels up to 25 mi · America/Los_Angeles"),
    ).toBeTruthy();
    expect(screen.getByText("Blake Rivera")).toBeTruthy();
    expect(screen.getByText(/NTRP 4 · UTR 6.25/)).toBeTruthy();
    expect(screen.getAllByText("(Self-reported)")).toHaveLength(2);
    expect(screen.getAllByText(/Tue and Thu after 6pm/)[0]).toBeTruthy();
    expect(screen.getByText("Singles")).toBeTruthy();
    expect(screen.getByText("Competitive")).toBeTruthy();
    expect(screen.queryByText("avery@example.com")).toBeNull();
    expect(screen.queryByText("avery-user-id")).toBeNull();

    await user.type(screen.getByLabelText("Location"), "Portland");
    await waitFor(() => {
      expect(searchPlayersFnMock).toHaveBeenLastCalledWith({
        data: { leagueId: "league-1", seasonId: "season-1", location: "Portland" },
      });
    });

    const inviteRegularButtons = screen.getAllByRole("button", { name: "Invite regular" });
    await user.click(inviteRegularButtons[0]);
    await waitFor(() => {
      expect(sendRecruitmentInviteFnMock).toHaveBeenCalledWith({
        data: {
          leagueId: "league-1",
          seasonId: "season-1",
          searchId: "opaque-avery",
          kind: "regular",
        },
      });
    });
    expect(
      await screen.findByText(/Invitation sent to Avery Stone for a regular spot/),
    ).toBeTruthy();
    expect(await screen.findByText("Pending")).toBeTruthy();

    await user.click(screen.getByRole("button", { name: "Revoke" }));
    await waitFor(() => {
      expect(revokeRecruitmentInviteFnMock).toHaveBeenCalledWith({
        data: { leagueId: "league-1", seasonId: "season-1", inviteId: "invite-1" },
      });
    });
    expect(await screen.findByText("Invitation to Avery Stone revoked.")).toBeTruthy();
  });

  it("disables pending invitation kinds and surfaces server errors", async () => {
    const user = userEvent.setup();
    searchPlayersFnMock.mockResolvedValue([{ ...AVERY, pendingInvites: ["regular"] }]);
    listSeasonInvitationsFnMock.mockResolvedValue([PENDING_INVITE]);
    sendRecruitmentInviteFnMock.mockRejectedValue(
      new AppError("CONFLICT", "An active invitation already exists for this Player."),
    );

    renderSearch();

    const pendingButton = await screen.findByRole("button", { name: "Regular spot invited" });
    expect(
      pendingButton.hasAttribute("disabled") ||
        pendingButton.getAttribute("aria-disabled") === "true",
    ).toBe(true);
    await user.click(screen.getByRole("button", { name: "Invite as sub" }));
    expect(
      await screen.findByText("An active invitation already exists for this Player."),
    ).toBeTruthy();
  });

  it("shows 'No ratings shared' without the self-reported badge when ratings are absent", async () => {
    searchPlayersFnMock.mockResolvedValue([{ ...AVERY, ntrp: null, utr: null }]);
    listSeasonInvitationsFnMock.mockResolvedValue([]);

    renderSearch();

    expect(await screen.findByText("No ratings shared")).toBeTruthy();
    expect(screen.queryByText("(Self-reported)")).toBeNull();
  });

  it("shows the empty state and list errors without crashing", async () => {
    searchPlayersFnMock.mockResolvedValue([]);
    listSeasonInvitationsFnMock.mockRejectedValue(new AppError("FORBIDDEN", "No access."));

    renderSearch();

    expect(await screen.findByText("No Players match these filters.")).toBeTruthy();
    expect((await screen.findAllByText("No access.")).length).toBeGreaterThan(0);
  });
});
