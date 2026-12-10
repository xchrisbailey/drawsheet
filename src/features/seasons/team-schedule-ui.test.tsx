import { render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { describe, expect, it, vi } from "vite-plus/test";
import type { SeasonDetail } from "#/features/seasons/seasons.server.ts";
import { TeamSchedulePanel } from "./components/team-schedule-panel.tsx";

function buildSeasonDetail(overrides?: Partial<SeasonDetail>): SeasonDetail {
  const now = new Date("2026-04-10T12:00:00.000Z");
  return {
    season: {
      id: "season-1",
      leagueId: "league-1",
      name: "Spring 2026",
      startDate: "2026-05-05",
      endDate: "2026-05-26",
      shareToken: "share-token",
      sharePath: "/s/share-token",
      shareUrl: "http://localhost:3000/s/share-token",
      rolledOverFromSeasonId: null,
      fee: null,
      effectiveFee: { kind: "none", amountCents: null, subPerPlayCents: null, paymentNote: null },
      leagueDayCount: 2,
      teamCount: 3,
      rosterCount: 0,
      subListCount: 0,
      createdAt: now,
      updatedAt: now,
    },
    league: {
      id: "league-1",
      name: "Tuesday Night Doubles",
      discipline: "doubles",
      format: "team",
      timezone: "America/New_York",
      defaultVenue: "Oakridge Tennis Center",
      defaultCourtSlots: [{ court: "Court 1", startTime: "18:30" }],
      fee: { kind: "none", amountCents: null, subPerPlayCents: null, paymentNote: null },
    },
    leagueDays: [
      {
        id: "day-1",
        seasonId: "season-1",
        leagueId: "league-1",
        date: "2026-05-05",
        venue: "Oakridge Tennis Center",
        courtSlots: [{ court: "Court 1", startTime: "18:30" }],
        status: "scheduled",
        rescheduledFromDate: null,
        lineupStatus: "draft",
        notes: null,
        isVenueOverridden: false,
        isCourtSlotsOverridden: false,
        askSentAt: null,
        reminderSentAt: null,
        availabilityCounts: {
          yes: 0,
          maybe: 0,
          no: 0,
          nonResponder: 0,
          totalRoster: 0,
        },
        createdAt: now,
        updatedAt: now,
      },
      {
        id: "day-2",
        seasonId: "season-1",
        leagueId: "league-1",
        date: "2026-05-12",
        venue: "Oakridge Tennis Center",
        courtSlots: [{ court: "Court 1", startTime: "18:30" }],
        status: "scheduled",
        rescheduledFromDate: null,
        lineupStatus: "draft",
        notes: null,
        isVenueOverridden: false,
        isCourtSlotsOverridden: false,
        askSentAt: null,
        reminderSentAt: null,
        availabilityCounts: {
          yes: 0,
          maybe: 0,
          no: 0,
          nonResponder: 0,
          totalRoster: 0,
        },
        createdAt: now,
        updatedAt: now,
      },
    ],
    teams: [
      {
        id: "team-a",
        seasonId: "season-1",
        name: "Alpha",
        members: [],
        createdAt: now,
        updatedAt: now,
      },
      {
        id: "team-b",
        seasonId: "season-1",
        name: "Beta",
        members: [],
        createdAt: now,
        updatedAt: now,
      },
      {
        id: "team-c",
        seasonId: "season-1",
        name: "Gamma",
        members: [],
        createdAt: now,
        updatedAt: now,
      },
    ],
    teamMatches: [],
    teamByes: [],
    poolPlayers: [],
    subListPlayers: [],
    eligibleRegularPlayers: [],
    eligibleSubListPlayers: [],
    priorSeasons: [],
    ...overrides,
  };
}

describe("TeamSchedulePanel UI controls (@ui-sdk/react)", () => {
  it("guides the Organizer when fewer than 2 Teams exist and navigates to the roster tab", async () => {
    const user = userEvent.setup();
    const onNavigateTab = vi.fn();

    render(
      <TeamSchedulePanel
        detail={buildSeasonDetail({
          teams: [
            {
              id: "team-a",
              seasonId: "season-1",
              name: "Alpha",
              members: [],
              createdAt: new Date(),
              updatedAt: new Date(),
            },
          ],
        })}
        onRefresh={vi.fn(async () => {})}
        onNavigateTab={onNavigateTab}
      />,
    );

    expect(
      screen.getByText("Add at least 2 Teams to build a Team Match schedule.").isConnected,
    ).toBe(true);
    expect(screen.queryByRole("button", { name: "Generate round-robin" })).toBeNull();

    await user.click(screen.getByRole("button", { name: "Go to Teams & Sub List" }));
    expect(onNavigateTab).toHaveBeenCalledWith("roster");
  });

  it("renders Team Match and Bye schedules and manages Add, Swap, Bye, and Regenerate dialogs via keyboard", async () => {
    const user = userEvent.setup();
    const now = new Date("2026-04-10T12:00:00.000Z");

    render(
      <TeamSchedulePanel
        detail={buildSeasonDetail({
          teamMatches: [
            {
              id: "match-1",
              seasonId: "season-1",
              leagueDayId: "day-1",
              teamA: { id: "team-a", name: "Alpha" },
              teamB: { id: "team-b", name: "Beta" },
              sortOrder: 0,
              createdAt: now,
              updatedAt: now,
            },
          ],
          teamByes: [
            {
              id: "bye-1",
              seasonId: "season-1",
              leagueDayId: "day-1",
              teamId: "team-c",
              teamName: "Gamma",
              createdAt: now,
            },
          ],
        })}
        onRefresh={vi.fn(async () => {})}
      />,
    );

    // Populated schedule displays Teams, matchup, and Bye.
    expect(screen.getAllByText("Alpha").length).toBeGreaterThanOrEqual(2);
    expect(screen.getAllByText("Beta").length).toBeGreaterThanOrEqual(2);
    expect(screen.getAllByText("Gamma").length).toBeGreaterThanOrEqual(2);
    expect(screen.getAllByText("1 match")).toHaveLength(2);
    expect(screen.getByText("0 matches · 1 Bye")).toBeTruthy();

    // Open Add Team Match dialog and verify Select controls & Escape focus return.
    const addBtn = screen.getByRole("button", { name: "Add Team Match" });
    addBtn.focus();
    await user.keyboard("{Enter}");
    const addDialog = await screen.findByRole("dialog");
    expect(addDialog.isConnected).toBe(true);
    expect(screen.getByRole("combobox", { name: "League Day" }).isConnected).toBe(true);
    expect(screen.getByRole("combobox", { name: "Team A" }).isConnected).toBe(true);
    expect(screen.getByRole("combobox", { name: "Team B" }).isConnected).toBe(true);

    await user.keyboard("{Escape}");
    await waitFor(() => {
      expect(screen.queryByRole("dialog")).toBeNull();
    });
    expect(document.activeElement).toBe(addBtn);

    // Open Swap Teams dialog for Day 1.
    const swapBtns = screen.getAllByRole("button", { name: "Swap Teams" });
    await user.click(swapBtns[0]);
    expect(await screen.findByRole("dialog")).toBeTruthy();
    expect(screen.getByRole("combobox", { name: "First Team" }).isConnected).toBe(true);
    expect(screen.getByRole("combobox", { name: "Second Team" }).isConnected).toBe(true);
    await user.keyboard("{Escape}");
    await waitFor(() => {
      expect(screen.queryByRole("dialog")).toBeNull();
    });

    // Open Regenerate confirmation AlertDialog.
    const regenBtn = screen.getByRole("button", { name: "Regenerate round-robin" });
    await user.click(regenBtn);
    const alertDialog = await screen.findByRole("alertdialog");
    expect(alertDialog.isConnected).toBe(true);
    await user.click(screen.getByRole("button", { name: "Cancel" }));
    await waitFor(() => {
      expect(screen.queryByRole("alertdialog")).toBeNull();
    });
  });
});
