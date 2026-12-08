import { useForm } from "@tanstack/react-form";
import { CloudRainIcon, PlusIcon, RotateCcwIcon, Trash2Icon } from "lucide-react";
import { useState } from "react";
import { Button } from "#/components/ui/button.tsx";
import {
  Dialog,
  DialogBackdrop,
  DialogClose,
  DialogContent,
  DialogDescription,
  DialogTitle,
} from "#/components/ui/dialog.tsx";
import { Field, FieldDescription, FieldError, FieldLabel } from "#/components/ui/field.tsx";
import { Input } from "#/components/ui/input.tsx";
import {
  SegmentedControl,
  SegmentedControlIndicator,
  SegmentedControlItem,
} from "#/components/ui/segmented-control.tsx";
import { Textarea } from "#/components/ui/textarea.tsx";
import { nextCourtName } from "#/features/leagues/court-slots.ts";
import { cancelLeagueDayFn, rescheduleLeagueDayFn } from "#/features/seasons/seasons.functions.ts";
import {
  cancelLeagueDaySchema,
  formatLeagueDayDate,
  rescheduleLeagueDaySchema,
} from "#/features/seasons/seasons.schema.ts";
import type { LeagueDayRainoutResult } from "#/features/seasons/seasons.server.ts";
import { toAppError } from "#/server/errors.ts";
import type { CourtSlot, LeagueDayStatus, LineupStatus } from "#/server/schema.ts";

export type RainoutDialogDay = {
  id: string;
  date: string;
  venue: string;
  courtSlots: Array<CourtSlot>;
  status: LeagueDayStatus;
  lineupStatus: LineupStatus;
  notes: string | null;
};

type RainoutMode = "cancel" | "reschedule";
type FieldErrors = Partial<Record<"date" | "venue" | "courtSlots" | "notes", string>>;

export function formatRainoutResultNotice(
  action: RainoutMode,
  result: LeagueDayRainoutResult,
  timezone: string,
): string {
  const formattedDate = formatLeagueDayDate(result.leagueDay.date, timezone);
  const audience =
    result.recipientScope === "scheduled_players" ? "scheduled Players" : "enrolled active Players";
  const prefix =
    action === "cancel"
      ? `Cancelled League Day (${formattedDate}).`
      : `Rescheduled League Day to ${formattedDate}.`;
  return `${prefix} Notified ${result.targetedPlayers} ${audience} (${result.sentCount} sent${
    result.failedCount > 0 ? `, ${result.failedCount} failed` : ""
  }${result.optedOutCount > 0 ? `, ${result.optedOutCount} opted out` : ""}).`;
}

export function RainoutLeagueDayDialog({
  open,
  onOpenChange,
  leagueId,
  seasonId,
  timezone,
  leagueDefaults,
  day,
  onCompleted,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  leagueId: string;
  seasonId: string;
  timezone: string;
  leagueDefaults: { defaultVenue: string; defaultCourtSlots: Array<CourtSlot> };
  day: RainoutDialogDay | null;
  onCompleted: (action: RainoutMode, result: LeagueDayRainoutResult) => Promise<void> | void;
}) {
  return (
    <Dialog open={open && day !== null} onOpenChange={onOpenChange}>
      <DialogBackdrop />
      <DialogContent className="max-w-xl">
        {open && day ? (
          <RainoutLeagueDayBody
            key={`${day.id}-${day.status}`}
            leagueId={leagueId}
            seasonId={seasonId}
            timezone={timezone}
            leagueDefaults={leagueDefaults}
            day={day}
            onClose={() => onOpenChange(false)}
            onCompleted={onCompleted}
          />
        ) : null}
      </DialogContent>
    </Dialog>
  );
}

function RainoutLeagueDayBody({
  leagueId,
  seasonId,
  timezone,
  leagueDefaults,
  day,
  onClose,
  onCompleted,
}: {
  leagueId: string;
  seasonId: string;
  timezone: string;
  leagueDefaults: { defaultVenue: string; defaultCourtSlots: Array<CourtSlot> };
  day: RainoutDialogDay;
  onClose: () => void;
  onCompleted: (action: RainoutMode, result: LeagueDayRainoutResult) => Promise<void> | void;
}) {
  const alreadyCancelled = day.status === "cancelled";
  const defaultMode: RainoutMode = alreadyCancelled ? "reschedule" : "cancel";
  const [fieldErrors, setFieldErrors] = useState<FieldErrors>({});
  const [serverError, setServerError] = useState<string | null>(null);

  const audienceHint =
    day.lineupStatus === "published"
      ? "Scheduled Players on the published Lineup will be notified immediately."
      : "Enrolled active Players on this Season's roster will be notified immediately.";

  const form = useForm({
    defaultValues: {
      mode: defaultMode,
      date: day.date,
      venue: day.venue,
      courtSlots: day.courtSlots.map((s) => ({ court: s.court, startTime: s.startTime })),
      notes: day.notes ?? "",
    },
    onSubmit: async ({ value }) => {
      setFieldErrors({});
      setServerError(null);

      if (value.mode === "cancel") {
        const payload = {
          leagueId,
          seasonId,
          leagueDayId: day.id,
          notes: value.notes.trim() || null,
        };
        const parsed = cancelLeagueDaySchema.safeParse(payload);
        if (!parsed.success) {
          const msg = parsed.error.issues[0]?.message ?? "Check cancellation notes.";
          setFieldErrors({ notes: msg });
          return;
        }

        try {
          const result = await cancelLeagueDayFn({ data: parsed.data });
          await onCompleted("cancel", result);
          onClose();
        } catch (error) {
          setServerError(toAppError(error).message);
        }
        return;
      }

      const payload = {
        leagueId,
        seasonId,
        leagueDayId: day.id,
        date: value.date,
        venue: value.venue,
        courtSlots: value.courtSlots,
        notes: value.notes.trim() || null,
      };
      const parsed = rescheduleLeagueDaySchema.safeParse(payload);
      if (!parsed.success) {
        const nextErrors: FieldErrors = {};
        for (const issue of parsed.error.issues) {
          const key = issue.path[0];
          if (
            (key === "date" || key === "venue" || key === "courtSlots" || key === "notes") &&
            !nextErrors[key]
          ) {
            nextErrors[key] = issue.message;
          }
        }
        setFieldErrors(nextErrors);
        if (Object.keys(nextErrors).length === 0) {
          setServerError(parsed.error.issues[0]?.message ?? "Check reschedule details.");
        }
        return;
      }

      try {
        const result = await rescheduleLeagueDayFn({ data: parsed.data });
        await onCompleted("reschedule", result);
        onClose();
      } catch (error) {
        const appError = toAppError(error);
        if (
          appError.field === "date" ||
          appError.field === "venue" ||
          appError.field === "courtSlots" ||
          appError.field === "notes"
        ) {
          setFieldErrors({ [appError.field]: appError.message });
        } else {
          setServerError(appError.message);
        }
      }
    },
  });

  function handleResetDefaults() {
    form.setFieldValue("venue", leagueDefaults.defaultVenue);
    form.setFieldValue(
      "courtSlots",
      leagueDefaults.defaultCourtSlots.map((s) => ({ court: s.court, startTime: s.startTime })),
    );
    setFieldErrors((prev) => ({ ...prev, venue: undefined, courtSlots: undefined }));
  }

  return (
    <form
      className="flex flex-col gap-4"
      noValidate
      onSubmit={(event) => {
        event.preventDefault();
        void form.handleSubmit();
      }}
    >
      <div className="flex flex-col gap-1">
        <div className="flex items-center gap-2">
          <CloudRainIcon className="h-5 w-5 text-warning-text" aria-hidden="true" />
          <DialogTitle>Rainout &amp; Reschedule</DialogTitle>
        </div>
        <DialogDescription>
          {formatLeagueDayDate(day.date, timezone)} ({day.date}) · {timezone}
        </DialogDescription>
      </div>

      <form.Field name="mode">
        {(field) => (
          <div className="flex flex-col gap-1.5">
            <span className="text-caption font-medium text-text-muted">Action</span>
            <SegmentedControl
              aria-label="Rainout action"
              value={field.state.value}
              onValueChange={(next) => {
                if (next === "cancel" || next === "reschedule") {
                  field.handleChange(next);
                  setFieldErrors({});
                  setServerError(null);
                }
              }}
            >
              <SegmentedControlIndicator />
              <SegmentedControlItem value="cancel" disabled={alreadyCancelled}>
                Cancel League Day
              </SegmentedControlItem>
              <SegmentedControlItem value="reschedule">Reschedule</SegmentedControlItem>
            </SegmentedControl>
          </div>
        )}
      </form.Field>

      {serverError ? (
        <div
          role="alert"
          className="rounded-md border border-danger bg-danger-subtle px-3 py-2.5 text-callout text-danger-text"
        >
          {serverError}
        </div>
      ) : null}

      <form.Subscribe selector={(state) => state.values.mode}>
        {(mode) => (
          <>
            <div className="rounded-md border border-border bg-bg p-3 text-callout text-text-muted">
              <p>{audienceHint}</p>
              {mode === "cancel" ? (
                <p className="mt-1 text-caption">
                  Automated Availability asks/reminders and player magic-link submissions will be
                  disabled for this League Day.
                </p>
              ) : (
                <p className="mt-1 text-caption">
                  Times display in {timezone} across organizer views, player magic links, and the
                  read-only Season link.
                </p>
              )}
            </div>

            {mode === "reschedule" ? (
              <>
                <div className="grid gap-4 sm:grid-cols-2">
                  <form.Field name="date">
                    {(field) => (
                      <Field name={field.name} invalid={fieldErrors.date ? true : undefined}>
                        <FieldLabel>New date</FieldLabel>
                        <Input
                          type="date"
                          required
                          className="font-mono tabular-nums"
                          value={field.state.value}
                          onValueChange={(next) => {
                            field.handleChange(next);
                            if (fieldErrors.date) {
                              setFieldErrors((prev) => ({ ...prev, date: undefined }));
                            }
                          }}
                        />
                        {fieldErrors.date ? (
                          <FieldError match>{fieldErrors.date}</FieldError>
                        ) : null}
                      </Field>
                    )}
                  </form.Field>

                  <form.Field name="venue">
                    {(field) => (
                      <Field name={field.name} invalid={fieldErrors.venue ? true : undefined}>
                        <FieldLabel>Venue</FieldLabel>
                        <Input
                          placeholder={leagueDefaults.defaultVenue}
                          maxLength={120}
                          required
                          value={field.state.value}
                          onValueChange={(next) => {
                            field.handleChange(next);
                            if (fieldErrors.venue) {
                              setFieldErrors((prev) => ({ ...prev, venue: undefined }));
                            }
                          }}
                        />
                        {fieldErrors.venue ? (
                          <FieldError match>{fieldErrors.venue}</FieldError>
                        ) : null}
                      </Field>
                    )}
                  </form.Field>
                </div>

                <form.Field name="courtSlots">
                  {(field) => {
                    const courtSlots = field.state.value;
                    return (
                      <Field name={field.name} invalid={fieldErrors.courtSlots ? true : undefined}>
                        <div className="flex flex-wrap items-center justify-between gap-2">
                          <FieldLabel>Court-and-time slots</FieldLabel>
                          <Button
                            type="button"
                            variant="ghost"
                            size="sm"
                            onClick={handleResetDefaults}
                          >
                            <RotateCcwIcon className="h-3.5 w-3.5" aria-hidden="true" />
                            Reset to League defaults
                          </Button>
                        </div>

                        <div className="flex flex-col gap-2 pt-1">
                          {courtSlots.map((slot, index) => (
                            <div
                              key={index}
                              className="flex flex-wrap items-center gap-2 rounded-md border border-border bg-bg p-2 sm:flex-nowrap"
                            >
                              <Input
                                aria-label={`Court name for slot ${index + 1}`}
                                placeholder={`Court ${index + 1}`}
                                value={slot.court}
                                className="flex-1 min-w-32"
                                onValueChange={(nextCourt) => {
                                  field.handleChange(
                                    courtSlots.map((s, idx) =>
                                      idx === index ? { ...s, court: nextCourt } : s,
                                    ),
                                  );
                                }}
                              />
                              <Input
                                type="time"
                                aria-label={`Start time for slot ${index + 1}`}
                                value={slot.startTime}
                                className="w-36 font-mono tabular-nums"
                                onValueChange={(nextTime) => {
                                  field.handleChange(
                                    courtSlots.map((s, idx) =>
                                      idx === index ? { ...s, startTime: nextTime } : s,
                                    ),
                                  );
                                }}
                              />
                              <Button
                                type="button"
                                variant="ghost"
                                size="icon"
                                aria-label={`Remove slot ${index + 1}`}
                                disabled={courtSlots.length <= 1}
                                onClick={() => {
                                  field.handleChange(courtSlots.filter((_, idx) => idx !== index));
                                }}
                              >
                                <Trash2Icon className="h-4 w-4" aria-hidden="true" />
                              </Button>
                            </div>
                          ))}

                          <Button
                            type="button"
                            variant="secondary"
                            size="sm"
                            className="w-fit"
                            disabled={courtSlots.length >= 30}
                            onClick={() => {
                              const lastTime = courtSlots.at(-1)?.startTime ?? "18:30";
                              field.handleChange([
                                ...courtSlots,
                                { court: nextCourtName(courtSlots), startTime: lastTime },
                              ]);
                            }}
                          >
                            <PlusIcon className="h-4 w-4" aria-hidden="true" />
                            Add court slot
                          </Button>
                        </div>

                        {fieldErrors.courtSlots ? (
                          <FieldError match>{fieldErrors.courtSlots}</FieldError>
                        ) : null}
                      </Field>
                    );
                  }}
                </form.Field>
              </>
            ) : null}

            <form.Field name="notes">
              {(field) => (
                <Field name={field.name} invalid={fieldErrors.notes ? true : undefined}>
                  <FieldLabel>
                    {mode === "cancel"
                      ? "Rainout / cancellation note (optional)"
                      : "Notes (optional)"}
                  </FieldLabel>
                  <Textarea
                    rows={2}
                    maxLength={300}
                    placeholder={
                      mode === "cancel"
                        ? "e.g., Rained out — courts closed for the evening"
                        : "e.g., Makeup date moved to Riverside Indoor"
                    }
                    value={field.state.value}
                    onChange={(event) => field.handleChange(event.target.value)}
                  />
                  <FieldDescription>
                    Included in Player notifications and visible on the read-only Season link.
                  </FieldDescription>
                  {fieldErrors.notes ? <FieldError match>{fieldErrors.notes}</FieldError> : null}
                </Field>
              )}
            </form.Field>

            <form.Subscribe selector={(state) => state.isSubmitting}>
              {(submitting) => (
                <div className="flex items-center justify-end gap-2 pt-2">
                  <DialogClose disabled={submitting}>Close</DialogClose>
                  {mode === "cancel" ? (
                    <Button type="submit" variant="danger" disabled={submitting}>
                      {submitting ? "Cancelling & notifying..." : "Cancel League Day & Notify"}
                    </Button>
                  ) : (
                    <Button type="submit" variant="primary" disabled={submitting}>
                      {submitting ? "Rescheduling & notifying..." : "Reschedule & Notify"}
                    </Button>
                  )}
                </div>
              )}
            </form.Subscribe>
          </>
        )}
      </form.Subscribe>
    </form>
  );
}
