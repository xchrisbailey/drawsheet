import { render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { settle } from "@ui-sdk/core/testing";
import { beforeEach, describe, expect, it, vi } from "vite-plus/test";
import type { LeagueDayLineupDetail } from "#/features/lineups/lineups.server.ts";
import { LeagueDayLineupWorkspace } from "#/features/lineups/components/league-day-lineup-workspace.tsx";
import type { LeagueDayRainoutResult } from "#/features/seasons/seasons.server.ts";
import { RainoutLeagueDayDialog } from "./components/rainout-league-day-dialog.tsx";

const { cancelLeagueDayFnMock, rescheduleLeagueDayFnMock } = vi.hoisted(() => ({
  cancelLeagueDayFnMock: vi.fn(),
  rescheduleLeagueDayFnMock: vi.fn(),
}));

vi.mock("#/features/seasons/seasons.functions.ts", () => ({
  cancelLeagueDayFn: cancelLeagueDayFnMock,
  rescheduleLeagueDayFn: rescheduleLeagueDayFnMock,
}));

function buildLineupDetail(
  dayOverrides?: Partial<LeagueDayLineupDetail["leagueDay"]>,
): LeagueDayLineupDetail {
  return {
    league: {
      id: "league-1",
      name: "Tuesday Night Doubles",
      discipline: "doubles",
      format: "team",
      genderCategory: "open",
      timezone: "America/New_York",
      defaultAskDaysBefore: 5,
      defaultReminderDaysBefore: 2,
      defaultVenue: "Oakridge Tennis Center",
      defaultCourtSlots: [{ court: "Court 1", startTime: "18:30" }],
      teamLinesPerMatch: 1,
    },
    season: {
      id: "season-1",
      name: "Spring 2026",
      startDate: "2026-05-05",
      endDate: "2026-05-26",
    },
    leagueDay: {
      id: "day-1",
      date: "2026-05-05",
      formattedDate: "Tue, May 5, 2026",
      timezoneAbbr: "EDT",
      venue: "Oakridge Tennis Center",
      courtSlots: [{ court: "Court 1", startTime: "18:30", formattedTime: "6:30 PM EDT" }],
      status: "scheduled",
      rescheduledFromDate: null,
      formattedRescheduledFromDate: null,
      notes: null,
      askSentAt: null,
      reminderSentAt: null,
      autoAskDispatchedAt: null,
      autoReminderDispatchedAt: null,
      lineupStatus: "draft",
      lineupPublishedAt: null,
      lineupUpdatedAt: null,
      ...dayOverrides,
    },
    availability: {
      counts: {
        totalRoster: 0,
        yes: 0,
        maybe: 0,
        no: 0,
        nonResponder: 0,
        sent: 0,
        failed: 0,
        optedOut: 0,
      },
      groups: {
        yes: [],
        maybe: [],
        no: [],
        nonResponder: [],
      },
      players: [],
    },
    teamMatches: [],
    teamByes: [],
    poolMatches: [],
    poolByes: [],
    needsSubSlots: [],
    subCandidates: [],
  };
}

function makeRainoutResult(status: "cancelled" | "rescheduled"): LeagueDayRainoutResult {
  const now = new Date("2026-05-04T15:00:00.000Z");
  return {
    leagueDay: {
      id: "day-1",
      seasonId: "season-1",
      leagueId: "league-1",
      date: status === "cancelled" ? "2026-05-05" : "2026-05-08",
      venue: status === "cancelled" ? "Oakridge Tennis Center" : "Riverside Indoor",
      courtSlots:
        status === "cancelled"
          ? [{ court: "Court 1", startTime: "18:30" }]
          : [{ court: "Indoor 1", startTime: "19:30" }],
      status,
      rescheduledFromDate: status === "cancelled" ? null : "2026-05-05",
      lineupStatus: "published",
      notes: "Rainout",
      isVenueOverridden: status === "rescheduled",
      isCourtSlotsOverridden: status === "rescheduled",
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
    recipientScope: "scheduled_players",
    targetedPlayers: 4,
    sentCount: 4,
    failedCount: 0,
    optedOutCount: 0,
    skippedOptedOutChannelCount: 0,
  };
}

describe("RainoutLeagueDayDialog & Lineup Workspace rainout controls (@ui-sdk/react)", () => {
  beforeEach(() => {
    cancelLeagueDayFnMock.mockReset();
    rescheduleLeagueDayFnMock.mockReset();
  });

  it("supports keyboard switching between Cancel and Reschedule, validates reschedule inputs, and submits rainout actions", async () => {
    const user = userEvent.setup();
    const onCompleted = vi.fn(async () => {});
    const onOpenChange = vi.fn();

    rescheduleLeagueDayFnMock.mockResolvedValue(makeRainoutResult("rescheduled"));

    render(
      <RainoutLeagueDayDialog
        open={true}
        onOpenChange={onOpenChange}
        leagueId="league-1"
        seasonId="season-1"
        timezone="America/New_York"
        leagueDefaults={{
          defaultVenue: "Oakridge Tennis Center",
          defaultCourtSlots: [{ court: "Court 1", startTime: "18:30" }],
        }}
        day={{
          id: "day-1",
          date: "2026-05-05",
          venue: "Oakridge Tennis Center",
          courtSlots: [{ court: "Court 1", startTime: "18:30" }],
          status: "scheduled",
          lineupStatus: "published",
          notes: null,
        }}
        onCompleted={onCompleted}
      />,
    );

    expect(screen.getByRole("dialog").isConnected).toBe(true);
    expect(
      screen.getByText(/Scheduled Players on the published Lineup will be notified immediately/i)
        .isConnected,
    ).toBe(true);

    const cancelOption = screen.getByRole("radio", { name: "Cancel League Day" });
    const rescheduleOption = screen.getByRole("radio", { name: "Reschedule" });
    expect(cancelOption.getAttribute("aria-checked")).toBe("true");
    expect(rescheduleOption.getAttribute("aria-checked")).toBe("false");

    // Keyboard ArrowRight switches SegmentedControl to Reschedule.
    cancelOption.focus();
    await user.keyboard("{ArrowRight}");
    await settle();
    expect(rescheduleOption.getAttribute("aria-checked")).toBe("true");

    // Clear venue to trigger validation error.
    const venueInput = screen.getByRole("textbox", { name: "Venue" });
    await user.clear(venueInput);
    await user.click(screen.getByRole("button", { name: "Reschedule & Notify" }));
    await waitFor(() => {
      expect(screen.getByText("Enter a venue name.").isConnected).toBe(true);
    });
    expect(rescheduleLeagueDayFnMock).not.toHaveBeenCalled();

    // Fill new venue, adjust court slot & submit.
    await user.type(venueInput, "Riverside Indoor");
    const dateInput = screen.getByLabelText("New date");
    await user.clear(dateInput);
    await user.type(dateInput, "2026-05-08");
    await user.click(screen.getByRole("button", { name: "Reschedule & Notify" }));

    await waitFor(() => {
      expect(rescheduleLeagueDayFnMock).toHaveBeenCalledWith({
        data: {
          leagueId: "league-1",
          seasonId: "season-1",
          leagueDayId: "day-1",
          date: "2026-05-08",
          venue: "Riverside Indoor",
          courtSlots: [{ court: "Court 1", startTime: "18:30" }],
          notes: null,
        },
      });
    });
    expect(onCompleted).toHaveBeenCalledTimes(1);
    expect(onOpenChange).toHaveBeenCalledWith(false);
  });

  it("opens from LeagueDayLineupWorkspace, shows Rescheduled origin badge, and defaults cancelled days to Reschedule", async () => {
    const user = userEvent.setup();
    cancelLeagueDayFnMock.mockResolvedValue(makeRainoutResult("cancelled"));

    const { rerender } = render(
      <LeagueDayLineupWorkspace
        detail={buildLineupDetail({
          status: "rescheduled",
          rescheduledFromDate: "2026-04-28",
          formattedRescheduledFromDate: "Tue, Apr 28, 2026",
        })}
        onRefresh={vi.fn(async () => {})}
      />,
    );

    expect(screen.getByText(/Rescheduled \(from Tue, Apr 28, 2026\)/i).isConnected).toBe(true);

    await user.click(screen.getByRole("button", { name: "Rainout / Reschedule" }));
    await waitFor(() => {
      expect(screen.getByRole("dialog").isConnected).toBe(true);
    });
    expect(
      screen.getByText(/Enrolled active Players on this Season's roster will be notified/i)
        .isConnected,
    ).toBe(true);

    await user.click(screen.getByRole("button", { name: "Cancel League Day & Notify" }));
    await waitFor(() => {
      expect(cancelLeagueDayFnMock).toHaveBeenCalledTimes(1);
    });

    // When day is cancelled, workspace disables Send ask / Publish but keeps Reschedule enabled.
    rerender(
      <LeagueDayLineupWorkspace
        detail={buildLineupDetail({ status: "cancelled" })}
        onRefresh={vi.fn(async () => {})}
      />,
    );
    expect(screen.getByText("Cancelled").isConnected).toBe(true);
    const rescheduleBtn = screen.getByRole("button", { name: "Reschedule" });
    expect(rescheduleBtn.hasAttribute("disabled")).toBe(false);
    await user.click(rescheduleBtn);
    await waitFor(() => {
      expect(screen.getByRole("dialog").isConnected).toBe(true);
    });
    const cancelRadio = screen.getByRole("radio", { name: "Cancel League Day" });
    expect(cancelRadio.getAttribute("aria-disabled")).toBe("true");
    expect(screen.getByRole("radio", { name: "Reschedule" }).getAttribute("aria-checked")).toBe(
      "true",
    );
  });
});
