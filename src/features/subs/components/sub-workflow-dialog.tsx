import {
  CheckCircle2Icon,
  MailIcon,
  SendIcon,
  TriangleAlertIcon,
  UserPlusIcon,
  UsersIcon,
  XCircleIcon,
} from "lucide-react";
import { useState } from "react";
import { Button } from "#/components/ui/button.tsx";
import { Checkbox, CheckboxIndicator } from "#/components/ui/checkbox.tsx";
import {
  Dialog,
  DialogBackdrop,
  DialogClose,
  DialogContent,
  DialogDescription,
  DialogTitle,
} from "#/components/ui/dialog.tsx";
import { Field, FieldDescription, FieldLabel } from "#/components/ui/field.tsx";
import { Input } from "#/components/ui/input.tsx";
import { Radio, RadioGroup, RadioIndicator } from "#/components/ui/radio.tsx";
import { Tabs, TabsIndicator, TabsList, TabsPanel, TabsTab } from "#/components/ui/tabs.tsx";
import type { SlotPendingSubInvite, SubCandidate } from "#/features/lineups/lineups.server.ts";
import type { GenderNeed } from "#/features/lineups/mixed-warnings.ts";
import { formatPlayerGender } from "#/features/players/player-gender.ts";
import {
  assignSubToSlotFn,
  cancelSubInviteFn,
  quickAddGuestSubFn,
  sendSubInviteFn,
} from "#/features/subs/subs.functions.ts";
import type {
  AssignSubToSlotInput,
  CancelSubInviteInput,
  QuickAddGuestSubInput,
  SendSubInviteInput,
  SlotTarget,
} from "#/features/subs/subs.schema.ts";
import { toAppError } from "#/server/errors.ts";
import type { AvailabilityResponse, PlayerNotificationChannel } from "#/server/schema.ts";

export type SubSlotContext = {
  label: string;
  slotTarget: SlotTarget;
  pendingInvite: SlotPendingSubInvite | null;
  droppedOutPlayerName: string | null;
  /** In a Mixed League, the gender the other Player on this side needs beside them. */
  neededGender: GenderNeed | null;
};

export type SubWorkflowActions = {
  quickAddGuestSub: (input: QuickAddGuestSubInput) => Promise<{ id: string; name: string }>;
  assignSubToSlot: (input: AssignSubToSlotInput) => Promise<void>;
  sendSubInvite: (input: SendSubInviteInput) => Promise<{ inviteUrl: string }>;
  cancelSubInvite: (input: CancelSubInviteInput) => Promise<void>;
};

const DEFAULT_ACTIONS: SubWorkflowActions = {
  quickAddGuestSub: (data) => quickAddGuestSubFn({ data }),
  assignSubToSlot: async (data) => {
    await assignSubToSlotFn({ data });
  },
  sendSubInvite: (data) => sendSubInviteFn({ data }),
  cancelSubInvite: async (data) => {
    await cancelSubInviteFn({ data });
  },
};

const CHANNEL_LABELS: Record<PlayerNotificationChannel, string> = {
  email: "Email",
  sms: "SMS",
  both: "SMS & Email",
};

const AV_LABELS: Record<AvailabilityResponse, string> = {
  yes: "Yes",
  maybe: "Maybe",
  no: "No",
};

export function SubWorkflowDialog({
  open,
  onOpenChange,
  leagueId,
  seasonId,
  leagueDayId,
  isPublished,
  slotContext,
  candidates,
  onSuccess,
  actions = DEFAULT_ACTIONS,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  leagueId: string;
  seasonId: string;
  leagueDayId: string;
  isPublished: boolean;
  slotContext: SubSlotContext | null;
  candidates: ReadonlyArray<SubCandidate>;
  onSuccess: (message: string) => Promise<void>;
  actions?: SubWorkflowActions;
}) {
  const neededGender = slotContext?.neededGender ?? null;
  const subListCandidates = orderCandidatesForNeed(
    candidates.filter((c) => c.source === "sub_list" || c.source === "guest"),
    neededGender,
  );
  const idleRegularCandidates = orderCandidatesForNeed(
    candidates.filter((c) => c.source === "idle_regular"),
    neededGender,
  );

  const defaultTab =
    subListCandidates.length > 0
      ? "sub_list"
      : idleRegularCandidates.length > 0
        ? "idle_regular"
        : "guest";

  const [activeTab, setActiveTab] = useState<"sub_list" | "idle_regular" | "guest">(defaultTab);
  const [selectedCandidateId, setSelectedCandidateId] = useState<string>(
    subListCandidates[0]?.playerId ?? idleRegularCandidates[0]?.playerId ?? "",
  );
  const [actionMode, setActionMode] = useState<"direct" | "invite">("direct");
  const [notifyMatchPlayers, setNotifyMatchPlayers] = useState(false);
  const [notifySubOnDirect, setNotifySubOnDirect] = useState(false);

  const [guestName, setGuestName] = useState("");
  const [guestPhone, setGuestPhone] = useState("");
  const [guestEmail, setGuestEmail] = useState("");
  const [guestSkill, setGuestSkill] = useState("");

  const [busy, setBusy] = useState(false);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);

  const activeCandidates =
    activeTab === "sub_list"
      ? subListCandidates
      : activeTab === "idle_regular"
        ? idleRegularCandidates
        : [];

  const resolvedSelectedId = activeCandidates.some((c) => c.playerId === selectedCandidateId)
    ? selectedCandidateId
    : (activeCandidates[0]?.playerId ?? "");

  const selectedCandidate = activeCandidates.find((c) => c.playerId === resolvedSelectedId) ?? null;

  const genderWarning =
    neededGender && selectedCandidate && selectedCandidate.gender !== neededGender
      ? `${selectedCandidate.name} ${selectedCandidate.gender === "not_set" ? "has no gender set" : `is a ${formatPlayerGender(selectedCandidate.gender)}`}; this spot needs a ${formatPlayerGender(neededGender)}. You can still assign or invite them.`
      : null;

  async function handleCancelPendingInvite() {
    if (!slotContext?.pendingInvite) {
      return;
    }
    setErrorMessage(null);
    setBusy(true);
    try {
      await actions.cancelSubInvite({
        leagueId,
        seasonId,
        leagueDayId,
        inviteId: slotContext.pendingInvite.inviteId,
      });
      await onSuccess(
        `Cancelled pending Sub invite for ${slotContext.pendingInvite.candidateName}.`,
      );
      onOpenChange(false);
    } catch (error) {
      setErrorMessage(toAppError(error).message);
    } finally {
      setBusy(false);
    }
  }

  async function handleSubmit() {
    if (!slotContext) {
      return;
    }
    setErrorMessage(null);
    setBusy(true);

    try {
      let targetSubId = resolvedSelectedId;
      let targetSubName = selectedCandidate?.name ?? "Sub";

      if (activeTab === "guest") {
        const trimmedName = guestName.trim();
        const trimmedPhone = guestPhone.trim();
        const trimmedEmail = guestEmail.trim();
        if (!trimmedName) {
          setErrorMessage("Enter the guest Sub's name.");
          setBusy(false);
          return;
        }
        if (!trimmedPhone && !trimmedEmail) {
          setErrorMessage("Enter a phone number or email address for the guest Sub.");
          setBusy(false);
          return;
        }
        const created = await actions.quickAddGuestSub({
          leagueId,
          name: trimmedName,
          phone: trimmedPhone || null,
          email: trimmedEmail || null,
          skillLabel: guestSkill.trim() || null,
        });
        targetSubId = created.id;
        targetSubName = created.name;
      } else if (!targetSubId) {
        setErrorMessage("Select a Sub candidate or switch to Quick-Add Guest.");
        setBusy(false);
        return;
      }

      if (actionMode === "direct") {
        await actions.assignSubToSlot({
          leagueId,
          seasonId,
          leagueDayId,
          slotTarget: slotContext.slotTarget,
          subPlayerId: targetSubId,
          notifyMatchPlayers: isPublished ? notifyMatchPlayers : false,
          notifySub: isPublished ? notifySubOnDirect : false,
        });
        await onSuccess(`Assigned ${targetSubName} as Sub for ${slotContext.label}.`);
      } else {
        await actions.sendSubInvite({
          leagueId,
          seasonId,
          leagueDayId,
          slotTarget: slotContext.slotTarget,
          subPlayerId: targetSubId,
          notifyMatchPlayersOnAccept: isPublished ? notifyMatchPlayers : false,
        });
        await onSuccess(`Sent 1-to-1 Sub invite to ${targetSubName} for ${slotContext.label}.`);
      }

      onOpenChange(false);
    } catch (error) {
      setErrorMessage(toAppError(error).message);
    } finally {
      setBusy(false);
    }
  }

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogBackdrop />
      <DialogContent className="max-w-xl">
        <div className="flex flex-col gap-1">
          <DialogTitle>Fill Spot with Sub</DialogTitle>
          <DialogDescription>
            {slotContext ? (
              <>
                Target slot: <strong className="text-text">{slotContext.label}</strong>
                {slotContext.droppedOutPlayerName
                  ? ` (${slotContext.droppedOutPlayerName} dropped out)`
                  : ""}
              </>
            ) : (
              "Pick a Sub from the Sub List, an idle regular Player, or quick-add a guest Sub."
            )}
          </DialogDescription>
        </div>

        {slotContext?.pendingInvite ? (
          <div className="flex flex-wrap items-center justify-between gap-2 rounded-md border border-warning bg-warning-subtle px-3 py-2.5 text-callout text-warning-text">
            <div className="flex items-start gap-2 min-w-0">
              <TriangleAlertIcon className="mt-0.5 h-4 w-4 shrink-0" aria-hidden="true" />
              <span>
                Pending 1-to-1 invite sent to{" "}
                <strong>{slotContext.pendingInvite.candidateName}</strong>. Sending a new invite or
                assigning directly will cancel it.
              </span>
            </div>
            <Button
              type="button"
              variant="secondary"
              size="sm"
              disabled={busy}
              onClick={handleCancelPendingInvite}
            >
              <XCircleIcon className="h-3.5 w-3.5" aria-hidden="true" />
              Cancel invite
            </Button>
          </div>
        ) : null}

        {errorMessage ? (
          <div
            role="alert"
            className="rounded-md border border-danger bg-danger-subtle px-3 py-2 text-callout text-danger-text"
          >
            {errorMessage}
          </div>
        ) : null}

        <Tabs
          value={activeTab}
          onValueChange={(val) => {
            if (val === "sub_list" || val === "idle_regular" || val === "guest") {
              setErrorMessage(null);
              setActiveTab(val);
            }
          }}
        >
          <TabsList aria-label="Sub source">
            <TabsTab value="sub_list">
              <UsersIcon className="h-4 w-4" aria-hidden="true" />
              Sub List ({subListCandidates.length})
            </TabsTab>
            <TabsTab value="idle_regular">
              <CheckCircle2Icon className="h-4 w-4" aria-hidden="true" />
              Idle Regular ({idleRegularCandidates.length})
            </TabsTab>
            <TabsTab value="guest">
              <UserPlusIcon className="h-4 w-4" aria-hidden="true" />
              Quick-Add Guest
            </TabsTab>
            <TabsIndicator />
          </TabsList>

          <TabsPanel value="sub_list">
            <CandidateRadioList
              candidates={subListCandidates}
              selectedId={resolvedSelectedId}
              onSelect={setSelectedCandidateId}
              emptyMessage="No unscheduled Sub List Players are available. Try Idle Regular or Quick-Add Guest."
            />
          </TabsPanel>

          <TabsPanel value="idle_regular">
            <CandidateRadioList
              candidates={idleRegularCandidates}
              selectedId={resolvedSelectedId}
              onSelect={setSelectedCandidateId}
              emptyMessage="No idle regular Players (e.g. on a Bye) are available for this League Day."
            />
          </TabsPanel>

          <TabsPanel value="guest">
            <div className="flex flex-col gap-3 rounded-md border border-border bg-bg p-3">
              <p className="text-caption text-text-muted">
                Quick-add an ad-hoc guest Sub with their name and phone number or email address.
              </p>

              <Field name="guestName">
                <FieldLabel>Guest name</FieldLabel>
                <Input
                  value={guestName}
                  onChange={(e) => setGuestName(e.target.value)}
                  placeholder="Carlos Rivera"
                />
              </Field>

              <div className="grid gap-3 sm:grid-cols-2">
                <Field name="guestPhone">
                  <FieldLabel>Phone (SMS)</FieldLabel>
                  <Input
                    type="tel"
                    value={guestPhone}
                    onChange={(e) => setGuestPhone(e.target.value)}
                    placeholder="555-301-8899"
                  />
                </Field>

                <Field name="guestEmail">
                  <FieldLabel>Email</FieldLabel>
                  <Input
                    type="email"
                    value={guestEmail}
                    onChange={(e) => setGuestEmail(e.target.value)}
                    placeholder="carlos@example.com"
                  />
                </Field>
              </div>

              <Field name="guestSkill">
                <FieldLabel>Skill label (optional)</FieldLabel>
                <Input
                  value={guestSkill}
                  onChange={(e) => setGuestSkill(e.target.value)}
                  placeholder="4.0"
                />
                <FieldDescription>
                  At least a phone number or email address is required.
                </FieldDescription>
              </Field>
            </div>
          </TabsPanel>
        </Tabs>

        {genderWarning ? (
          <div
            role="status"
            className="flex items-center gap-2 rounded-md border border-warning bg-warning-subtle px-3 py-2 text-callout text-warning-text"
          >
            <TriangleAlertIcon className="h-4 w-4 shrink-0" aria-hidden="true" />
            <span>{genderWarning}</span>
          </div>
        ) : null}

        <Field>
          <FieldLabel>How would you like to fill this spot?</FieldLabel>
          <RadioGroup
            value={actionMode}
            onValueChange={(val) => {
              if (val === "direct" || val === "invite") {
                setActionMode(val);
              }
            }}
          >
            <label className="flex items-start gap-2.5 rounded-md border border-border bg-bg p-3 cursor-pointer">
              <Radio value="direct" className="mt-0.5">
                <RadioIndicator />
              </Radio>
              <span className="flex flex-col gap-0.5">
                <span className="text-callout font-medium text-text">Assign directly now</span>
                <span className="text-caption text-text-muted">
                  Marks the slot filled immediately and tags it as Sub-filled (e.g. arranged by
                  phone).
                </span>
              </span>
            </label>

            <label className="flex items-start gap-2.5 rounded-md border border-border bg-bg p-3 cursor-pointer">
              <Radio value="invite" className="mt-0.5">
                <RadioIndicator />
              </Radio>
              <span className="flex flex-col gap-0.5">
                <span className="text-callout font-medium text-text">
                  Send 1-to-1 Accept / Decline invite link
                </span>
                <span className="text-caption text-text-muted">
                  Sends a one-tap link to this Sub only; sending another invite later cancels this
                  one automatically.
                </span>
              </span>
            </label>
          </RadioGroup>
        </Field>

        {isPublished ? (
          <div className="flex flex-col gap-2">
            <label className="flex items-start gap-2.5 rounded-md border border-border bg-bg p-3 text-callout text-text cursor-pointer">
              <Checkbox
                checked={notifyMatchPlayers}
                onCheckedChange={(checked) => setNotifyMatchPlayers(Boolean(checked))}
                className="mt-0.5"
              >
                <CheckboxIndicator />
              </Checkbox>
              <span className="flex flex-col gap-0.5">
                <span className="font-medium text-text">
                  {actionMode === "direct"
                    ? "Send Lineup Changed notice to affected Match players"
                    : "Send Lineup Changed notice to affected Match players when accepted"}
                </span>
                <span className="text-caption text-text-muted">
                  Notifies partner and opponents in this Match once the Sub spot is confirmed.
                </span>
              </span>
            </label>

            {actionMode === "direct" ? (
              <label className="flex items-start gap-2.5 rounded-md border border-border bg-bg p-3 text-callout text-text cursor-pointer">
                <Checkbox
                  checked={notifySubOnDirect}
                  onCheckedChange={(checked) => setNotifySubOnDirect(Boolean(checked))}
                  className="mt-0.5"
                >
                  <CheckboxIndicator />
                </Checkbox>
                <span className="flex flex-col gap-0.5">
                  <span className="font-medium text-text">
                    Also send match details confirmation to the assigned Sub
                  </span>
                  <span className="text-caption text-text-muted">
                    Leave unchecked if you already confirmed court &amp; time off-app.
                  </span>
                </span>
              </label>
            ) : null}
          </div>
        ) : null}

        <div className="flex flex-wrap justify-end gap-2 pt-2">
          <DialogClose variant="secondary" disabled={busy}>
            Cancel
          </DialogClose>
          <Button type="button" variant="primary" disabled={busy} onClick={handleSubmit}>
            {actionMode === "direct" ? (
              <CheckCircle2Icon className="h-4 w-4" aria-hidden="true" />
            ) : (
              <SendIcon className="h-4 w-4" aria-hidden="true" />
            )}
            {busy ? "Saving..." : actionMode === "direct" ? "Assign Sub" : "Send 1-to-1 Invite"}
          </Button>
        </div>
      </DialogContent>
    </Dialog>
  );
}

/**
 * Stable-sorts candidates of the needed gender ahead of the rest, so the
 * default selection is the most likely Sub. Outside a Mixed League the
 * server sends no needed gender and the order is untouched.
 */
function orderCandidatesForNeed(
  candidates: ReadonlyArray<SubCandidate>,
  neededGender: GenderNeed | null,
): ReadonlyArray<SubCandidate> {
  if (!neededGender) {
    return candidates;
  }
  return [
    ...candidates.filter((c) => c.gender === neededGender),
    ...candidates.filter((c) => c.gender !== neededGender),
  ];
}

function CandidateRadioList({
  candidates,
  selectedId,
  onSelect,
  emptyMessage,
}: {
  candidates: ReadonlyArray<SubCandidate>;
  selectedId: string;
  onSelect: (id: string) => void;
  emptyMessage: string;
}) {
  if (candidates.length === 0) {
    return (
      <p className="rounded-md border border-border bg-bg px-3 py-4 text-callout text-text-muted">
        {emptyMessage}
      </p>
    );
  }

  return (
    <RadioGroup
      value={selectedId}
      onValueChange={(val) => {
        if (typeof val === "string") {
          onSelect(val);
        }
      }}
      className="max-h-60 overflow-y-auto pr-1"
    >
      {candidates.map((c) => (
        <label
          key={c.playerId}
          className="flex items-start gap-2.5 rounded-md border border-border bg-bg p-3 cursor-pointer"
        >
          <Radio value={c.playerId} className="mt-0.5">
            <RadioIndicator />
          </Radio>
          <div className="flex min-w-0 flex-1 flex-wrap items-center justify-between gap-2">
            <div className="flex min-w-0 flex-wrap items-center gap-1.5">
              <span className="truncate text-callout font-medium text-text">{c.name}</span>
              {c.skillLabel ? (
                <span className="rounded-full bg-bg-subtle px-2 py-0.5 text-caption text-text-muted">
                  {c.skillLabel}
                </span>
              ) : null}
              {c.source === "guest" ? (
                <span className="rounded-full bg-accent-subtle px-2 py-0.5 text-caption font-medium text-accent-text">
                  Guest
                </span>
              ) : null}
              {c.isOnBye ? (
                <span className="rounded-full bg-info-subtle px-2 py-0.5 text-caption font-medium text-info-text">
                  On Bye
                </span>
              ) : null}
              {c.teamName ? (
                <span className="rounded-full bg-primary-subtle px-2 py-0.5 text-caption font-medium text-primary-text">
                  {c.teamName}
                </span>
              ) : null}
              {c.availability ? (
                <span className="rounded-full bg-bg-subtle px-2 py-0.5 text-caption text-text-muted">
                  {AV_LABELS[c.availability]}
                </span>
              ) : null}
              {c.hasInAppAccess ? (
                <span className="rounded-full bg-info-subtle px-2 py-0.5 text-caption font-medium text-info-text">
                  In-app
                </span>
              ) : null}
            </div>
            <span className="inline-flex items-center gap-1 text-caption text-text-muted">
              <MailIcon className="h-3 w-3" aria-hidden="true" />
              {c.hasReachableContact ? CHANNEL_LABELS[c.preferredChannel] : "No contact"}
            </span>
          </div>
        </label>
      ))}
    </RadioGroup>
  );
}
