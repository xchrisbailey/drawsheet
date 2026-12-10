import { useForm } from "@tanstack/react-form";
import { useMemo, useState } from "react";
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
import { Field, FieldDescription, FieldError, FieldLabel } from "#/components/ui/field.tsx";
import { Input } from "#/components/ui/input.tsx";
import {
  SegmentedControl,
  SegmentedControlIndicator,
  SegmentedControlItem,
} from "#/components/ui/segmented-control.tsx";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "#/components/ui/select.tsx";
import { Toggle, ToggleGroup } from "#/components/ui/toggle.tsx";
import type { Fee } from "#/features/leagues/fees.ts";
import { formatFee } from "#/features/leagues/fees.ts";
import { FeeFields } from "#/features/leagues/components/fee-fields.tsx";
import { createSeasonFn } from "#/features/seasons/seasons.functions.ts";
import {
  createSeasonSchema,
  generateRecurringDates,
  getIsoDateWeekday,
  isValidIsoDate,
} from "#/features/seasons/seasons.schema.ts";
import type { SeasonDetail, SeasonSummary } from "#/features/seasons/seasons.server.ts";
import { toAppError } from "#/server/errors.ts";
import type { LeagueFormat } from "#/server/schema.ts";

const WEEKDAY_OPTIONS = [
  { value: "0", label: "Sun", fullLabel: "Sunday" },
  { value: "1", label: "Mon", fullLabel: "Monday" },
  { value: "2", label: "Tue", fullLabel: "Tuesday" },
  { value: "3", label: "Wed", fullLabel: "Wednesday" },
  { value: "4", label: "Thu", fullLabel: "Thursday" },
  { value: "5", label: "Fri", fullLabel: "Friday" },
  { value: "6", label: "Sat", fullLabel: "Saturday" },
] as const;

type FieldErrors = Partial<Record<"name" | "startDate" | "endDate", string>>;

export function SeasonCreateDialog({
  open,
  onOpenChange,
  leagueId,
  leagueFormat,
  leagueFee,
  priorSeasons,
  onCreated,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  leagueId: string;
  leagueFormat: LeagueFormat;
  leagueFee: Fee;
  priorSeasons: Array<SeasonSummary>;
  onCreated: (created: SeasonDetail) => Promise<void>;
}) {
  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogBackdrop />
      <DialogContent className="max-w-xl">
        {open ? (
          <SeasonCreateBody
            leagueId={leagueId}
            leagueFormat={leagueFormat}
            leagueFee={leagueFee}
            priorSeasons={priorSeasons}
            onClose={() => onOpenChange(false)}
            onCreated={onCreated}
          />
        ) : null}
      </DialogContent>
    </Dialog>
  );
}

function formatUtcIsoDate(ms: number): string {
  return new Date(ms).toISOString().slice(0, 10);
}

function defaultDateRange() {
  const now = new Date();
  const startMs = Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate() + 7);
  const endMs = startMs + 7 * 7 * 24 * 60 * 60 * 1000;
  const startDate = formatUtcIsoDate(startMs);
  return {
    startDate,
    endDate: formatUtcIsoDate(endMs),
    weekday: String(getIsoDateWeekday(startDate)),
  };
}

function SeasonCreateBody({
  leagueId,
  leagueFormat,
  leagueFee,
  priorSeasons,
  onClose,
  onCreated,
}: {
  leagueId: string;
  leagueFormat: LeagueFormat;
  leagueFee: Fee;
  priorSeasons: Array<SeasonSummary>;
  onClose: () => void;
  onCreated: (created: SeasonDetail) => Promise<void>;
}) {
  const initialDates = useMemo(() => defaultDateRange(), []);

  const [fieldErrors, setFieldErrors] = useState<FieldErrors>({});
  const [feeError, setFeeError] = useState<{ field?: string; message: string } | null>(null);
  const [serverError, setServerError] = useState<string | null>(null);

  const rolloverItems = useMemo(
    () => [
      { value: "none", label: "Start with an empty roster" },
      ...priorSeasons.map((s) => ({
        value: s.id,
        label: `Carry over ${s.name} (${leagueFormat === "team" ? `${s.teamCount} Teams` : `${s.rosterCount} Pool`}, ${s.subListCount} Sub List)`,
      })),
    ],
    [priorSeasons, leagueFormat],
  );

  const form = useForm({
    defaultValues: {
      name: "",
      startDate: initialDates.startDate,
      endDate: initialDates.endDate,
      generateSchedule: true,
      weekdays: [initialDates.weekday] as Array<string>,
      intervalWeeks: "1" as "1" | "2",
      rolloverFromSeasonId: priorSeasons[0]?.id ?? "none",
      useCustomFee: false,
      fee: leagueFee,
    },
    onSubmit: async ({ value }) => {
      setFieldErrors({});
      setFeeError(null);
      setServerError(null);

      const parsedWeekdays = value.weekdays
        .map((w) => Number.parseInt(w, 10))
        .filter((n) => Number.isInteger(n) && n >= 0 && n <= 6);

      if (value.generateSchedule && parsedWeekdays.length === 0) {
        setServerError(
          "Select at least one weekday to generate League Days, or turn off auto-generation.",
        );
        return;
      }

      const payload = {
        leagueId,
        name: value.name,
        startDate: value.startDate,
        endDate: value.endDate,
        scheduleGenerator: value.generateSchedule
          ? {
              weekdays: parsedWeekdays,
              intervalWeeks: value.intervalWeeks === "2" ? 2 : 1,
            }
          : undefined,
        rolloverFromSeasonId:
          priorSeasons.length > 0 && value.rolloverFromSeasonId !== "none"
            ? value.rolloverFromSeasonId
            : null,
        fee: value.useCustomFee ? value.fee : undefined,
      };

      const parsed = createSeasonSchema.safeParse(payload);
      if (!parsed.success) {
        const nextErrors: FieldErrors = {};
        let nextFeeError: { field?: string; message: string } | null = null;
        for (const issue of parsed.error.issues) {
          const key = issue.path[0];
          if (key === "fee") {
            nextFeeError ??= { field: issue.path.map(String).join("."), message: issue.message };
          } else if (
            (key === "name" || key === "startDate" || key === "endDate") &&
            !nextErrors[key]
          ) {
            nextErrors[key] = issue.message;
          }
        }
        setFieldErrors(nextErrors);
        setFeeError(nextFeeError);
        if (Object.keys(nextErrors).length === 0 && !nextFeeError) {
          setServerError(parsed.error.issues[0]?.message ?? "Check Season details and try again.");
        }
        return;
      }

      try {
        const created = await createSeasonFn({ data: payload });
        await onCreated(created);
        onClose();
      } catch (error) {
        const appError = toAppError(error);
        if (appError.field?.startsWith("fee.")) {
          setFeeError({ field: appError.field, message: appError.message });
        } else if (
          appError.field === "name" ||
          appError.field === "startDate" ||
          appError.field === "endDate"
        ) {
          setFieldErrors({ [appError.field]: appError.message });
        } else {
          setServerError(appError.message);
        }
      }
    },
  });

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
        <DialogTitle>New Season</DialogTitle>
        <DialogDescription>
          Set Season dates, optionally generate recurring League Days from League defaults, and
          carry over a prior Season&apos;s roster in one click.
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

      <form.Field name="name">
        {(field) => (
          <Field name={field.name} invalid={fieldErrors.name ? true : undefined}>
            <FieldLabel>Season name</FieldLabel>
            <Input
              placeholder="Spring 2026"
              maxLength={100}
              required
              value={field.state.value}
              onValueChange={(next) => {
                field.handleChange(next);
                if (fieldErrors.name) {
                  setFieldErrors((prev) => ({ ...prev, name: undefined }));
                }
              }}
            />
            {fieldErrors.name ? <FieldError match>{fieldErrors.name}</FieldError> : null}
          </Field>
        )}
      </form.Field>

      <div className="grid gap-4 sm:grid-cols-2">
        <form.Field name="startDate">
          {(field) => (
            <Field name={field.name} invalid={fieldErrors.startDate ? true : undefined}>
              <FieldLabel>Start date</FieldLabel>
              <Input
                type="date"
                required
                className="font-mono tabular-nums"
                value={field.state.value}
                onValueChange={(next) => {
                  field.handleChange(next);
                  if (fieldErrors.startDate) {
                    setFieldErrors((prev) => ({ ...prev, startDate: undefined }));
                  }
                }}
              />
              {fieldErrors.startDate ? (
                <FieldError match>{fieldErrors.startDate}</FieldError>
              ) : null}
            </Field>
          )}
        </form.Field>

        <form.Field name="endDate">
          {(field) => (
            <Field name={field.name} invalid={fieldErrors.endDate ? true : undefined}>
              <FieldLabel>End date</FieldLabel>
              <Input
                type="date"
                required
                className="font-mono tabular-nums"
                value={field.state.value}
                onValueChange={(next) => {
                  field.handleChange(next);
                  if (fieldErrors.endDate) {
                    setFieldErrors((prev) => ({ ...prev, endDate: undefined }));
                  }
                }}
              />
              {fieldErrors.endDate ? <FieldError match>{fieldErrors.endDate}</FieldError> : null}
            </Field>
          )}
        </form.Field>
      </div>

      <form.Subscribe
        selector={(state) => ({
          useCustomFee: state.values.useCustomFee,
          fee: state.values.fee,
        })}
      >
        {({ useCustomFee, fee: feeValue }) => (
          <div className="flex flex-col gap-3 rounded-md border border-border bg-bg p-3">
            <Field name="feeOverride">
              <FieldLabel>Fee for this Season</FieldLabel>
              <SegmentedControl
                value={useCustomFee ? "custom" : "default"}
                onValueChange={(next) => {
                  if (next !== "custom" && next !== "default") {
                    return;
                  }
                  form.setFieldValue("useCustomFee", next === "custom");
                  setFeeError(null);
                }}
              >
                <SegmentedControlIndicator />
                <SegmentedControlItem value="default">Use League default</SegmentedControlItem>
                <SegmentedControlItem value="custom">Custom Fee</SegmentedControlItem>
              </SegmentedControl>
              <FieldDescription>
                {useCustomFee
                  ? "Overrides the League default for this Season only."
                  : `${formatFee(leagueFee) ?? "No Fee"}. A Season without a Custom Fee follows later changes to the League default.`}
              </FieldDescription>
            </Field>

            {useCustomFee ? (
              <FeeFields
                context="season"
                value={feeValue}
                onChange={(next) => {
                  form.setFieldValue("fee", next);
                  setFeeError(null);
                }}
                error={feeError}
              />
            ) : null}
          </div>
        )}
      </form.Subscribe>

      <form.Subscribe
        selector={(state) => ({
          generateSchedule: state.values.generateSchedule,
          startDate: state.values.startDate,
          endDate: state.values.endDate,
          weekdays: state.values.weekdays,
          intervalWeeks: state.values.intervalWeeks,
        })}
      >
        {({ generateSchedule, startDate, endDate, weekdays, intervalWeeks }) => {
          const previewDates =
            generateSchedule && isValidIsoDate(startDate) && isValidIsoDate(endDate)
              ? generateRecurringDates(
                  startDate,
                  endDate,
                  weekdays.map((w) => Number.parseInt(w, 10)).filter((n) => !Number.isNaN(n)),
                  intervalWeeks === "2" ? 2 : 1,
                )
              : [];

          return (
            <div className="flex flex-col gap-3 rounded-md border border-border bg-bg p-3">
              <form.Field name="generateSchedule">
                {(field) => (
                  <label className="flex items-center gap-2.5 text-callout font-medium text-text cursor-pointer select-none">
                    <Checkbox
                      checked={field.state.value}
                      onCheckedChange={(checked) => field.handleChange(checked === true)}
                    >
                      <CheckboxIndicator />
                    </Checkbox>
                    Generate recurring League Days
                  </label>
                )}
              </form.Field>

              {generateSchedule ? (
                <div className="flex flex-col gap-3 pt-1">
                  <form.Field name="weekdays">
                    {(field) => (
                      <div className="flex flex-col gap-1.5">
                        <span className="text-caption font-medium text-text-muted">Play days</span>
                        <ToggleGroup
                          multiple
                          aria-label="League Day weekdays"
                          value={field.state.value}
                          onValueChange={(next) => field.handleChange(next)}
                        >
                          {WEEKDAY_OPTIONS.map((opt) => (
                            <Toggle key={opt.value} value={opt.value} aria-label={opt.fullLabel}>
                              {opt.label}
                            </Toggle>
                          ))}
                        </ToggleGroup>
                      </div>
                    )}
                  </form.Field>

                  <div className="flex flex-wrap items-center justify-between gap-3">
                    <form.Field name="intervalWeeks">
                      {(field) => (
                        <div className="flex flex-col gap-1">
                          <span className="text-caption font-medium text-text-muted">Cadence</span>
                          <SegmentedControl
                            value={field.state.value}
                            onValueChange={(next) => {
                              if (next === "1" || next === "2") {
                                field.handleChange(next);
                              }
                            }}
                          >
                            <SegmentedControlIndicator />
                            <SegmentedControlItem value="1">Weekly</SegmentedControlItem>
                            <SegmentedControlItem value="2">Every 2 weeks</SegmentedControlItem>
                          </SegmentedControl>
                        </div>
                      )}
                    </form.Field>

                    <span className="text-callout text-text-muted">
                      <span className="font-mono tabular-nums font-medium text-text">
                        {previewDates.length}
                      </span>{" "}
                      {previewDates.length === 1 ? "League Day" : "League Days"} will inherit League
                      defaults
                    </span>
                  </div>
                </div>
              ) : (
                <p className="text-caption text-text-muted">
                  You can add individual League Days or generate a schedule later.
                </p>
              )}
            </div>
          );
        }}
      </form.Subscribe>

      {priorSeasons.length > 0 ? (
        <form.Field name="rolloverFromSeasonId">
          {(field) => (
            <Field name={field.name}>
              <FieldLabel>Roster &amp; Sub List rollover</FieldLabel>
              <Select
                items={rolloverItems}
                value={field.state.value}
                onValueChange={(next) => {
                  if (typeof next === "string") {
                    field.handleChange(next);
                  }
                }}
              >
                <SelectTrigger>
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  {rolloverItems.map((item) => (
                    <SelectItem key={item.value} value={item.value}>
                      {item.label}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
              <FieldDescription>
                One-click rollover copies active{" "}
                {leagueFormat === "team" ? "Teams and Team members" : "Player Pool members"} plus
                your active Sub List.
              </FieldDescription>
            </Field>
          )}
        </form.Field>
      ) : null}

      <form.Subscribe selector={(state) => state.isSubmitting}>
        {(submitting) => (
          <div className="flex items-center justify-end gap-2 pt-2">
            <DialogClose disabled={submitting}>Cancel</DialogClose>
            <Button type="submit" variant="primary" disabled={submitting}>
              {submitting ? "Creating Season..." : "Create Season"}
            </Button>
          </div>
        )}
      </form.Subscribe>
    </form>
  );
}
