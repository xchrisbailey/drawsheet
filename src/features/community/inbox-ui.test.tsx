import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import type { ReactNode } from "react";
import { beforeEach, describe, expect, it, vi } from "vite-plus/test";
import { PlayerInbox } from "./inbox.tsx";
import type { PlayerInboxData } from "./inbox.server.ts";

const {
  acceptInboxInvitationFnMock,
  declineInboxInvitationFnMock,
  getPlayerInboxFnMock,
  withdrawInboxApplicationFnMock,
  withdrawInboxSubEnrollmentFnMock,
} = vi.hoisted(() => ({
  acceptInboxInvitationFnMock: vi.fn(),
  declineInboxInvitationFnMock: vi.fn(),
  getPlayerInboxFnMock: vi.fn(),
  withdrawInboxApplicationFnMock: vi.fn(),
  withdrawInboxSubEnrollmentFnMock: vi.fn(),
}));

vi.mock("./inbox.functions.ts", () => ({
  acceptInboxInvitationFn: acceptInboxInvitationFnMock,
  declineInboxInvitationFn: declineInboxInvitationFnMock,
  getPlayerInboxFn: getPlayerInboxFnMock,
  withdrawInboxApplicationFn: withdrawInboxApplicationFnMock,
  withdrawInboxSubEnrollmentFn: withdrawInboxSubEnrollmentFnMock,
}));

const INBOX: PlayerInboxData = {
  alertCount: 1,
  notificationsEnabled: true,
  invitations: [
    {
      id: "invite-pending",
      seasonId: "season-1",
      leagueId: "league-1",
      leagueName: "Thursday Doubles",
      seasonName: "Spring 2026",
      kind: "regular",
      status: "pending",
      expiresAt: new Date("2026-04-17T12:00:00.000Z"),
      createdAt: new Date("2026-04-10T12:00:00.000Z"),
      recruitmentOpen: true,
      subOpen: true,
    },
    {
      id: "invite-expired",
      seasonId: "season-2",
      leagueId: "league-2",
      leagueName: "Old Summer",
      seasonName: "Summer 2025",
      kind: "regular",
      status: "expired",
      expiresAt: new Date("2025-06-01T12:00:00.000Z"),
      createdAt: new Date("2025-05-20T12:00:00.000Z"),
      recruitmentOpen: true,
      subOpen: true,
    },
    {
      id: "invite-declined",
      seasonId: "season-3",
      leagueId: "league-3",
      leagueName: "Winter Mixed",
      seasonName: "Winter 2026",
      kind: "sub",
      status: "declined",
      expiresAt: new Date("2026-02-01T12:00:00.000Z"),
      createdAt: new Date("2026-01-20T12:00:00.000Z"),
      recruitmentOpen: true,
      subOpen: true,
    },
    {
      id: "invite-revoked",
      seasonId: "season-4",
      leagueId: "league-4",
      leagueName: "Autumn Pool",
      seasonName: "Autumn 2026",
      kind: "regular",
      status: "revoked",
      expiresAt: new Date("2026-10-01T12:00:00.000Z"),
      createdAt: new Date("2026-09-20T12:00:00.000Z"),
      recruitmentOpen: true,
      subOpen: true,
    },
  ],
  applications: [
    {
      seasonId: "season-5",
      leagueId: "league-5",
      leagueName: "Riverside Pool",
      seasonName: "Spring 2026",
      status: "waitlisted",
      updatedAt: new Date("2026-04-10T15:00:00.000Z"),
      recruitmentOpen: true,
      capacity: 4,
      remaining: 1,
      canWithdraw: true,
    },
  ],
  subEnrollments: [
    {
      seasonId: "season-6",
      leagueId: "league-6",
      leagueName: "Friday Team Doubles",
      seasonName: "Spring 2026",
      status: "approved",
      updatedAt: new Date("2026-04-10T16:00:00.000Z"),
      recruitmentOpen: true,
      subOpen: true,
      canWithdraw: true,
    },
  ],
};

function renderWithQuery(ui: ReactNode) {
  const queryClient = new QueryClient({
    defaultOptions: { queries: { staleTime: Infinity, retry: false } },
  });
  return render(<QueryClientProvider client={queryClient}>{ui}</QueryClientProvider>);
}

describe("player inbox UI (@ui-sdk/react)", () => {
  beforeEach(() => {
    acceptInboxInvitationFnMock.mockReset();
    declineInboxInvitationFnMock.mockReset();
    getPlayerInboxFnMock.mockReset();
    withdrawInboxApplicationFnMock.mockReset();
    withdrawInboxSubEnrollmentFnMock.mockReset();
  });

  it("shows invitations, history, application waitlist updates and Sub List decisions", async () => {
    getPlayerInboxFnMock.mockResolvedValue(INBOX);
    renderWithQuery(<PlayerInbox />);

    expect(await screen.findByText("Thursday Doubles")).toBeTruthy();
    expect(screen.getByText("Expired")).toBeTruthy();
    expect(screen.getByText("Declined")).toBeTruthy();
    expect(screen.getByText("Revoked")).toBeTruthy();
    expect(screen.getByText("On waitlist")).toBeTruthy();
    expect(screen.getByText(/A place is open/)).toBeTruthy();
    expect(screen.getByText("1 of 4 places open")).toBeTruthy();
    expect(screen.getByText("Approved for substitute match offers.")).toBeTruthy();
    expect(screen.queryByText(/@/)).toBeNull();
  });

  it("runs invitation, application and Sub List actions", async () => {
    const user = userEvent.setup();
    getPlayerInboxFnMock.mockResolvedValue(INBOX);
    acceptInboxInvitationFnMock.mockResolvedValue(undefined);
    declineInboxInvitationFnMock.mockResolvedValue(undefined);
    withdrawInboxApplicationFnMock.mockResolvedValue(undefined);
    withdrawInboxSubEnrollmentFnMock.mockResolvedValue(undefined);
    renderWithQuery(<PlayerInbox />);

    await user.click(
      await screen.findByRole("button", { name: "Accept Thursday Doubles invitation" }),
    );
    await waitFor(() => {
      expect(acceptInboxInvitationFnMock).toHaveBeenCalledWith({
        data: { inviteId: "invite-pending" },
      });
    });
    expect(await screen.findByText(/Invitation accepted/)).toBeTruthy();

    await user.click(screen.getByRole("button", { name: "Decline Thursday Doubles invitation" }));
    await waitFor(() => {
      expect(declineInboxInvitationFnMock).toHaveBeenCalledWith({
        data: { inviteId: "invite-pending" },
      });
    });
    expect(await screen.findByText("Invitation declined.")).toBeTruthy();

    await user.click(screen.getByRole("button", { name: "Withdraw from Riverside Pool" }));
    await waitFor(() => {
      expect(withdrawInboxApplicationFnMock).toHaveBeenCalledWith({
        data: { seasonId: "season-5" },
      });
    });
    expect(await screen.findByText(/You withdrew from Riverside Pool/)).toBeTruthy();

    await user.click(
      screen.getByRole("button", { name: "Leave Sub List for Friday Team Doubles" }),
    );
    await waitFor(() => {
      expect(withdrawInboxSubEnrollmentFnMock).toHaveBeenCalledWith({
        data: { seasonId: "season-6" },
      });
    });
    expect(await screen.findByText("You left the Sub List.")).toBeTruthy();
  });

  it("keeps closed invitations pending with accept disabled", async () => {
    getPlayerInboxFnMock.mockResolvedValue({
      ...INBOX,
      invitations: [
        {
          ...INBOX.invitations[0],
          recruitmentOpen: false,
        },
      ],
    });
    renderWithQuery(<PlayerInbox />);

    const accept = await screen.findByRole("button", {
      name: "Accept Thursday Doubles invitation",
    });
    expect(accept.hasAttribute("data-disabled")).toBe(true);
    expect(screen.getByText(/Recruitment is closed/)).toBeTruthy();
    expect(
      screen.getByRole("button", { name: "Decline Thursday Doubles invitation" }),
    ).toBeTruthy();
  });
});
