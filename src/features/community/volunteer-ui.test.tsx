import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { beforeEach, describe, expect, it, vi } from "vite-plus/test";
import { MySubLists, SubEnrollment, VolunteersPanel } from "./volunteer.tsx";
import { volunteerKeys } from "./volunteer.queries.ts";
import type { MySubListEntry, SeasonVolunteer, SubEnrollmentState } from "./volunteer.server.ts";

const {
  getSubEnrollmentFnMock,
  volunteerFnMock,
  withdrawVolunteerFnMock,
  listMySubListsFnMock,
  getSeasonVolunteersFnMock,
  approveVolunteerFnMock,
  rejectVolunteerFnMock,
} = vi.hoisted(() => ({
  getSubEnrollmentFnMock: vi.fn(),
  volunteerFnMock: vi.fn(),
  withdrawVolunteerFnMock: vi.fn(),
  listMySubListsFnMock: vi.fn(),
  getSeasonVolunteersFnMock: vi.fn(),
  approveVolunteerFnMock: vi.fn(),
  rejectVolunteerFnMock: vi.fn(),
}));

vi.mock("#/features/community/volunteer.functions.ts", () => ({
  getSubEnrollmentFn: getSubEnrollmentFnMock,
  volunteerFn: volunteerFnMock,
  withdrawVolunteerFn: withdrawVolunteerFnMock,
  listMySubListsFn: listMySubListsFnMock,
  getSeasonVolunteersFn: getSeasonVolunteersFnMock,
  approveVolunteerFn: approveVolunteerFnMock,
  rejectVolunteerFn: rejectVolunteerFnMock,
}));

const OPEN_STATE: SubEnrollmentState = {
  seasonId: "season-1",
  leagueId: "league-1",
  leagueName: "Thursday Night Pool",
  seasonName: "Spring 2026",
  subOpen: true,
  status: null,
  canVolunteer: true,
  canWithdraw: false,
};

const PENDING_STATE: SubEnrollmentState = {
  ...OPEN_STATE,
  status: "pending",
  canVolunteer: false,
  canWithdraw: true,
};

const PENDING_VOLUNTEER: SeasonVolunteer = {
  playerId: "player-new",
  playerName: "Jordan Sub",
  skillLabel: "4.0",
  status: "pending",
  updatedAt: new Date("2026-04-10T14:00:00.000Z"),
};

const MY_LISTS: Array<MySubListEntry> = [
  {
    seasonId: "season-1",
    leagueId: "league-1",
    leagueName: "Thursday Night Pool",
    seasonName: "Spring 2026",
    status: "approved",
    updatedAt: new Date("2026-04-10T14:00:00.000Z"),
  },
  {
    seasonId: "season-2",
    leagueId: "league-1",
    leagueName: "Thursday Night Pool",
    seasonName: "Fall 2026",
    status: "pending",
    updatedAt: new Date("2026-04-09T14:00:00.000Z"),
  },
];

describe("community volunteer UI (@ui-sdk/react)", () => {
  beforeEach(() => {
    for (const mock of [
      getSubEnrollmentFnMock,
      volunteerFnMock,
      withdrawVolunteerFnMock,
      listMySubListsFnMock,
      getSeasonVolunteersFnMock,
      approveVolunteerFnMock,
      rejectVolunteerFnMock,
    ]) {
      mock.mockReset();
    }
  });

  it("joins and leaves a Sub List, approves a volunteer, and shows pending and approved Sub Lists", async () => {
    const user = userEvent.setup();
    volunteerFnMock.mockResolvedValue(PENDING_STATE);
    getSubEnrollmentFnMock.mockResolvedValue(PENDING_STATE);
    withdrawVolunteerFnMock.mockResolvedValue(OPEN_STATE);
    approveVolunteerFnMock.mockResolvedValue(undefined);
    rejectVolunteerFnMock.mockResolvedValue(undefined);
    getSeasonVolunteersFnMock
      .mockResolvedValueOnce([PENDING_VOLUNTEER])
      .mockResolvedValue([{ ...PENDING_VOLUNTEER, status: "approved" }]);
    listMySubListsFnMock.mockResolvedValue([MY_LISTS[1]]);

    const queryClient = new QueryClient({
      defaultOptions: { queries: { staleTime: Infinity, retry: false } },
    });
    queryClient.setQueryData(volunteerKeys.state("season-1"), OPEN_STATE);
    queryClient.setQueryData(volunteerKeys.season("league-1", "season-1"), [PENDING_VOLUNTEER]);
    queryClient.setQueryData(volunteerKeys.mine, MY_LISTS);

    render(
      <QueryClientProvider client={queryClient}>
        <SubEnrollment seasonId="season-1" />
        <VolunteersPanel leagueId="league-1" seasonId="season-1" />
        <MySubLists />
      </QueryClientProvider>,
    );

    expect(screen.getByText(/does not change your regular roster assignment/)).toBeTruthy();
    expect(screen.getAllByText("Approved").length).toBeGreaterThan(0);
    expect(screen.getAllByText("Pending approval").length).toBeGreaterThan(0);
    expect(screen.getByText("Jordan Sub")).toBeTruthy();

    await user.click(screen.getByRole("button", { name: "Join Sub List" }));
    await waitFor(() => {
      expect(volunteerFnMock).toHaveBeenCalledWith({ data: { seasonId: "season-1" } });
    });
    await waitFor(() => {
      expect(screen.getAllByRole("button", { name: "Leave Sub List" })).toHaveLength(2);
    });

    await user.click(screen.getByRole("button", { name: "Approve" }));
    await waitFor(() => {
      expect(approveVolunteerFnMock).toHaveBeenCalledWith({
        data: { leagueId: "league-1", seasonId: "season-1", playerId: "player-new" },
      });
    });

    const leaveButtons = screen.getAllByRole("button", { name: "Leave Sub List" });
    const last = leaveButtons.at(-1);
    if (!last) {
      throw new Error("Missing Sub List action");
    }
    await user.click(last);
    await waitFor(() => {
      expect(withdrawVolunteerFnMock).toHaveBeenCalledWith({
        data: { seasonId: "season-2" },
      });
    });
  });
});
