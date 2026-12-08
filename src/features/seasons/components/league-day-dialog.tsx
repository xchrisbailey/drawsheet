import { useForm } from "@tanstack/react-form";
import { PlusIcon, RotateCcwIcon, Trash2Icon } from "lucide-react";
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
import { Textarea } from "#/components/ui/textarea.tsx";
import { nextCourtName } from "#/features/leagues/court-slots.ts";
import { addLeagueDayFn, updateLeagueDayFn } from "#/features/seasons/seasons.functions.ts";
import { addLeagueDaySchema, updateLeagueDaySchema } from "#/features/seasons/seasons.schema.ts";
import type { SeasonLeagueDay } from "#/features/seasons/seasons.server.ts";
import { toAppError } from "#/server/errors.ts";
import type { CourtSlot } from "#/server/schema.ts";

type FieldErrors = Partial<Record<"date" | "venue" | "courtSlots" | "notes", string>>;

export function LeagueDayDialog({
  open,
  onOpenChange,
  leagueId,
  seasonId,
  leagueDefaults,
  editingDay,
  onSaved,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  leagueId: string;
  seasonId: string;
  leagueDefaults: { defaultVenue: string; defaultCourtSlots: Array<CourtSlot> };
  editingDay: SeasonLeagueDay | null;
  onSaved: () => Promise<void>;
}) {
  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogBackdrop />
      <DialogContent className="max-w-xl">
        {open ? (
          <LeagueDayBody
            key={editingDay?.id ?? "new-day"}
            leagueId={leagueId}
            seasonId={seasonId}
            leagueDefaults={leagueDefaults}
            editingDay={editingDay}
            onClose={() => onOpenChange(false)}
            onSaved={onSaved}
          />
        ) : null}
      </DialogContent>
    </Dialog>
  );
}

function defaultLeagueDayDate(): string {
  return new Date(Date.now() + 7 * 86_400_000).toISOString().slice(0, 10);
}

function LeagueDayBody({
  leagueId,
  seasonId,
  leagueDefaults,
  editingDay,
  onClose,
  onSaved,
}: {
  leagueId: string;
  seasonId: string;
  leagueDefaults: { defaultVenue: string; defaultCourtSlots: Array<CourtSlot> };
  editingDay: SeasonLeagueDay | null;
  onClose: () => void;
  onSaved: () => Promise<void>;
}) {
  const isEdit = editingDay !== null;

  const [fieldErrors, setFieldErrors] = useState<FieldErrors>({});
  const [serverError, setServerError] = useState<string | null>(null);

  const form = useForm({
    defaultValues: {
      date: editingDay?.date ?? defaultLeagueDayDate(),
      venue: editingDay?.venue ?? leagueDefaults.defaultVenue,
      courtSlots: (editingDay?.courtSlots ?? leagueDefaults.defaultCourtSlots).map((s) => ({
        court: s.court,
        startTime: s.startTime,
      })),
      notes: editingDay?.notes ?? "",
    },
    onSubmit: async ({ value }) => {
      setFieldErrors({});
      setServerError(null);

      const payload = isEdit
        ? {
            leagueId,
            seasonId,
            leagueDayId: editingDay.id,
            date: value.date,
            venue: value.venue,
            courtSlots: value.courtSlots,
            notes: value.notes.trim() || null,
          }
        : {
            leagueId,
            seasonId,
            date: value.date,
            venue: value.venue,
            courtSlots: value.courtSlots,
            notes: value.notes.trim() || null,
          };

      const parsed = isEdit
        ? updateLeagueDaySchema.safeParse(payload)
        : addLeagueDaySchema.safeParse(payload);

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
          setServerError(parsed.error.issues[0]?.message ?? "Check League Day details.");
        }
        return;
      }

      try {
        if (isEdit) {
          await updateLeagueDayFn({
            data: {
              leagueId,
              seasonId,
              leagueDayId: editingDay.id,
              date: value.date,
              venue: value.venue,
              courtSlots: value.courtSlots,
              notes: value.notes.trim() || null,
            },
          });
        } else {
          await addLeagueDayFn({
            data: {
              leagueId,
              seasonId,
              date: value.date,
              venue: value.venue,
              courtSlots: value.courtSlots,
              notes: value.notes.trim() || null,
            },
          });
        }
        await onSaved();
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
        <DialogTitle>{isEdit ? "Edit League Day" : "Add League Day"}</DialogTitle>
        <DialogDescription>
          Changes here apply only to this League Day and never alter other League Days or League
          defaults.
        </DialogDescription>
      </div>

      {serverError ? (
        <div
          role="alert"
          className="rounded-md border border-danger bg-danger-subtle px-3 py-2.5 text-callout text-danger-text"
        >
          {serverError}
        </div>
      ) : null}

      <div className="grid gap-4 sm:grid-cols-2">
        <form.Field name="date">
          {(field) => (
            <Field name={field.name} invalid={fieldErrors.date ? true : undefined}>
              <FieldLabel>Date</FieldLabel>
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
              {fieldErrors.date ? <FieldError match>{fieldErrors.date}</FieldError> : null}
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
              {fieldErrors.venue ? <FieldError match>{fieldErrors.venue}</FieldError> : null}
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
                <Button type="button" variant="ghost" size="sm" onClick={handleResetDefaults}>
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

      <form.Field name="notes">
        {(field) => (
          <Field name={field.name} invalid={fieldErrors.notes ? true : undefined}>
            <FieldLabel>Notes (optional)</FieldLabel>
            <Textarea
              rows={2}
              maxLength={300}
              placeholder="e.g., Courts 1-2 closed for resurfacing — moved to Riverside Park"
              value={field.state.value}
              onChange={(event) => field.handleChange(event.target.value)}
            />
            <FieldDescription>
              Visible on this League Day and the read-only Season link.
            </FieldDescription>
            {fieldErrors.notes ? <FieldError match>{fieldErrors.notes}</FieldError> : null}
          </Field>
        )}
      </form.Field>

      <form.Subscribe selector={(state) => state.isSubmitting}>
        {(submitting) => (
          <div className="flex items-center justify-end gap-2 pt-2">
            <DialogClose disabled={submitting}>Cancel</DialogClose>
            <Button type="submit" variant="primary" disabled={submitting}>
              {submitting
                ? isEdit
                  ? "Saving changes..."
                  : "Adding League Day..."
                : isEdit
                  ? "Save League Day"
                  : "Add League Day"}
            </Button>
          </div>
        )}
      </form.Subscribe>
    </form>
  );
}
