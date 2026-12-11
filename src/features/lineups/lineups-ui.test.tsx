import { render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { describe, expect, it, vi } from "vite-plus/test";
import type { LeagueDayPlayerAvailability } from "#/features/availability/availability.server.ts";
import type {
  LeagueDayLineupDetail,
  LineupSlot,
  LineupSlotPlayer,
} from "#/features/lineups/lineups.server.ts";
import type { PlayerGender } from "#/server/schema.ts";
import { LeagueDayLineupWorkspace } from "./components/league-day-lineup-workspace.tsx";
import {
  PlayerAssignmentCard,
  PublishedLineupDetails,
} from "./components/published-lineup-display.tsx";

const { mockAutoSuggestLineupFn } = vi.hoisted(() => ({
  mockAutoSuggestLineupFn: vi.fn(),
}));

vi.mock("#/features/lineups/lineups.functions.ts", async (importOriginal) =>
  Object.assign({}, await importOriginal(), {
    autoSuggestLineupFn: mockAutoSuggestLineupFn,
  }),
);

function makePlayer(
  id: string,
  name: string,
  response: "yes" | "maybe" | "no" | null,
  teamId: string | null = null,
  teamName: string | null = null,
  gender: PlayerGender = "not_set",
): LeagueDayPlayerAvailability {
  return {
    playerId: id,
    name,
    skillLabel: "4.0",
    gender,
    teamId,
    teamName,
    preferredChannel: "email",
    email: `${id}@example.com`,
    phone: null,
    smsOptedOut: false,
    emailOptedOut: false,
    response,
    respondedAt: response ? new Date("2026-05-01T14:00:00.000Z") : null,
    deliveryStatus: "sent",
    channelDeliveries: [],
  };
}

function buildTeamLineupDetail(overrides?: Partial<LeagueDayLineupDetail>): LeagueDayLineupDetail {
  const players = [
    makePlayer("p-a1", "Alice Alpha", "yes", "team-a", "Alpha"),
    makePlayer("p-a2", "Amy Alpha", "maybe", "team-a", "Alpha"),
    makePlayer("p-b1", "Bob Beta", "yes", "team-b", "Beta"),
    makePlayer("p-b2", "Ben Beta", null, "team-b", "Beta"),
    makePlayer("p-a3", "Aria Alpha", "no", "team-a", "Alpha"),
  ];

  return {
    league: {
      id: "league-1",
      name: "Wednesday Team Doubles",
      discipline: "doubles",
      format: "team",
      genderCategory: "open",
      timezone: "America/New_York",
      defaultAskDaysBefore: 5,
      defaultReminderDaysBefore: 2,
      defaultVenue: "Oakridge Tennis Center",
      defaultCourtSlots: [
        { court: "Court 1", startTime: "18:30" },
        { court: "Court 2", startTime: "19:45" },
      ],
      teamLinesPerMatch: 1,
    },
    season: {
      id: "season-1",
      name: "Spring 2026",
      startDate: "2026-05-06",
      endDate: "2026-05-27",
    },
    leagueDay: {
      id: "day-1",
      date: "2026-05-06",
      formattedDate: "Wed, May 6",
      timezoneAbbr: "EDT",
      venue: "Oakridge Tennis Center",
      courtSlots: [
        { court: "Court 1", startTime: "18:30", formattedTime: "6:30 PM EDT" },
        { court: "Court 2", startTime: "19:45", formattedTime: "7:45 PM EDT" },
      ],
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
    },
    availability: {
      counts: {
        totalRoster: 5,
        yes: 2,
        maybe: 1,
        no: 1,
        nonResponder: 1,
        sent: 5,
        failed: 0,
        optedOut: 0,
      },
      groups: {
        yes: [players[0], players[2]],
        maybe: [players[1]],
        no: [players[4]],
        nonResponder: [players[3]],
      },
      players,
    },
    teamMatches: [
      {
        id: "tm-1",
        teamA: { id: "team-a", name: "Alpha" },
        teamB: { id: "team-b", name: "Beta" },
        sortOrder: 0,
        lines: [
          {
            matchId: "m-1",
            lineNumber: 1,
            label: "Doubles 1",
            court: "Court 1",
            startTime: "18:30",
            formattedTime: "6:30 PM EDT",
            sideASlots: [
              {
                slotId: "s-1",
                side: "a",
                position: 1,
                status: "assigned",
                isSub: false,
                player: { id: "p-a1", name: "Alice Alpha", skillLabel: "4.0", gender: "woman" },
                availability: "yes",
                droppedOutPlayer: null,
                droppedOutAt: null,
                pendingInvite: null,
              },
              {
                slotId: "s-2",
                side: "a",
                position: 2,
                status: "empty",
                isSub: false,
                player: null,
                availability: null,
                droppedOutPlayer: null,
                droppedOutAt: null,
                pendingInvite: null,
              },
            ],
            sideBSlots: [
              {
                slotId: "s-3",
                side: "b",
                position: 1,
                status: "assigned",
                isSub: false,
                player: { id: "p-b1", name: "Bob Beta", skillLabel: "4.0", gender: "man" },
                availability: "yes",
                droppedOutPlayer: null,
                droppedOutAt: null,
                pendingInvite: null,
              },
              {
                slotId: "s-4",
                side: "b",
                position: 2,
                status: "empty",
                isSub: false,
                player: null,
                availability: null,
                droppedOutPlayer: null,
                droppedOutAt: null,
                pendingInvite: null,
              },
            ],
          },
        ],
      },
    ],
    teamByes: [],
    poolMatches: [],
    poolByes: [],
    needsSubSlots: [],
    subCandidates: [],
    ...overrides,
  };
}

function buildPoolLineupDetail(overrides?: Partial<LeagueDayLineupDetail>): LeagueDayLineupDetail {
  const players = [
    makePlayer("p-1", "Pool One", "yes"),
    makePlayer("p-2", "Pool Two", "yes"),
    makePlayer("p-3", "Pool Three", "yes"),
    makePlayer("p-4", "Pool Four", "yes"),
    makePlayer("p-5", "Pool Five", "yes"),
  ];

  return {
    league: {
      id: "league-pool",
      name: "Thursday Pool Singles",
      discipline: "singles",
      format: "pool",
      genderCategory: "open",
      timezone: "America/New_York",
      defaultAskDaysBefore: 5,
      defaultReminderDaysBefore: 2,
      defaultVenue: "Oakridge Tennis Center",
      defaultCourtSlots: [{ court: "Court 1", startTime: "18:30" }],
      teamLinesPerMatch: null,
    },
    season: {
      id: "season-pool",
      name: "Spring 2026",
      startDate: "2026-05-07",
      endDate: "2026-05-28",
    },
    leagueDay: {
      id: "day-pool-1",
      date: "2026-05-07",
      formattedDate: "Thu, May 7",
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
      lineupStatus: "published",
      lineupPublishedAt: new Date("2026-05-05T12:00:00.000Z"),
      lineupUpdatedAt: new Date("2026-05-05T12:00:00.000Z"),
    },
    availability: {
      counts: {
        totalRoster: 5,
        yes: 5,
        maybe: 0,
        no: 0,
        nonResponder: 0,
        sent: 5,
        failed: 0,
        optedOut: 0,
      },
      groups: {
        yes: players,
        maybe: [],
        no: [],
        nonResponder: [],
      },
      players,
    },
    teamMatches: [],
    teamByes: [],
    poolMatches: [
      {
        matchId: "pm-1",
        sortOrder: 0,
        court: "Court 1",
        startTime: "18:30",
        formattedTime: "6:30 PM EDT",
        sideASlots: [
          {
            slotId: "ps-1",
            side: "a",
            position: 1,
            status: "assigned",
            isSub: false,
            player: { id: "p-1", name: "Pool One", skillLabel: "4.0", gender: "man" },
            availability: "yes",
            droppedOutPlayer: null,
            droppedOutAt: null,
            pendingInvite: null,
          },
        ],
        sideBSlots: [
          {
            slotId: "ps-2",
            side: "b",
            position: 1,
            status: "assigned",
            isSub: false,
            player: { id: "p-2", name: "Pool Two", skillLabel: "4.0", gender: "woman" },
            availability: "yes",
            droppedOutPlayer: null,
            droppedOutAt: null,
            pendingInvite: null,
          },
        ],
      },
    ],
    poolByes: [{ playerId: "p-5", name: "Pool Five", skillLabel: "4.0", availability: "yes" }],
    needsSubSlots: [],
    subCandidates: [],
    ...overrides,
  };
}

function assignedSlot(
  slotId: string,
  side: "a" | "b",
  position: number,
  player: LineupSlotPlayer,
): LineupSlot {
  return {
    slotId,
    side,
    position,
    status: "assigned",
    isSub: false,
    player,
    availability: "yes",
    droppedOutPlayer: null,
    droppedOutAt: null,
    pendingInvite: null,
  };
}

function emptySlot(slotId: string, side: "a" | "b", position: number): LineupSlot {
  return {
    slotId,
    side,
    position,
    status: "empty",
    isSub: false,
    player: null,
    availability: null,
    droppedOutPlayer: null,
    droppedOutAt: null,
    pendingInvite: null,
  };
}

const mixedTeamPlayers = [
  makePlayer("p-adam", "Adam Alpha", "yes", "team-a", "Alpha", "man"),
  makePlayer("p-alan", "Alan Alpha", "yes", "team-a", "Alpha", "man"),
  makePlayer("p-bea", "Bea Beta", "yes", "team-b", "Beta", "woman"),
  makePlayer("p-brie", "Brie Beta", "yes", "team-b", "Beta", "woman"),
  makePlayer("p-nora", "Nora NotSet", "yes", "team-b", "Beta", "not_set"),
];

function buildMixedTeamLineupDetail(
  overrides?: Partial<LeagueDayLineupDetail>,
): LeagueDayLineupDetail {
  return {
    league: {
      id: "league-mixed-team",
      name: "Mixed Team Doubles",
      discipline: "doubles",
      format: "team",
      genderCategory: "mixed",
      timezone: "America/New_York",
      defaultAskDaysBefore: 5,
      defaultReminderDaysBefore: 2,
      defaultVenue: "Oakridge Tennis Center",
      defaultCourtSlots: [{ court: "Court 1", startTime: "18:30" }],
      teamLinesPerMatch: 1,
    },
    season: {
      id: "season-mixed",
      name: "Spring 2026",
      startDate: "2026-05-06",
      endDate: "2026-05-27",
    },
    leagueDay: {
      id: "day-mixed",
      date: "2026-05-06",
      formattedDate: "Wed, May 6",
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
    },
    availability: {
      counts: {
        totalRoster: 5,
        yes: 5,
        maybe: 0,
        no: 0,
        nonResponder: 0,
        sent: 5,
        failed: 0,
        optedOut: 0,
      },
      groups: { yes: mixedTeamPlayers, maybe: [], no: [], nonResponder: [] },
      players: mixedTeamPlayers,
    },
    teamMatches: [
      {
        id: "tm-mixed",
        teamA: { id: "team-a", name: "Alpha" },
        teamB: { id: "team-b", name: "Beta" },
        sortOrder: 0,
        lines: [
          {
            matchId: "m-mixed-1",
            lineNumber: 1,
            label: "Doubles 1",
            court: "Court 1",
            startTime: "18:30",
            formattedTime: "6:30 PM EDT",
            sideASlots: [
              assignedSlot("ms-1", "a", 1, {
                id: "p-adam",
                name: "Adam Alpha",
                skillLabel: "4.0",
                gender: "man",
              }),
              assignedSlot("ms-2", "a", 2, {
                id: "p-alan",
                name: "Alan Alpha",
                skillLabel: "4.0",
                gender: "man",
              }),
            ],
            sideBSlots: [
              assignedSlot("ms-3", "b", 1, {
                id: "p-bea",
                name: "Bea Beta",
                skillLabel: "4.0",
                gender: "woman",
              }),
              emptySlot("ms-4", "b", 2),
            ],
          },
        ],
      },
    ],
    teamByes: [],
    poolMatches: [],
    poolByes: [],
    needsSubSlots: [],
    subCandidates: [],
    ...overrides,
  };
}

const mixedPoolPlayers = [
  makePlayer("p-adam", "Adam Pool", "yes", null, null, "man"),
  makePlayer("p-abe", "Abe Pool", "yes", null, null, "man"),
  makePlayer("p-bea", "Bea Pool", "yes", null, null, "woman"),
  makePlayer("p-brie", "Brie Pool", "yes", null, null, "woman"),
  makePlayer("p-nora", "Nora NotSet", "yes", null, null, "not_set"),
];

function buildMixedPoolLineupDetail(): LeagueDayLineupDetail {
  return {
    league: {
      id: "league-mixed-pool",
      name: "Mixed Pool Doubles",
      discipline: "doubles",
      format: "pool",
      genderCategory: "mixed",
      timezone: "America/New_York",
      defaultAskDaysBefore: 5,
      defaultReminderDaysBefore: 2,
      defaultVenue: "Oakridge Tennis Center",
      defaultCourtSlots: [{ court: "Court 1", startTime: "18:30" }],
      teamLinesPerMatch: null,
    },
    season: {
      id: "season-mixed-pool",
      name: "Spring 2026",
      startDate: "2026-05-07",
      endDate: "2026-05-28",
    },
    leagueDay: {
      id: "day-mixed-pool",
      date: "2026-05-07",
      formattedDate: "Thu, May 7",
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
    },
    availability: {
      counts: {
        totalRoster: 5,
        yes: 5,
        maybe: 0,
        no: 0,
        nonResponder: 0,
        sent: 5,
        failed: 0,
        optedOut: 0,
      },
      groups: { yes: mixedPoolPlayers, maybe: [], no: [], nonResponder: [] },
      players: mixedPoolPlayers,
    },
    teamMatches: [],
    teamByes: [],
    poolMatches: [
      {
        matchId: "pm-mixed-1",
        sortOrder: 0,
        court: "Court 1",
        startTime: "18:30",
        formattedTime: "6:30 PM EDT",
        sideASlots: [
          assignedSlot("mps-1", "a", 1, {
            id: "p-adam",
            name: "Adam Pool",
            skillLabel: "4.0",
            gender: "man",
          }),
          emptySlot("mps-2", "a", 2),
        ],
        sideBSlots: [
          assignedSlot("mps-3", "b", 1, {
            id: "p-bea",
            name: "Bea Pool",
            skillLabel: "4.0",
            gender: "woman",
          }),
          assignedSlot("mps-4", "b", 2, {
            id: "p-brie",
            name: "Brie Pool",
            skillLabel: "4.0",
            gender: "woman",
          }),
        ],
      },
    ],
    poolByes: [],
    needsSubSlots: [],
    subCandidates: [],
  };
}

describe("Mixed-pairing warnings in the Lineup builder", () => {
  it("warns inline on a non-mixed Team Line and an open spot, then summarises both without blocking Publish & Notify", async () => {
    const user = userEvent.setup();
    render(
      <LeagueDayLineupWorkspace
        detail={buildMixedTeamLineupDetail()}
        onRefresh={vi.fn(async () => {})}
      />,
    );

    expect(
      screen.getByText(/Alpha isn't one Man and one Woman \(Adam Alpha & Alan Alpha\)/i)
        .isConnected,
    ).toBe(true);
    expect(screen.getByText(/Beta needs a Man to complete the mixed pair/i).isConnected).toBe(true);
    // The builder names left-out Not set Players so the Organizer can fix them before publishing.
    expect(screen.getByText(/Gender Not set, not in a Lineup: Nora NotSet/i).isConnected).toBe(
      true,
    );

    await user.click(screen.getByRole("button", { name: "Publish Lineup" }));
    await waitFor(() => {
      expect(screen.getByRole("dialog").isConnected).toBe(true);
    });

    expect(screen.getByText(/Mixed pairing warnings/i).isConnected).toBe(true);
    expect(
      screen.getByText(/Alpha vs Beta · Doubles 1: Alpha isn't one Man and one Woman/i).isConnected,
    ).toBe(true);
    expect(
      screen.getByText(/Alpha vs Beta · Doubles 1: Beta needs a Man to complete the mixed pair/i)
        .isConnected,
    ).toBe(true);
    expect(
      within(screen.getByRole("dialog")).getByText(/Gender Not set, not in a Lineup: Nora NotSet/i)
        .isConnected,
    ).toBe(true);

    const publishButton = screen.getByRole("button", { name: /Publish & Notify/i });
    expect(publishButton.hasAttribute("disabled")).toBe(false);
  });

  it("warns inline on a non-mixed Pool Match and an open spot that needs a Woman", () => {
    render(
      <LeagueDayLineupWorkspace
        detail={buildMixedPoolLineupDetail()}
        onRefresh={vi.fn(async () => {})}
      />,
    );

    expect(screen.getByText(/Side A needs a Woman to complete the mixed pair/i).isConnected).toBe(
      true,
    );
    expect(
      screen.getByText(/Side B isn't one Man and one Woman \(Bea Pool & Brie Pool\)/i).isConnected,
    ).toBe(true);
    // The unplaced Not set Player is a builder-level notice, not a Match card warning.
    expect(screen.getByText(/Gender Not set, not in a Lineup: Nora NotSet/i).isConnected).toBe(
      true,
    );
  });

  it("renders no Mixed warnings in an Open League, in the builder or the publish dialog", async () => {
    const user = userEvent.setup();
    render(
      <LeagueDayLineupWorkspace
        detail={buildMixedTeamLineupDetail({
          league: { ...buildMixedTeamLineupDetail().league, genderCategory: "open" },
        })}
        onRefresh={vi.fn(async () => {})}
      />,
    );

    expect(screen.queryByText(/one Man and one Woman/i)).toBeNull();
    expect(screen.queryByText(/complete the mixed pair/i)).toBeNull();

    await user.click(screen.getByRole("button", { name: "Publish Lineup" }));
    await waitFor(() => {
      expect(screen.getByRole("dialog").isConnected).toBe(true);
    });
    expect(screen.queryByText(/Mixed pairing warnings/i)).toBeNull();
    expect(screen.queryByText(/Gender Not set, not in a Lineup/i)).toBeNull();
  });
});

describe("LeagueDayLineupWorkspace & PublishedLineupDisplay UI controls (@ui-sdk/react)", () => {
  it("renders Availability groups alongside Team Match Lines, lets Organizers assign Players and open Publish Dialog with Bye option, and highlights Needs Sub alerts", async () => {
    const user = userEvent.setup();
    const detail = buildTeamLineupDetail({
      needsSubSlots: [
        {
          slotId: "s-2",
          matchId: "m-1",
          matchLabel: "Alpha vs Beta · Doubles 1",
          side: "a",
          position: 2,
          droppedOutPlayerId: "p-a3",
          droppedOutPlayerName: "Aria Alpha",
          droppedOutAt: new Date("2026-05-05T15:00:00.000Z"),
          pendingInvite: null,
          neededGender: null,
        },
      ],
    });
    detail.teamMatches[0].lines[0].sideASlots[1] = {
      slotId: "s-2",
      side: "a",
      position: 2,
      status: "needs_sub",
      isSub: false,
      player: null,
      availability: null,
      droppedOutPlayer: { id: "p-a3", name: "Aria Alpha" },
      droppedOutAt: new Date("2026-05-05T15:00:00.000Z"),
      pendingInvite: null,
    };

    render(<LeagueDayLineupWorkspace detail={detail} onRefresh={vi.fn(async () => {})} />);

    // Displays Yes, Maybe, No, Non-responder groups alongside Team Lines.
    expect(screen.getByRole("heading", { name: /Yes \(2\)/i }).isConnected).toBe(true);
    expect(screen.getByRole("heading", { name: /Maybe \(Unconfirmed\) \(1\)/i }).isConnected).toBe(
      true,
    );
    expect(screen.getByRole("heading", { name: /Non-responders \(1\)/i }).isConnected).toBe(true);
    expect(screen.getByRole("heading", { name: /No \(1\)/i }).isConnected).toBe(true);
    expect(screen.getAllByText("Doubles 1").length).toBeGreaterThanOrEqual(1);

    // Needs Sub alert banner and slot state are surfaced.
    expect(screen.getByText(/1 slot needs a Sub after dropout/i).isConnected).toBe(true);
    expect(screen.getByText(/Needs Sub \(Aria Alpha dropped out\)/i).isConnected).toBe(true);

    // Manually assign Maybe player Amy Alpha into Alpha Player 2 slot via Select keyboard navigation.
    const slotTrigger = screen.getByRole("combobox", { name: "Doubles 1 Alpha Player 2" });
    await user.click(slotTrigger);
    await waitFor(() => {
      expect(screen.getByRole("option", { name: /Amy Alpha \[Maybe\]/i }).isConnected).toBe(true);
    });
    await user.click(screen.getByRole("option", { name: /Amy Alpha \[Maybe\]/i }));
    expect(screen.getByText("Maybe (unconfirmed)").isConnected).toBe(true);

    // Open Publish Dialog and toggle "Also notify Players on a Bye" checkbox via Space/click.
    await user.click(screen.getByRole("button", { name: "Publish Lineup" }));
    await waitFor(() => {
      expect(screen.getByRole("dialog").isConnected).toBe(true);
    });
    expect(screen.getByText(/Manual Maybe placement: Amy Alpha/i).isConnected).toBe(true);

    const byeCheckbox = screen.getByRole("checkbox", { name: /Also notify Players on a Bye/i });
    expect(byeCheckbox.getAttribute("aria-checked")).toBe("false");
    await user.click(byeCheckbox);
    expect(byeCheckbox.getAttribute("aria-checked")).toBe("true");

    await user.keyboard("{Escape}");
    await waitFor(() => {
      expect(screen.queryByRole("dialog")).toBeNull();
    });
  });

  it("renders Pool court slots + Bye section and opens post-publish Change Notification scope RadioGroup with keyboard navigation", async () => {
    const user = userEvent.setup();
    const detail = buildPoolLineupDetail();

    render(<LeagueDayLineupWorkspace detail={detail} onRefresh={vi.fn(async () => {})} />);

    expect(screen.getAllByText("Court 1").length).toBeGreaterThanOrEqual(1);
    expect(screen.getByRole("heading", { name: /Bye Players \(1\)/i }).isConnected).toBe(true);

    // Edit Side B slot to mark a dirty change so Save & Notify Changes becomes enabled.
    const sideBTrigger = screen.getByRole("combobox", {
      name: /Court 1 \(6:30 PM EDT\) Side B Player 1/i,
    });
    await user.click(sideBTrigger);
    await waitFor(() => {
      expect(screen.getByRole("option", { name: /Pool Three \[Yes\]/i }).isConnected).toBe(true);
    });
    await user.click(screen.getByRole("option", { name: /Pool Three \[Yes\]/i }));

    await user.click(screen.getByRole("button", { name: /Save & Notify Changes/i }));
    await waitFor(() => {
      expect(screen.getByRole("dialog").isConnected).toBe(true);
    });

    const affectedRadio = screen.getByRole("radio", { name: /Affected Match\(es\) only/i });
    const leagueRadio = screen.getByRole("radio", { name: /Whole League/i });
    expect(affectedRadio.getAttribute("aria-checked")).toBe("true");
    // "Whole Team(s)" is hidden in Pool format.
    expect(screen.queryByRole("radio", { name: /Whole Team/i })).toBeNull();

    affectedRadio.focus();
    await user.keyboard("{ArrowDown}");
    expect(document.activeElement).toBe(leagueRadio);
    expect(leagueRadio.getAttribute("aria-checked")).toBe("true");
  });

  it("renders PlayerAssignmentCard and PublishedLineupDetails with court/time/partner/opponents/Needs Sub and zero contact info", () => {
    render(
      <div>
        <PlayerAssignmentCard
          venue="Oakridge Tennis Center"
          assignment={{
            kind: "match",
            matchId: "m-1",
            lineLabel: "Doubles 1",
            teamMatchLabel: "Alpha vs Beta",
            court: "Court 1",
            startTime: "18:30",
            formattedTime: "6:30 PM EDT",
            partners: [
              {
                status: "needs_sub",
                isSub: false,
                id: null,
                name: null,
                skillLabel: null,
              },
            ],
            opponents: [
              {
                status: "assigned",
                isSub: false,
                id: "p-b1",
                name: "Bob Beta",
                skillLabel: "4.0",
              },
            ],
          }}
        />
        <PublishedLineupDetails
          format="pool"
          publishedLineup={{
            publishedAt: new Date("2026-05-05T12:00:00.000Z"),
            teamMatchLines: [],
            poolMatches: [
              {
                matchId: "pm-1",
                sortOrder: 0,
                court: "Court 2",
                startTime: "19:45",
                formattedTime: "7:45 PM EDT",
                sideASlots: [
                  {
                    side: "a",
                    position: 1,
                    status: "assigned",
                    isSub: false,
                    player: { id: "p-1", name: "Pool One", skillLabel: "4.0" },
                  },
                ],
                sideBSlots: [
                  {
                    side: "b",
                    position: 1,
                    status: "needs_sub",
                    isSub: false,
                    player: null,
                  },
                ],
              },
            ],
            poolByes: [{ id: "p-5", name: "Pool Five", skillLabel: "3.5" }],
          }}
        />
      </div>,
    );

    expect(screen.getByText(/Your Published Lineup · Doubles 1/i).isConnected).toBe(true);
    expect(screen.getByText(/Court 1 · 6:30 PM EDT/i).isConnected).toBe(true);
    expect(screen.getByText(/Bob Beta \(4\.0\)/i).isConnected).toBe(true);
    expect(screen.getByText("Court 2").isConnected).toBe(true);
    expect(screen.getByText("7:45 PM EDT").isConnected).toBe(true);
    expect(screen.getAllByText("Needs Sub").length).toBeGreaterThanOrEqual(1);
    expect(screen.getByText("Pool Five").isConnected).toBe(true);
  });

  it("opens SubWorkflowDialog from open/Needs Sub slots and displays Pending invite and Sub-filled badges", async () => {
    const user = userEvent.setup();
    const detail = buildTeamLineupDetail({
      league: { ...buildTeamLineupDetail().league, genderCategory: "mixed" },
      subCandidates: [
        {
          playerId: "sub-eve",
          name: "Eve Sub",
          skillLabel: "4.0",
          source: "sub_list",
          teamId: null,
          teamName: null,
          isOnBye: false,
          availability: null,
          preferredChannel: "email",
          hasReachableContact: true,
          gender: "woman",
        },
      ],
    });
    detail.teamMatches[0].lines[0].sideASlots[1] = {
      slotId: "s-2",
      side: "a",
      position: 2,
      status: "needs_sub",
      isSub: false,
      player: null,
      availability: null,
      droppedOutPlayer: { id: "p-a3", name: "Aria Alpha" },
      droppedOutAt: new Date("2026-05-05T15:00:00.000Z"),
      pendingInvite: {
        inviteId: "inv-1",
        candidatePlayerId: "sub-eve",
        candidateName: "Eve Sub",
        candidateSkillLabel: "4.0",
        isSubList: true,
        isGuest: false,
        createdAt: new Date("2026-05-05T15:10:00.000Z"),
      },
    };
    detail.teamMatches[0].lines[0].sideBSlots[1] = {
      slotId: "s-4",
      side: "b",
      position: 2,
      status: "assigned",
      isSub: true,
      player: { id: "sub-dan", name: "Dan Sub", skillLabel: "3.5", gender: "man" },
      availability: null,
      droppedOutPlayer: null,
      droppedOutAt: null,
      pendingInvite: null,
    };

    render(<LeagueDayLineupWorkspace detail={detail} onRefresh={vi.fn(async () => {})} />);

    expect(screen.getByText(/Pending invite:/i).isConnected).toBe(true);
    expect(screen.getByText("Sub-filled").isConnected).toBe(true);

    const subBtn = screen.getByRole("button", { name: "Sub for Doubles 1 Alpha Player 2" });
    await user.click(subBtn);
    await waitFor(() => {
      expect(screen.getByRole("dialog").isConnected).toBe(true);
    });
    expect(screen.getByText("Fill Spot with Sub").isConnected).toBe(true);
    // Side A's other Player is a Woman, so the workspace tells the dialog a Man is needed.
    expect(screen.getByText(/Eve Sub is a Woman; this spot needs a Man/i).isConnected).toBe(true);
  });

  it("renders Auto-suggest button in draft mode, triggers keyboard-accessible draft suggestion without publishing, disables when no Yes players, and hides when published", async () => {
    const user = userEvent.setup();
    const emptyYesDetail = buildPoolLineupDetail({
      leagueDay: {
        ...buildPoolLineupDetail().leagueDay,
        lineupStatus: "draft",
        lineupPublishedAt: null,
        lineupUpdatedAt: null,
      },
      availability: {
        counts: {
          totalRoster: 2,
          yes: 0,
          maybe: 1,
          no: 1,
          nonResponder: 0,
          sent: 2,
          failed: 0,
          optedOut: 0,
        },
        groups: {
          yes: [],
          maybe: [makePlayer("p-m", "Maybe Player", "maybe")],
          no: [makePlayer("p-n", "No Player", "no")],
          nonResponder: [],
        },
        players: [makePlayer("p-m", "Maybe Player", "maybe"), makePlayer("p-n", "No Player", "no")],
      },
      poolMatches: [
        {
          matchId: null,
          sortOrder: 0,
          court: "Court 1",
          startTime: "18:30",
          formattedTime: "6:30 PM EDT",
          sideASlots: [
            {
              slotId: null,
              side: "a",
              position: 1,
              status: "empty",
              isSub: false,
              player: null,
              availability: null,
              droppedOutPlayer: null,
              droppedOutAt: null,
              pendingInvite: null,
            },
          ],
          sideBSlots: [
            {
              slotId: null,
              side: "b",
              position: 1,
              status: "empty",
              isSub: false,
              player: null,
              availability: null,
              droppedOutPlayer: null,
              droppedOutAt: null,
              pendingInvite: null,
            },
          ],
        },
      ],
      poolByes: [],
    });

    const { rerender } = render(
      <LeagueDayLineupWorkspace detail={emptyYesDetail} onRefresh={vi.fn(async () => {})} />,
    );

    const disabledSuggestBtn = screen.getByRole("button", { name: "Auto-suggest" });
    expect(disabledSuggestBtn.hasAttribute("disabled")).toBe(true);
    expect(disabledSuggestBtn.hasAttribute("data-disabled")).toBe(true);

    // With Yes players available in draft mode, Auto-suggest is enabled and activatable by keyboard.
    const draftPoolDetail = buildPoolLineupDetail({
      leagueDay: {
        ...buildPoolLineupDetail().leagueDay,
        lineupStatus: "draft",
        lineupPublishedAt: null,
        lineupUpdatedAt: null,
      },
    });
    mockAutoSuggestLineupFn.mockReset();
    mockAutoSuggestLineupFn.mockResolvedValueOnce(draftPoolDetail);
    const onRefresh = vi.fn(async () => {});

    rerender(<LeagueDayLineupWorkspace detail={draftPoolDetail} onRefresh={onRefresh} />);

    const suggestBtn = screen.getByRole("button", { name: "Auto-suggest" });
    expect(suggestBtn.hasAttribute("disabled")).toBe(false);
    expect(suggestBtn.hasAttribute("data-disabled")).toBe(false);
    suggestBtn.focus();
    expect(document.activeElement).toBe(suggestBtn);
    await user.keyboard("{Enter}");

    await waitFor(() => {
      expect(mockAutoSuggestLineupFn).toHaveBeenCalledWith({
        data: {
          leagueId: "league-pool",
          seasonId: "season-pool",
          leagueDayId: "day-pool-1",
          poolCourtSlots: [{ court: "Court 1", startTime: "18:30" }],
        },
      });
    });
    expect(onRefresh).toHaveBeenCalledTimes(1);
    expect(screen.getByRole("status").textContent).toContain(
      "Auto-suggest populated a draft Lineup",
    );
    expect(screen.getByRole("button", { name: "Publish Lineup" }).isConnected).toBe(true);

    // When published, Auto-suggest button is hidden.
    const publishedDetail = buildPoolLineupDetail();
    rerender(<LeagueDayLineupWorkspace detail={publishedDetail} onRefresh={onRefresh} />);
    expect(screen.queryByRole("button", { name: "Auto-suggest" })).toBeNull();
  });

  it("renders aggregate notification delivery counts and per-player delivery failure error reasons", () => {
    const failedPlayer: LeagueDayPlayerAvailability = {
      ...makePlayer("p-fail", "Frank Failed", null, "team-a", "Alpha"),
      preferredChannel: "both",
      phone: "555-123-4567",
      deliveryStatus: "failed",
      channelDeliveries: [
        {
          channel: "email",
          recipient: "frank@example.com",
          notificationType: "availability_ask",
          status: "sent",
          sentAt: new Date("2026-05-01T14:00:00.000Z"),
          error: null,
        },
        {
          channel: "sms",
          recipient: "555-123-4567",
          notificationType: "availability_ask",
          status: "failed",
          sentAt: null,
          error: "Carrier rejected unreachable number",
        },
      ],
    };
    const optedOutPlayer: LeagueDayPlayerAvailability = {
      ...makePlayer("p-stop", "Olive OptedOut", null, "team-b", "Beta"),
      preferredChannel: "sms",
      phone: "555-999-0000",
      email: null,
      smsOptedOut: true,
      deliveryStatus: "opted_out",
      channelDeliveries: [
        {
          channel: "sms",
          recipient: "555-999-0000",
          notificationType: "availability_ask",
          status: "opted_out",
          sentAt: null,
          error: null,
        },
      ],
    };

    const detail = buildTeamLineupDetail({
      availability: {
        counts: {
          totalRoster: 3,
          yes: 1,
          maybe: 0,
          no: 0,
          nonResponder: 2,
          sent: 1,
          failed: 1,
          optedOut: 1,
        },
        groups: {
          yes: [makePlayer("p-a1", "Alice Alpha", "yes", "team-a", "Alpha")],
          maybe: [],
          no: [],
          nonResponder: [failedPlayer, optedOutPlayer],
        },
        players: [
          makePlayer("p-a1", "Alice Alpha", "yes", "team-a", "Alpha"),
          failedPlayer,
          optedOutPlayer,
        ],
      },
    });

    render(<LeagueDayLineupWorkspace detail={detail} onRefresh={vi.fn(async () => {})} />);

    const summary = screen.getByLabelText("Notification delivery summary");
    expect(summary.textContent).toContain("Sent: 1");
    expect(summary.textContent).toContain("Failed: 1");
    expect(summary.textContent).toContain("Opted out / STOP: 1");
    expect(screen.getByText("SMS error: Carrier rejected unreachable number").isConnected).toBe(
      true,
    );
  });
});
