import { useForm } from "@tanstack/react-form";
import { HistoryIcon, LockIcon, PlusIcon, Trash2Icon, UnlockIcon } from "lucide-react";
import { useEffect, useState } from "react";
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
import { Field, FieldLabel } from "#/components/ui/field.tsx";
import { Input } from "#/components/ui/input.tsx";
import { Radio, RadioGroup, RadioIndicator } from "#/components/ui/radio.tsx";
import {
  SegmentedControl,
  SegmentedControlIndicator,
  SegmentedControlItem,
} from "#/components/ui/segmented-control.tsx";
import {
  clearMatchResultFn,
  getMatchResultAuditFn,
  submitOrganizerMatchResultFn,
  submitPlayerMatchResultFn,
} from "#/features/results/results.functions.ts";
import type {
  MatchResultAuditEntry,
  MatchResultSummary,
  OrganizerSubmitMatchResultInput,
  PlayerSubmitMatchResultInput,
  PublicMatchResultSummary,
} from "#/features/results/results.schema.ts";
import { deriveWinnerSideFromSets } from "#/features/results/results.schema.ts";
import { toAppError } from "#/server/errors.ts";
import type { MatchOutcome, MatchSetScore, MatchSide } from "#/server/schema.ts";

export type MatchScoreDialogTarget = {
  matchId: string;
  title: string;
  subtitle?: string | null;
  sideALabel: string;
  sideBLabel: string;
  result: MatchResultSummary | PublicMatchResultSummary | null;
};

export type MatchScoreDialogActions = {
  submitOrganizerResult: (data: OrganizerSubmitMatchResultInput) => Promise<MatchResultSummary>;
  submitPlayerResult: (data: PlayerSubmitMatchResultInput) => Promise<MatchResultSummary>;
  clearResult: (data: { leagueId: string; seasonId: string; matchId: string }) => Promise<void>;
  loadAudit: (data: {
    leagueId: string;
    seasonId: string;
    matchId: string;
  }) => Promise<{ result: MatchResultSummary | null; audit: Array<MatchResultAuditEntry> }>;
};

const DEFAULT_ACTIONS: MatchScoreDialogActions = {
  submitOrganizerResult: (data) => submitOrganizerMatchResultFn({ data }),
  submitPlayerResult: (data) => submitPlayerMatchResultFn({ data }),
  clearResult: (data) => clearMatchResultFn({ data }),
  loadAudit: (data) => getMatchResultAuditFn({ data }),
};

type SetDraft = {
  sideAGames: string;
  sideBGames: string;
};

function formatAuditTimestamp(date: Date, timeZone?: string): string {
  return new Intl.DateTimeFormat("en-US", {
    timeZone: timeZone || undefined,
    month: "short",
    day: "numeric",
    hour: "numeric",
    minute: "2-digit",
  }).format(new Date(date));
}

type ParsedSetsDraft = {
  sets: Array<MatchSetScore>;
  error: string | null;
};

function parseSetsDraft(drafts: ReadonlyArray<SetDraft>): ParsedSetsDraft {
  const sets: Array<MatchSetScore> = [];
  for (let i = 0; i < drafts.length; i += 1) {
    const row = drafts[i];
    if (!row) {
      continue;
    }
    const rawA = row.sideAGames.trim();
    const rawB = row.sideBGames.trim();
    if (rawA === "" && rawB === "") {
      continue;
    }
    if (rawA === "" || rawB === "") {
      return { sets: [], error: `Enter games for both sides in Set ${i + 1}.` };
    }
    const numA = Number(rawA);
    const numB = Number(rawB);
    if (
      !Number.isInteger(numA) ||
      !Number.isInteger(numB) ||
      numA < 0 ||
      numB < 0 ||
      numA > 99 ||
      numB > 99
    ) {
      return { sets: [], error: `Set ${i + 1} games must be whole numbers from 0 to 99.` };
    }
    sets.push({ sideAGames: numA, sideBGames: numB });
  }
  return { sets, error: null };
}

function buildInitialSetsDraft(result: MatchScoreDialogTarget["result"]): Array<SetDraft> {
  if (result && result.sets.length > 0) {
    return result.sets.map((s) => ({
      sideAGames: String(s.sideAGames),
      sideBGames: String(s.sideBGames),
    }));
  }
  return [
    { sideAGames: "", sideBGames: "" },
    { sideAGames: "", sideBGames: "" },
  ];
}

export function MatchScoreDialog({
  open,
  onOpenChange,
  target,
  mode,
  organizerContext,
  playerToken,
  onSaved,
  actions = DEFAULT_ACTIONS,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  target: MatchScoreDialogTarget | null;
  mode: "organizer" | "player";
  organizerContext?: { leagueId: string; seasonId: string; timezone?: string };
  playerToken?: string;
  onSaved: () => Promise<void>;
  actions?: MatchScoreDialogActions;
}) {
  const formKey = target
    ? `${target.matchId}:${String(target.result?.updatedAt ?? "none")}:${open ? "open" : "closed"}`
    : "empty";

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogBackdrop />
      <DialogContent className="max-w-lg max-h-(--available-height) overflow-y-auto">
        {target ? (
          <MatchScoreDialogBody
            key={formKey}
            target={target}
            mode={mode}
            organizerContext={organizerContext}
            playerToken={playerToken}
            onClose={() => onOpenChange(false)}
            onSaved={onSaved}
            actions={actions}
          />
        ) : null}
      </DialogContent>
    </Dialog>
  );
}

function MatchScoreDialogBody({
  target,
  mode,
  organizerContext,
  playerToken,
  onClose,
  onSaved,
  actions,
}: {
  target: MatchScoreDialogTarget;
  mode: "organizer" | "player";
  organizerContext?: { leagueId: string; seasonId: string; timezone?: string };
  playerToken?: string;
  onClose: () => void;
  onSaved: () => Promise<void>;
  actions: MatchScoreDialogActions;
}) {
  const existing = target.result;
  const isPlayerLocked = mode === "player" && Boolean(existing?.isLocked);

  const [busy, setBusy] = useState<"save" | "clear" | null>(null);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const [auditEntries, setAuditEntries] = useState<Array<MatchResultAuditEntry>>([]);
  const [auditLoaded, setAuditLoaded] = useState(false);

  const defaultOutcome: MatchOutcome = existing?.outcome ?? "completed";
  const defaultWinner: MatchSide = existing?.winnerSide ?? "a";

  const form = useForm({
    defaultValues: {
      outcome: defaultOutcome,
      setsDraft: buildInitialSetsDraft(existing),
      manualWinner: defaultWinner,
      notes: existing?.notes ?? "",
      lockResult: existing?.isLocked ?? false,
    },
    onSubmit: async ({ value }) => {
      if (isPlayerLocked) {
        return;
      }
      setErrorMessage(null);

      const parsed = parseSetsDraft(value.setsDraft);
      if (value.outcome !== "walkover" && parsed.error) {
        setErrorMessage(parsed.error);
        return;
      }

      if (value.outcome === "completed") {
        if (parsed.sets.length === 0) {
          setErrorMessage("Enter at least 1 set score for a completed Match.");
          return;
        }
        if (!parsed.sets.some((s) => s.sideAGames > 0 || s.sideBGames > 0)) {
          setErrorMessage("Enter game scores for at least one set.");
          return;
        }
      }

      const currentDerivedWinner =
        value.outcome === "completed" && !parsed.error
          ? deriveWinnerSideFromSets(parsed.sets)
          : null;

      const winnerSideToSubmit: MatchSide | null =
        value.outcome === "incomplete"
          ? null
          : value.outcome === "walkover"
            ? value.manualWinner
            : (currentDerivedWinner ?? value.manualWinner);

      setBusy("save");
      try {
        if (mode === "organizer") {
          if (!organizerContext) {
            throw new Error("Organizer context missing.");
          }
          await actions.submitOrganizerResult({
            leagueId: organizerContext.leagueId,
            seasonId: organizerContext.seasonId,
            matchId: target.matchId,
            outcome: value.outcome,
            winnerSide: winnerSideToSubmit,
            sets: value.outcome === "walkover" ? [] : parsed.sets,
            notes: value.notes.trim() || null,
            lock: value.lockResult,
          });
        } else {
          if (!playerToken) {
            throw new Error("Magic link token missing.");
          }
          await actions.submitPlayerResult({
            token: playerToken,
            matchId: target.matchId,
            outcome: value.outcome,
            winnerSide: winnerSideToSubmit,
            sets: value.outcome === "walkover" ? [] : parsed.sets,
            notes: value.notes.trim() || null,
          });
        }
        await onSaved();
        onClose();
      } catch (error) {
        setErrorMessage(toAppError(error).message);
      } finally {
        setBusy(null);
      }
    },
  });

  useEffect(() => {
    if (mode !== "organizer" || !organizerContext) {
      return;
    }
    let active = true;
    actions
      .loadAudit({
        leagueId: organizerContext.leagueId,
        seasonId: organizerContext.seasonId,
        matchId: target.matchId,
      })
      .then((res) => {
        if (active) {
          setAuditEntries(res.audit);
          setAuditLoaded(true);
        }
      })
      .catch(() => {
        if (active) {
          setAuditLoaded(true);
        }
      });
    return () => {
      active = false;
    };
  }, [actions, mode, organizerContext, target.matchId]);

  function updateSetValue(index: number, side: "a" | "b", value: string) {
    const curr = form.getFieldValue("setsDraft");
    form.setFieldValue(
      "setsDraft",
      curr.map((row, idx) =>
        idx === index
          ? side === "a"
            ? { ...row, sideAGames: value }
            : { ...row, sideBGames: value }
          : row,
      ),
    );
  }

  function addSetRow() {
    const curr = form.getFieldValue("setsDraft");
    if (curr.length < 3) {
      form.setFieldValue("setsDraft", [...curr, { sideAGames: "", sideBGames: "" }]);
    }
  }

  function removeSetRow(index: number) {
    const curr = form.getFieldValue("setsDraft");
    if (curr.length > 1) {
      form.setFieldValue(
        "setsDraft",
        curr.filter((_, idx) => idx !== index),
      );
    }
  }

  async function handleClear() {
    if (mode !== "organizer" || !organizerContext) {
      return;
    }
    setErrorMessage(null);
    setBusy("clear");
    try {
      await actions.clearResult({
        leagueId: organizerContext.leagueId,
        seasonId: organizerContext.seasonId,
        matchId: target.matchId,
      });
      await onSaved();
      onClose();
    } catch (error) {
      setErrorMessage(toAppError(error).message);
    } finally {
      setBusy(null);
    }
  }

  const submitterName = existing && "submittedByName" in existing ? existing.submittedByName : null;
  const updatedByName = existing && "updatedByName" in existing ? existing.updatedByName : null;

  return (
    <form
      className="flex flex-col gap-4"
      onSubmit={(event) => {
        event.preventDefault();
        void form.handleSubmit();
      }}
    >
      <div className="flex flex-col gap-1">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <DialogTitle>{existing ? "Edit Match Score" : "Record Match Score"}</DialogTitle>
          {existing?.isLocked ? (
            <span className="inline-flex items-center gap-1 rounded-full bg-warning-subtle px-2.5 py-0.5 text-caption font-medium text-warning-text">
              <LockIcon className="h-3 w-3" aria-hidden="true" />
              Locked
            </span>
          ) : null}
        </div>
        <DialogDescription>
          {target.title}
          {target.subtitle ? ` · ${target.subtitle}` : ""}
        </DialogDescription>
      </div>

      <div className="grid grid-cols-[minmax(0,1fr)_auto_minmax(0,1fr)] items-center gap-2 rounded-md border border-border bg-bg p-3 text-callout">
        <span className="font-medium text-text truncate">{target.sideALabel}</span>
        <span className="text-caption text-text-muted">vs</span>
        <span className="font-medium text-text text-right truncate">{target.sideBLabel}</span>
      </div>

      {isPlayerLocked ? (
        <div
          role="alert"
          className="flex items-start gap-2 rounded-md border border-warning bg-warning-subtle px-3.5 py-2.5 text-callout text-warning-text"
        >
          <LockIcon className="mt-0.5 h-4 w-4 shrink-0" aria-hidden="true" />
          <span>
            This Match result has been locked by a League Organizer and can no longer be edited via
            your magic link.
          </span>
        </div>
      ) : null}

      {errorMessage ? (
        <div
          role="alert"
          className="rounded-md border border-danger bg-danger-subtle px-3.5 py-2.5 text-callout text-danger-text"
        >
          {errorMessage}
        </div>
      ) : null}

      <form.Field name="outcome">
        {(field) => (
          <div className="flex flex-col gap-1.5">
            <span className="text-caption font-medium text-text-muted">Match outcome</span>
            <SegmentedControl
              value={field.state.value}
              disabled={isPlayerLocked || busy !== null}
              onValueChange={(next) => {
                if (next === "completed" || next === "walkover" || next === "incomplete") {
                  field.handleChange(next);
                }
              }}
            >
              <SegmentedControlIndicator />
              <SegmentedControlItem value="completed">Completed</SegmentedControlItem>
              <SegmentedControlItem value="walkover">Walkover / Default</SegmentedControlItem>
              <SegmentedControlItem value="incomplete">Incomplete</SegmentedControlItem>
            </SegmentedControl>
          </div>
        )}
      </form.Field>

      <form.Subscribe
        selector={(state) => ({
          outcome: state.values.outcome,
          setsDraft: state.values.setsDraft,
        })}
      >
        {({ outcome, setsDraft }) => {
          const parsedCurrent = parseSetsDraft(setsDraft);
          const derivedWinner =
            outcome === "completed" && !parsedCurrent.error
              ? deriveWinnerSideFromSets(parsedCurrent.sets)
              : null;

          return outcome === "completed" || outcome === "incomplete" ? (
            <div className="flex flex-col gap-3 rounded-md border border-border bg-bg p-3">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <span className="text-caption font-medium text-text-muted">
                  {outcome === "incomplete"
                    ? "Partial set scores (optional)"
                    : "Set scores (up to 3 sets / match tiebreak, pro set, or timed games)"}
                </span>
                {setsDraft.length < 3 ? (
                  <Button
                    type="button"
                    variant="secondary"
                    size="sm"
                    disabled={isPlayerLocked || busy !== null}
                    onClick={addSetRow}
                  >
                    <PlusIcon className="h-3.5 w-3.5" aria-hidden="true" />
                    Add set
                  </Button>
                ) : null}
              </div>

              <div className="flex flex-col gap-2">
                <div className="grid grid-cols-[auto_1fr_auto_1fr_auto] items-center gap-2 text-caption text-text-muted">
                  <span className="w-12" />
                  <span className="truncate text-center font-medium text-text">
                    {target.sideALabel}
                  </span>
                  <span />
                  <span className="truncate text-center font-medium text-text">
                    {target.sideBLabel}
                  </span>
                  <span className="w-8" />
                </div>

                {setsDraft.map((row, idx) => (
                  <div
                    key={`set-${idx + 1}`}
                    className="grid grid-cols-[auto_1fr_auto_1fr_auto] items-center gap-2"
                  >
                    <span className="w-12 font-mono tabular-nums text-caption font-medium text-text-muted">
                      Set {idx + 1}
                    </span>
                    <Input
                      type="number"
                      inputMode="numeric"
                      min={0}
                      max={99}
                      aria-label={`Set ${idx + 1} ${target.sideALabel} games`}
                      placeholder="0"
                      disabled={isPlayerLocked || busy !== null}
                      className="text-center font-mono tabular-nums"
                      value={row.sideAGames}
                      onValueChange={(val) => updateSetValue(idx, "a", val)}
                    />
                    <span className="text-text-muted font-mono">–</span>
                    <Input
                      type="number"
                      inputMode="numeric"
                      min={0}
                      max={99}
                      aria-label={`Set ${idx + 1} ${target.sideBLabel} games`}
                      placeholder="0"
                      disabled={isPlayerLocked || busy !== null}
                      className="text-center font-mono tabular-nums"
                      value={row.sideBGames}
                      onValueChange={(val) => updateSetValue(idx, "b", val)}
                    />
                    <div className="w-8 flex justify-end">
                      {setsDraft.length > 1 ? (
                        <Button
                          type="button"
                          variant="ghost"
                          size="icon"
                          aria-label={`Remove Set ${idx + 1}`}
                          disabled={isPlayerLocked || busy !== null}
                          onClick={() => removeSetRow(idx)}
                        >
                          <Trash2Icon className="h-3.5 w-3.5" aria-hidden="true" />
                        </Button>
                      ) : null}
                    </div>
                  </div>
                ))}
              </div>

              {outcome === "completed" && derivedWinner !== null ? (
                <p className="text-caption text-text-muted">
                  Winner from score:{" "}
                  <strong className="text-text">
                    {derivedWinner === "a" ? target.sideALabel : target.sideBLabel}
                  </strong>
                </p>
              ) : null}

              {outcome === "completed" &&
              parsedCurrent.sets.length > 0 &&
              derivedWinner === null ? (
                <form.Field name="manualWinner">
                  {(winnerField) => (
                    <div className="flex flex-col gap-1.5 border-t border-border pt-2.5">
                      <span className="text-caption font-medium text-text-muted">
                        Winning side (score is tied)
                      </span>
                      <RadioGroup
                        aria-label="Winning side"
                        value={winnerField.state.value}
                        disabled={isPlayerLocked || busy !== null}
                        onValueChange={(val) => {
                          if (val === "a" || val === "b") {
                            winnerField.handleChange(val);
                          }
                        }}
                      >
                        <label className="flex items-center gap-2 text-callout text-text cursor-pointer">
                          <Radio value="a">
                            <RadioIndicator />
                          </Radio>
                          <span>{target.sideALabel}</span>
                        </label>
                        <label className="flex items-center gap-2 text-callout text-text cursor-pointer">
                          <Radio value="b">
                            <RadioIndicator />
                          </Radio>
                          <span>{target.sideBLabel}</span>
                        </label>
                      </RadioGroup>
                    </div>
                  )}
                </form.Field>
              ) : null}

              {outcome === "incomplete" ? (
                <p className="text-caption text-text-muted">
                  Incomplete (e.g. rained out) records history with neither a win nor a loss.
                </p>
              ) : null}
            </div>
          ) : (
            <form.Field name="manualWinner">
              {(winnerField) => (
                <div className="flex flex-col gap-2 rounded-md border border-border bg-bg p-3">
                  <span className="text-caption font-medium text-text-muted">
                    Winning (non-defaulting) side
                  </span>
                  <RadioGroup
                    aria-label="Winning side for walkover"
                    value={winnerField.state.value}
                    disabled={isPlayerLocked || busy !== null}
                    onValueChange={(val) => {
                      if (val === "a" || val === "b") {
                        winnerField.handleChange(val);
                      }
                    }}
                  >
                    <label className="flex items-center gap-2 text-callout text-text cursor-pointer">
                      <Radio value="a">
                        <RadioIndicator />
                      </Radio>
                      <span>{target.sideALabel}</span>
                    </label>
                    <label className="flex items-center gap-2 text-callout text-text cursor-pointer">
                      <Radio value="b">
                        <RadioIndicator />
                      </Radio>
                      <span>{target.sideBLabel}</span>
                    </label>
                  </RadioGroup>
                  <p className="text-caption text-text-muted">
                    Walkover / Default awards a win to the non-defaulting side with zero set/game
                    differential impact.
                  </p>
                </div>
              )}
            </form.Field>
          );
        }}
      </form.Subscribe>

      <form.Field name="notes">
        {(field) => (
          <Field name="matchScoreNotes">
            <FieldLabel>Notes (optional)</FieldLabel>
            <Input
              maxLength={240}
              disabled={isPlayerLocked || busy !== null}
              placeholder="e.g. 10-pt match tiebreak, rained out in 2nd set"
              value={field.state.value}
              onValueChange={(next) => field.handleChange(next)}
            />
          </Field>
        )}
      </form.Field>

      {mode === "organizer" ? (
        <form.Field name="lockResult">
          {(field) => (
            <label className="flex items-center gap-2.5 rounded-md border border-border bg-bg px-3 py-2.5 text-callout text-text cursor-pointer">
              <Checkbox
                checked={field.state.value}
                disabled={busy !== null}
                onCheckedChange={(checked) => field.handleChange(Boolean(checked))}
              >
                <CheckboxIndicator />
              </Checkbox>
              <div className="flex flex-col">
                <span className="inline-flex items-center gap-1.5 font-medium text-text">
                  {field.state.value ? (
                    <LockIcon className="h-3.5 w-3.5 text-warning-text" aria-hidden="true" />
                  ) : (
                    <UnlockIcon className="h-3.5 w-3.5 text-text-muted" aria-hidden="true" />
                  )}
                  Lock result (prevent Player edits)
                </span>
                <span className="text-caption text-text-muted">
                  Organizers can still edit or unlock anytime.
                </span>
              </div>
            </label>
          )}
        </form.Field>
      ) : null}

      {submitterName ? (
        <p className="text-caption text-text-muted">
          Submitted by <strong className="text-text">{submitterName}</strong>
          {updatedByName && updatedByName !== submitterName
            ? ` · Last edited by ${updatedByName}`
            : ""}
        </p>
      ) : null}

      {mode === "organizer" && auditLoaded && auditEntries.length > 0 ? (
        <div className="flex flex-col gap-1.5 rounded-md border border-border bg-bg p-3">
          <div className="flex items-center gap-1.5 text-caption font-medium text-text-muted">
            <HistoryIcon className="h-3.5 w-3.5" aria-hidden="true" />
            <span>Score Audit Trail</span>
          </div>
          <ul className="flex flex-col gap-1 text-caption">
            {auditEntries.slice(0, 5).map((entry) => (
              <li key={entry.id} className="flex flex-wrap items-center justify-between gap-2">
                <span className="text-text">
                  <span className="capitalize font-medium">{entry.action}</span> by{" "}
                  {entry.actorName}
                  {entry.formattedScore ? (
                    <span className="font-mono tabular-nums text-text-muted">
                      {" "}
                      ({entry.formattedScore})
                    </span>
                  ) : null}
                </span>
                <span className="font-mono tabular-nums text-text-muted">
                  {formatAuditTimestamp(entry.createdAt, organizerContext?.timezone)}
                </span>
              </li>
            ))}
          </ul>
        </div>
      ) : null}

      <div className="flex flex-wrap items-center justify-between gap-2 pt-2">
        <div>
          {mode === "organizer" && existing ? (
            <Button type="button" variant="ghost" disabled={busy !== null} onClick={handleClear}>
              {busy === "clear" ? "Clearing..." : "Clear result"}
            </Button>
          ) : null}
        </div>
        <div className="flex items-center gap-2">
          <DialogClose disabled={busy !== null}>Cancel</DialogClose>
          {!isPlayerLocked ? (
            <Button type="submit" variant="primary" disabled={busy !== null}>
              {busy === "save" ? "Saving..." : existing ? "Save result" : "Submit score"}
            </Button>
          ) : null}
        </div>
      </div>
    </form>
  );
}
