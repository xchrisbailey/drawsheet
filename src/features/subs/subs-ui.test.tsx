import { render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { settle } from "@ui-sdk/core/testing";
import { describe, expect, it, vi } from "vite-plus/test";
import type { SubCandidate } from "#/features/lineups/lineups.server.ts";
import { PublishedLineupDetails } from "#/features/lineups/components/published-lineup-display.tsx";
import { AppError } from "#/server/errors.ts";
import { SubInviteResponseView } from "./components/sub-invite-view.tsx";
import type { SubWorkflowActions } from "./components/sub-workflow-dialog.tsx";
import { SubWorkflowDialog } from "./components/sub-workflow-dialog.tsx";
import type { SubInviteMatchSummary } from "./subs.server.ts";

const SAMPLE_CANDIDATES: Array<SubCandidate> = [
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
  {
    playerId: "reg-gina",
    name: "Gina Gamma",
    skillLabel: "3.5",
    source: "idle_regular",
    teamId: "team-c",
    teamName: "Gamma",
    isOnBye: true,
    availability: "yes",
    preferredChannel: "sms",
    hasReachableContact: true,
    gender: "woman",
  },
];

const MIXED_NEED_MAN_CANDIDATES: Array<SubCandidate> = [
  { ...SAMPLE_CANDIDATES[0], playerId: "sub-eve", name: "Eve Sub", gender: "woman" },
  {
    playerId: "sub-dan",
    name: "Dan Sub",
    skillLabel: "3.5",
    source: "sub_list",
    teamId: null,
    teamName: null,
    isOnBye: false,
    availability: null,
    preferredChannel: "sms",
    hasReachableContact: true,
    gender: "man",
  },
  {
    playerId: "sub-sam",
    name: "Sam Sub",
    skillLabel: "3.0",
    source: "sub_list",
    teamId: null,
    teamName: null,
    isOnBye: false,
    availability: null,
    preferredChannel: "email",
    hasReachableContact: true,
    gender: "not_set",
  },
  { ...SAMPLE_CANDIDATES[1], playerId: "reg-gina", name: "Gina Gamma", gender: "woman" },
  {
    playerId: "reg-gary",
    name: "Gary Gamma",
    skillLabel: "3.5",
    source: "idle_regular",
    teamId: "team-c",
    teamName: "Gamma",
    isOnBye: true,
    availability: "yes",
    preferredChannel: "sms",
    hasReachableContact: true,
    gender: "man",
  },
];

const SAMPLE_SUMMARY: SubInviteMatchSummary = {
  leagueId: "league-1",
  leagueName: "Wednesday Team Doubles",
  discipline: "doubles",
  format: "team",
  genderCategory: "mixed",
  seasonName: "Spring 2026",
  leagueDayId: "day-1",
  date: "2026-05-06",
  formattedDate: "Wed, May 6",
  timezoneAbbr: "EDT",
  venue: "Oakridge Tennis Center",
  court: "Court 2",
  startTime: "19:45",
  formattedTime: "7:45 PM EDT",
  lineLabel: "Doubles 2",
  teamMatchLabel: "Alpha vs Beta",
  side: "a",
  position: 2,
  candidateName: "Eve Sub",
  fee: {
    amountCents: 1500,
    amount: "$15",
    label: "per League Day played",
    paymentNote: "Venmo @chris by week 2",
  },
  partners: [{ status: "assigned", isSub: false, name: "Aria Alpha", skillLabel: "3.5" }],
  opponents: [
    { status: "assigned", isSub: false, name: "Bea Beta", skillLabel: "3.5" },
    { status: "assigned", isSub: false, name: "Brie Beta", skillLabel: "3.5" },
  ],
};

describe("SubWorkflowDialog & SubInviteResponseView UI (@ui-sdk/react)", () => {
  it("supports keyboard tab navigation across Sub List, Idle Regular, and Quick-Add Guest, direct assignment, and 1-to-1 invite with Lineup Changed option", async () => {
    const user = userEvent.setup();
    const actions: SubWorkflowActions = {
      quickAddGuestSub: vi.fn(async (input) => ({ id: "guest-1", name: input.name })),
      assignSubToSlot: vi.fn(async () => {}),
      sendSubInvite: vi.fn(async () => ({ inviteUrl: "http://localhost:3000/sub/tok" })),
      cancelSubInvite: vi.fn(async () => {}),
    };
    const onSuccess = vi.fn(async () => {});
    const onOpenChange = vi.fn();

    render(
      <SubWorkflowDialog
        open
        onOpenChange={onOpenChange}
        leagueId="league-1"
        seasonId="season-1"
        leagueDayId="day-1"
        isPublished
        slotContext={{
          label: "Alpha vs Beta · Doubles 2 (Alpha Spot 2)",
          slotTarget: { kind: "slot_id", slotId: "slot-open-1" },
          pendingInvite: {
            inviteId: "inv-old",
            candidatePlayerId: "sub-old",
            candidateName: "Old Sub",
            candidateSkillLabel: null,
            isSubList: true,
            isGuest: false,
            createdAt: new Date("2026-05-01T14:00:00.000Z"),
          },
          droppedOutPlayerName: "Ava Alpha",
          neededGender: null,
        }}
        candidates={SAMPLE_CANDIDATES}
        onSuccess={onSuccess}
        actions={actions}
      />,
    );

    expect(screen.getByRole("dialog").isConnected).toBe(true);
    expect(screen.getByText(/Pending 1-to-1 invite sent to/i).isConnected).toBe(true);
    expect(screen.getByText(/Ava Alpha dropped out/i).isConnected).toBe(true);

    // Keyboard navigate across TabsList: Sub List -> Idle Regular -> Quick-Add Guest.
    const subListTab = screen.getByRole("tab", { name: /Sub List \(1\)/i });
    const idleTab = screen.getByRole("tab", { name: /Idle Regular \(1\)/i });
    const guestTab = screen.getByRole("tab", { name: /Quick-Add Guest/i });

    await settle();
    await user.click(subListTab);
    expect(document.activeElement).toBe(subListTab);
    await user.keyboard("{ArrowRight}");
    await waitFor(() => {
      expect(document.activeElement).toBe(idleTab);
    });
    expect(screen.getByText(/Gina Gamma/i).isConnected).toBe(true);
    expect(screen.getByText("On Bye").isConnected).toBe(true);

    await user.keyboard("{ArrowRight}");
    await waitFor(() => {
      expect(document.activeElement).toBe(guestTab);
    });

    // Validate guest form requires contact info.
    await user.type(screen.getByLabelText("Guest name"), "Carlos Guest");
    await user.click(screen.getByRole("button", { name: /Assign Sub/i }));
    expect(
      screen.getByText(/Enter a phone number or email address for the guest Sub/i).isConnected,
    ).toBe(true);

    // Enter phone and switch delivery mode to 1-to-1 invite + toggle Lineup Changed checkbox.
    await user.type(screen.getByLabelText("Phone (SMS)"), "555-301-8899");
    await user.click(
      screen.getByRole("radio", { name: /Send 1-to-1 Accept \/ Decline invite link/i }),
    );

    const notifyCheckbox = screen.getByRole("checkbox", {
      name: /Send Lineup Changed notice to affected Match players when accepted/i,
    });
    await user.click(notifyCheckbox);
    expect(notifyCheckbox.getAttribute("aria-checked")).toBe("true");

    await user.click(screen.getByRole("button", { name: /Send 1-to-1 Invite/i }));

    await waitFor(() => {
      expect(actions.quickAddGuestSub).toHaveBeenCalledWith({
        leagueId: "league-1",
        name: "Carlos Guest",
        phone: "555-301-8899",
        email: null,
        skillLabel: null,
      });
      expect(actions.sendSubInvite).toHaveBeenCalledWith({
        leagueId: "league-1",
        seasonId: "season-1",
        leagueDayId: "day-1",
        slotTarget: { kind: "slot_id", slotId: "slot-open-1" },
        subPlayerId: "guest-1",
        notifyMatchPlayersOnAccept: true,
      });
      expect(onSuccess).toHaveBeenCalled();
    });
  });

  it("orders Mixed Sub candidates of the needed gender first and warns inline without blocking an assign", async () => {
    const user = userEvent.setup();
    const actions: SubWorkflowActions = {
      quickAddGuestSub: vi.fn(async (input) => ({ id: "guest-1", name: input.name })),
      assignSubToSlot: vi.fn(async () => {}),
      sendSubInvite: vi.fn(async () => ({ inviteUrl: "http://localhost:3000/sub/tok" })),
      cancelSubInvite: vi.fn(async () => {}),
    };
    const onSuccess = vi.fn(async () => {});

    render(
      <SubWorkflowDialog
        open
        onOpenChange={vi.fn()}
        leagueId="league-1"
        seasonId="season-1"
        leagueDayId="day-1"
        isPublished={false}
        slotContext={{
          label: "Alpha vs Beta · Doubles 1 (Alpha Spot 2)",
          slotTarget: { kind: "slot_id", slotId: "slot-open-1" },
          pendingInvite: null,
          droppedOutPlayerName: "Ava Alpha",
          neededGender: "man",
        }}
        candidates={MIXED_NEED_MAN_CANDIDATES}
        onSuccess={onSuccess}
        actions={actions}
      />,
    );
    await settle();

    // Men come first in each tab, and the first of those is selected by default.
    const dan = screen.getByRole("radio", { name: /Dan Sub/i });
    const eve = screen.getByRole("radio", { name: /Eve Sub/i });
    expect(dan.getAttribute("aria-checked")).toBe("true");
    expect(dan.compareDocumentPosition(eve) & Node.DOCUMENT_POSITION_FOLLOWING).toBe(
      Node.DOCUMENT_POSITION_FOLLOWING,
    );

    // Choosing the other gender warns inline but doesn't block the assign.
    await user.click(eve);
    expect(screen.getByText(/Eve Sub is a Woman; this spot needs a Man/i).isConnected).toBe(true);
    await user.click(screen.getByRole("button", { name: /Assign Sub/i }));
    await waitFor(() => {
      expect(actions.assignSubToSlot).toHaveBeenCalledWith({
        leagueId: "league-1",
        seasonId: "season-1",
        leagueDayId: "day-1",
        slotTarget: { kind: "slot_id", slotId: "slot-open-1" },
        subPlayerId: "sub-eve",
        notifyMatchPlayers: false,
        notifySub: false,
      });
    });

    // A candidate with gender Not set also warns, and invites still go out.
    const sam = screen.getByRole("radio", { name: /Sam Sub/i });
    await user.click(sam);
    expect(screen.getByText(/Sam Sub has no gender set; this spot needs a Man/i).isConnected).toBe(
      true,
    );
    await user.click(
      screen.getByRole("radio", { name: /Send 1-to-1 Accept \/ Decline invite link/i }),
    );
    await user.click(screen.getByRole("button", { name: /Send 1-to-1 Invite/i }));
    await waitFor(() => {
      expect(actions.sendSubInvite).toHaveBeenCalledWith({
        leagueId: "league-1",
        seasonId: "season-1",
        leagueDayId: "day-1",
        slotTarget: { kind: "slot_id", slotId: "slot-open-1" },
        subPlayerId: "sub-sam",
        notifyMatchPlayersOnAccept: false,
      });
    });

    await user.click(screen.getByRole("tab", { name: /Idle Regular \(2\)/i }));
    await settle();
    const gary = screen.getByRole("radio", { name: /Gary Gamma/i });
    const gina = screen.getByRole("radio", { name: /Gina Gamma/i });
    expect(gary.getAttribute("aria-checked")).toBe("true");
    expect(gary.compareDocumentPosition(gina) & Node.DOCUMENT_POSITION_FOLLOWING).toBe(
      Node.DOCUMENT_POSITION_FOLLOWING,
    );
  });

  it("renders accountless /sub/$token Accept/Decline actions, expired state, and Sub badge in PublishedLineupDetails", async () => {
    const user = userEvent.setup();
    const onRefresh = vi.fn(async () => {});
    const onRespond = vi
      .fn()
      .mockRejectedValueOnce(new AppError("CONFLICT", "This open spot has already been filled."));

    const { rerender } = render(
      <SubInviteResponseView
        token="tok-1"
        view={{ status: "pending", summary: SAMPLE_SUMMARY }}
        onRefresh={onRefresh}
        onRespond={onRespond}
      />,
    );

    expect(screen.getByText("Hi, Eve Sub").isConnected).toBe(true);
    expect(screen.getByText(/Alpha vs Beta · Doubles 2/i).isConnected).toBe(true);
    expect(screen.getByText(/Aria Alpha \(3\.5\)/i).isConnected).toBe(true);
    expect(screen.getByText(/\$15/).isConnected).toBe(true);
    expect(screen.getByText("Venmo @chris by week 2").isConnected).toBe(true);

    // Simulate race condition on Accept: displays alert and refreshes view to expired state.
    await user.click(screen.getByRole("button", { name: /Accept Sub Spot/i }));
    await waitFor(() => {
      expect(screen.getByRole("alert").textContent).toContain("already been filled");
      expect(onRefresh).toHaveBeenCalled();
    });

    rerender(
      <SubInviteResponseView
        token="tok-1"
        view={{
          status: "expired",
          reason: "slot_filled",
          message: "This open spot has already been filled.",
          summary: SAMPLE_SUMMARY,
        }}
        onRefresh={onRefresh}
        onRespond={onRespond}
      />,
    );

    expect(screen.getByText("Sub spot no longer available").isConnected).toBe(true);
    expect(screen.queryByRole("button", { name: /Accept Sub Spot/i })).toBeNull();

    // PublishedLineupDetails renders a Sub badge on sub-filled slots.
    render(
      <PublishedLineupDetails
        format="pool"
        publishedLineup={{
          publishedAt: new Date("2026-05-05T12:00:00.000Z"),
          teamMatchLines: [],
          poolMatches: [
            {
              matchId: "m-1",
              sortOrder: 0,
              court: "Court 1",
              startTime: "18:30",
              formattedTime: "6:30 PM EDT",
              sideASlots: [
                {
                  side: "a",
                  position: 1,
                  status: "assigned",
                  isSub: true,
                  player: { id: "sub-eve", name: "Eve Sub", skillLabel: "4.0" },
                },
              ],
              sideBSlots: [
                {
                  side: "b",
                  position: 1,
                  status: "assigned",
                  isSub: false,
                  player: { id: "p-2", name: "Pool Two", skillLabel: "4.0" },
                },
              ],
            },
          ],
          poolByes: [],
        }}
      />,
    );
    expect(screen.getByText("Sub").isConnected).toBe(true);
  });
});
