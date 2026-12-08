import { render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { settle } from "@ui-sdk/core/testing";
import { describe, expect, it, vi } from "vite-plus/test";
import type { PlayerDayAssignment } from "#/features/availability/availability.server.ts";
import {
  PlayerAssignmentCard,
  PublishedLineupDetails,
} from "#/features/lineups/components/published-lineup-display.tsx";
import type { PublicPublishedLineup } from "#/features/seasons/seasons.server.ts";
import type {
  MatchScoreDialogActions,
  MatchScoreDialogTarget,
} from "./components/match-score-dialog.tsx";
import { MatchScoreDialog } from "./components/match-score-dialog.tsx";
import { SeasonStandingsCard } from "./components/season-standings-card.tsx";
import type {
  MatchResultAuditEntry,
  MatchResultSummary,
  SeasonStandings,
} from "./results.schema.ts";

function buildTarget(result: MatchResultSummary | null = null): MatchScoreDialogTarget {
  return {
    matchId: "match-1",
    title: "Alpha vs Beta · Doubles 1",
    subtitle: "Wed, May 6",
    sideALabel: "Alpha (Alice & Amy)",
    sideBLabel: "Beta (Bob & Ben)",
    result,
  };
}

function buildResultSummary(overrides?: Partial<MatchResultSummary>): MatchResultSummary {
  return {
    matchId: "match-1",
    outcome: "completed",
    winnerSide: "a",
    sets: [
      { sideAGames: 6, sideBGames: 4 },
      { sideAGames: 6, sideBGames: 3 },
    ],
    formattedScore: "6-4, 6-3",
    notes: null,
    isLocked: false,
    lockedAt: null,
    submittedByType: "player",
    submittedByName: "Alice Alpha",
    submittedAt: new Date("2026-05-06T20:00:00.000Z"),
    updatedByType: "player",
    updatedByName: "Alice Alpha",
    updatedAt: new Date("2026-05-06T20:00:00.000Z"),
    ...overrides,
  };
}

describe("match score entry and standings UI", () => {
  it("supports 3-set match tiebreak entry, lock checkbox, and audit display in organizer mode", async () => {
    const user = userEvent.setup();
    const savedResult = buildResultSummary({
      sets: [
        { sideAGames: 6, sideBGames: 4 },
        { sideAGames: 4, sideBGames: 6 },
        { sideAGames: 10, sideBGames: 7 },
      ],
      formattedScore: "6-4, 4-6, 10-7",
      isLocked: true,
    });

    const actions: MatchScoreDialogActions = {
      submitOrganizerResult: vi.fn(async () => savedResult),
      submitPlayerResult: vi.fn(async () => savedResult),
      clearResult: vi.fn(async () => undefined),
      loadAudit: vi.fn(
        async (): Promise<{
          result: MatchResultSummary | null;
          audit: Array<MatchResultAuditEntry>;
        }> => ({
          result: null,
          audit: [
            {
              id: "aud-1",
              action: "submitted",
              outcome: "completed",
              winnerSide: "a",
              sets: [{ sideAGames: 6, sideBGames: 4 }],
              formattedScore: "6-4",
              notes: null,
              actorType: "player",
              actorName: "Alice Alpha",
              createdAt: new Date("2026-05-06T20:00:00.000Z"),
            },
          ],
        }),
      ),
    };
    const onSaved = vi.fn(async () => undefined);
    const onOpenChange = vi.fn();

    render(
      <MatchScoreDialog
        open
        onOpenChange={onOpenChange}
        target={buildTarget(null)}
        mode="organizer"
        organizerContext={{
          leagueId: "league-1",
          seasonId: "season-1",
          timezone: "America/New_York",
        }}
        onSaved={onSaved}
        actions={actions}
      />,
    );

    await waitFor(() => {
      expect(screen.getByText("Score Audit Trail").isConnected).toBe(true);
    });

    await user.click(screen.getByRole("button", { name: /Add set/i }));

    await user.type(screen.getByLabelText("Set 1 Alpha (Alice & Amy) games"), "6");
    await user.type(screen.getByLabelText("Set 1 Beta (Bob & Ben) games"), "4");
    await user.type(screen.getByLabelText("Set 2 Alpha (Alice & Amy) games"), "4");
    await user.type(screen.getByLabelText("Set 2 Beta (Bob & Ben) games"), "6");
    await user.type(screen.getByLabelText("Set 3 Alpha (Alice & Amy) games"), "10");
    await user.type(screen.getByLabelText("Set 3 Beta (Bob & Ben) games"), "7");

    const lockCheckbox = screen.getByRole("checkbox");
    lockCheckbox.focus();
    await user.keyboard(" ");
    expect(lockCheckbox.getAttribute("aria-checked")).toBe("true");

    await user.click(screen.getByRole("button", { name: "Submit score" }));
    await settle();

    expect(actions.submitOrganizerResult).toHaveBeenCalledWith({
      leagueId: "league-1",
      seasonId: "season-1",
      matchId: "match-1",
      outcome: "completed",
      winnerSide: "a",
      sets: [
        { sideAGames: 6, sideBGames: 4 },
        { sideAGames: 4, sideBGames: 6 },
        { sideAGames: 10, sideBGames: 7 },
      ],
      notes: null,
      lock: true,
    });
    expect(onSaved).toHaveBeenCalledTimes(1);
    expect(onOpenChange).toHaveBeenCalledWith(false);
  });

  it("switches outcome via keyboard on SegmentedControl to Walkover / Default and Incomplete", async () => {
    const user = userEvent.setup();
    const walkoverResult = buildResultSummary({
      outcome: "walkover",
      winnerSide: "b",
      sets: [],
      formattedScore: "Walkover (Side B)",
    });

    const actions: MatchScoreDialogActions = {
      submitOrganizerResult: vi.fn(async () => walkoverResult),
      submitPlayerResult: vi.fn(async () => walkoverResult),
      clearResult: vi.fn(async () => undefined),
      loadAudit: vi.fn(async () => ({ result: null, audit: [] })),
    };

    render(
      <MatchScoreDialog
        open
        onOpenChange={() => undefined}
        target={buildTarget(null)}
        mode="player"
        playerToken="player-token-1"
        onSaved={async () => undefined}
        actions={actions}
      />,
    );

    const completedTab = screen.getByRole("radio", { name: "Completed" });
    completedTab.focus();
    await user.keyboard("{ArrowRight}");

    const walkoverTab = screen.getByRole("radio", { name: "Walkover / Default" });
    expect(walkoverTab.getAttribute("aria-checked")).toBe("true");

    const betaRadio = screen.getByRole("radio", { name: "Beta (Bob & Ben)" });
    await user.click(betaRadio);

    await user.click(screen.getByRole("button", { name: "Submit score" }));
    await settle();

    expect(actions.submitPlayerResult).toHaveBeenCalledWith({
      token: "player-token-1",
      matchId: "match-1",
      outcome: "walkover",
      winnerSide: "b",
      sets: [],
      notes: null,
    });
  });

  it("blocks player edits when Match result is locked by an Organizer", () => {
    render(
      <MatchScoreDialog
        open
        onOpenChange={() => undefined}
        target={buildTarget(buildResultSummary({ isLocked: true }))}
        mode="player"
        playerToken="player-token-1"
        onSaved={async () => undefined}
      />,
    );

    expect(
      screen.getByText(/This Match result has been locked by a League Organizer/i).isConnected,
    ).toBe(true);
    expect(screen.queryByRole("button", { name: /Submit score|Save result/i })).toBeNull();
  });

  it("renders Team and Pool standings with tabular monospace numerals and Sub exclusion copy", () => {
    const teamStandings: SeasonStandings = {
      format: "team",
      seasonId: "season-1",
      teamStandingsMode: "team_match_wins",
      completedMatchesCount: 3,
      rows: [
        {
          rank: 1,
          teamId: "team-a",
          teamName: "Alpha",
          teamMatchWins: 2,
          teamMatchLosses: 0,
          teamMatchTies: 0,
          teamMatchPlayed: 2,
          lineWins: 5,
          lineLosses: 1,
          setsWon: 10,
          setsLost: 3,
          setDiff: 7,
          gamesWon: 68,
          gamesLost: 41,
          gameDiff: 27,
          winPct: 1,
        },
      ],
    };

    const { rerender } = render(
      <SeasonStandingsCard standings={teamStandings} highlightTeamId="team-a" />,
    );

    expect(screen.getByText("Ranked by Team Match wins").isConnected).toBe(true);
    expect(screen.getByText("Your Team").isConnected).toBe(true);
    const wlCell = screen.getByText("2–0");
    expect(wlCell.className).toContain("font-mono");
    expect(wlCell.className).toContain("tabular-nums");
    expect(screen.getByText("+27").className).toContain("tabular-nums");

    const poolStandings: SeasonStandings = {
      format: "pool",
      seasonId: "season-2",
      completedMatchesCount: 2,
      rows: [
        {
          rank: 1,
          playerId: "p-1",
          playerName: "Eva Pool",
          skillLabel: "4.0",
          matchesPlayed: 2,
          wins: 2,
          losses: 0,
          winPct: 1,
          gamesWon: 24,
          gamesLost: 10,
          gamesWonPct: 24 / 34,
          gameDiff: 14,
        },
      ],
    };

    rerender(<SeasonStandingsCard standings={poolStandings} highlightPlayerId="p-1" />);
    expect(screen.getByText("Ranked by Match wins").isConnected).toBe(true);
    expect(screen.getByText("You").isConnected).toBe(true);
    expect(screen.getByText("70.6%").className).toContain("font-mono");
    expect(
      screen.getByText(/Subs are excluded from this individual leaderboard/i).isConnected,
    ).toBe(true);
  });

  it("shows Enter score only for assigned unlocked Matches in player view and omits write buttons in read-only Season view", async () => {
    const user = userEvent.setup();
    const onSelect = vi.fn();

    const lineup: PublicPublishedLineup = {
      publishedAt: new Date("2026-05-06T12:00:00.000Z"),
      teamMatchLines: [],
      poolByes: [],
      poolMatches: [
        {
          matchId: "m-assigned",
          sortOrder: 0,
          court: "Court 1",
          startTime: "18:30",
          formattedTime: "6:30 PM EDT",
          sideASlots: [
            {
              side: "a",
              position: 1,
              status: "assigned",
              isSub: false,
              player: { id: "p-1", name: "Alice Pool", skillLabel: "4.0" },
            },
          ],
          sideBSlots: [
            {
              side: "b",
              position: 1,
              status: "assigned",
              isSub: false,
              player: { id: "p-2", name: "Bob Pool", skillLabel: "4.0" },
            },
          ],
          result: null,
        },
        {
          matchId: "m-other",
          sortOrder: 1,
          court: "Court 2",
          startTime: "18:30",
          formattedTime: "6:30 PM EDT",
          sideASlots: [
            {
              side: "a",
              position: 1,
              status: "assigned",
              isSub: false,
              player: { id: "p-3", name: "Cara Pool", skillLabel: "4.0" },
            },
          ],
          sideBSlots: [
            {
              side: "b",
              position: 1,
              status: "assigned",
              isSub: false,
              player: { id: "p-4", name: "Dan Pool", skillLabel: "4.0" },
            },
          ],
          result: {
            matchId: "m-other",
            outcome: "completed",
            winnerSide: "a",
            sets: [{ sideAGames: 6, sideBGames: 2 }],
            formattedScore: "6-2",
            notes: null,
            isLocked: true,
            updatedAt: new Date("2026-05-06T20:00:00.000Z"),
          },
        },
      ],
    };

    const { rerender } = render(<PublishedLineupDetails format="pool" publishedLineup={lineup} />);
    // Read-only Season view has no score entry buttons.
    expect(screen.queryByRole("button", { name: /Enter score|Edit score/i })).toBeNull();
    expect(screen.getByText("6-2").isConnected).toBe(true);
    expect(screen.getByText("Locked").isConnected).toBe(true);

    // Player portal view shows Enter score button only for p-1's assigned match.
    rerender(
      <PublishedLineupDetails
        format="pool"
        publishedLineup={lineup}
        currentPlayerId="p-1"
        canScoreDay
        dayLabel="Thu, May 7"
        onSelectMatchForScore={onSelect}
      />,
    );

    const enterButtons = screen.getAllByRole("button", { name: "Enter score" });
    expect(enterButtons).toHaveLength(1);
    await user.click(enterButtons[0]);
    expect(onSelect).toHaveBeenCalledWith(
      expect.objectContaining({
        matchId: "m-assigned",
        sideALabel: "Alice Pool",
        sideBLabel: "Bob Pool",
      }),
    );

    // PlayerAssignmentCard renders Enter score for unlocked match and hides it when locked.
    const assignment: PlayerDayAssignment = {
      kind: "match",
      matchId: "m-assigned",
      playerSide: "a",
      lineLabel: null,
      teamMatchLabel: null,
      court: "Court 1",
      startTime: "18:30",
      formattedTime: "6:30 PM EDT",
      partners: [],
      opponents: [
        { status: "assigned", isSub: false, id: "p-2", name: "Bob Pool", skillLabel: "4.0" },
      ],
      result: null,
    };
    const onEnterAssignmentScore = vi.fn();
    render(
      <PlayerAssignmentCard
        assignment={assignment}
        venue="Oakridge Tennis Center"
        canEditScore
        onEnterScore={onEnterAssignmentScore}
      />,
    );
    const cardButtons = screen.getAllByRole("button", { name: "Enter score" });
    expect(cardButtons.length).toBeGreaterThanOrEqual(2);
  });
});
