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
  priorSeasons,
  onCreated,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  leagueId: string;
  leagueFormat: LeagueFormat;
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
  priorSeasons,
  onClose,
  onCreated,
}: {
  leagueId: string;
  leagueFormat: LeagueFormat;
  priorSeasons: Array<SeasonSummary>;
  onClose: () => void;
  onCreated: (created: SeasonDetail) => Promise<void>;
}) {
  const initialDates = useMemo(() => defaultDateRange(), []);

  const [name, setName] = useState("");
  const [startDate, setStartDate] = useState(initialDates.startDate);
  const [endDate, setEndDate] = useState(initialDates.endDate);
  const [generateSchedule, setGenerateSchedule] = useState(true);
  const [weekdays, setWeekdays] = useState<Array<string>>([initialDates.weekday]);
  const [intervalWeeks, setIntervalWeeks] = useState<"1" | "2">("1");
  const [rolloverFromSeasonId, setRolloverFromSeasonId] = useState<string>(
    priorSeasons[0]?.id ?? "none",
  );
  const [fieldErrors, setFieldErrors] = useState<FieldErrors>({});
  const [serverError, setServerError] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);

  const previewDates = useMemo(() => {
    if (!generateSchedule || !isValidIsoDate(startDate) || !isValidIsoDate(endDate)) {
      return [];
    }
    const nums = weekdays.map((w) => Number.parseInt(w, 10)).filter((n) => !Number.isNaN(n));
    return generateRecurringDates(startDate, endDate, nums, intervalWeeks === "2" ? 2 : 1);
  }, [generateSchedule, startDate, endDate, weekdays, intervalWeeks]);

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

  async function handleSubmit(event: React.FormEvent) {
    event.preventDefault();
    setFieldErrors({});
    setServerError(null);

    const parsedWeekdays = weekdays
      .map((w) => Number.parseInt(w, 10))
      .filter((n) => Number.isInteger(n) && n >= 0 && n <= 6);

    if (generateSchedule && parsedWeekdays.length === 0) {
      setServerError(
        "Select at least one weekday to generate League Days, or turn off auto-generation.",
      );
      return;
    }

    const payload = {
      leagueId,
      name,
      startDate,
      endDate,
      scheduleGenerator: generateSchedule
        ? {
            weekdays: parsedWeekdays,
            intervalWeeks: intervalWeeks === "2" ? 2 : 1,
          }
        : undefined,
      rolloverFromSeasonId:
        priorSeasons.length > 0 && rolloverFromSeasonId !== "none" ? rolloverFromSeasonId : null,
    };

    const parsed = createSeasonSchema.safeParse(payload);
    if (!parsed.success) {
      const nextErrors: FieldErrors = {};
      for (const issue of parsed.error.issues) {
        const key = issue.path[0];
        if ((key === "name" || key === "startDate" || key === "endDate") && !nextErrors[key]) {
          nextErrors[key] = issue.message;
        }
      }
      setFieldErrors(nextErrors);
      if (Object.keys(nextErrors).length === 0) {
        setServerError(parsed.error.issues[0]?.message ?? "Check Season details and try again.");
      }
      return;
    }

    setSubmitting(true);
    try {
      const created = await createSeasonFn({ data: payload });
      await onCreated(created);
      onClose();
    } catch (error) {
      const appError = toAppError(error);
      if (
        appError.field === "name" ||
        appError.field === "startDate" ||
        appError.field === "endDate"
      ) {
        setFieldErrors({ [appError.field]: appError.message });
      } else {
        setServerError(appError.message);
      }
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <form className="flex flex-col gap-4" noValidate onSubmit={handleSubmit}>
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

      <Field name="name" invalid={fieldErrors.name ? true : undefined}>
        <FieldLabel>Season name</FieldLabel>
        <Input
          placeholder="Spring 2026"
          maxLength={100}
          required
          value={name}
          onValueChange={(next) => {
            setName(next);
            if (fieldErrors.name) {
              setFieldErrors((prev) => ({ ...prev, name: undefined }));
            }
          }}
        />
        {fieldErrors.name ? <FieldError match>{fieldErrors.name}</FieldError> : null}
      </Field>

      <div className="grid gap-4 sm:grid-cols-2">
        <Field name="startDate" invalid={fieldErrors.startDate ? true : undefined}>
          <FieldLabel>Start date</FieldLabel>
          <Input
            type="date"
            required
            className="font-mono tabular-nums"
            value={startDate}
            onValueChange={(next) => {
              setStartDate(next);
              if (fieldErrors.startDate) {
                setFieldErrors((prev) => ({ ...prev, startDate: undefined }));
              }
            }}
          />
          {fieldErrors.startDate ? <FieldError match>{fieldErrors.startDate}</FieldError> : null}
        </Field>

        <Field name="endDate" invalid={fieldErrors.endDate ? true : undefined}>
          <FieldLabel>End date</FieldLabel>
          <Input
            type="date"
            required
            className="font-mono tabular-nums"
            value={endDate}
            onValueChange={(next) => {
              setEndDate(next);
              if (fieldErrors.endDate) {
                setFieldErrors((prev) => ({ ...prev, endDate: undefined }));
              }
            }}
          />
          {fieldErrors.endDate ? <FieldError match>{fieldErrors.endDate}</FieldError> : null}
        </Field>
      </div>

      <div className="flex flex-col gap-3 rounded-md border border-border bg-bg p-3">
        <label className="flex items-center gap-2.5 text-callout font-medium text-text cursor-pointer select-none">
          <Checkbox
            checked={generateSchedule}
            onCheckedChange={(checked) => setGenerateSchedule(checked === true)}
          >
            <CheckboxIndicator />
          </Checkbox>
          Generate recurring League Days
        </label>

        {generateSchedule ? (
          <div className="flex flex-col gap-3 pt-1">
            <div className="flex flex-col gap-1.5">
              <span className="text-caption font-medium text-text-muted">Play days</span>
              <ToggleGroup
                multiple
                aria-label="League Day weekdays"
                value={weekdays}
                onValueChange={(next) => setWeekdays(next)}
              >
                {WEEKDAY_OPTIONS.map((opt) => (
                  <Toggle key={opt.value} value={opt.value} aria-label={opt.fullLabel}>
                    {opt.label}
                  </Toggle>
                ))}
              </ToggleGroup>
            </div>

            <div className="flex flex-wrap items-center justify-between gap-3">
              <div className="flex flex-col gap-1">
                <span className="text-caption font-medium text-text-muted">Cadence</span>
                <SegmentedControl
                  value={intervalWeeks}
                  onValueChange={(next) => {
                    if (next === "1" || next === "2") {
                      setIntervalWeeks(next);
                    }
                  }}
                >
                  <SegmentedControlIndicator />
                  <SegmentedControlItem value="1">Weekly</SegmentedControlItem>
                  <SegmentedControlItem value="2">Every 2 weeks</SegmentedControlItem>
                </SegmentedControl>
              </div>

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

      {priorSeasons.length > 0 ? (
        <Field name="rolloverFromSeasonId">
          <FieldLabel>Roster &amp; Sub List rollover</FieldLabel>
          <Select
            items={rolloverItems}
            value={rolloverFromSeasonId}
            onValueChange={(next) => {
              if (typeof next === "string") {
                setRolloverFromSeasonId(next);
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
            {leagueFormat === "team" ? "Teams and Team members" : "Player Pool members"} plus your
            active Sub List.
          </FieldDescription>
        </Field>
      ) : null}

      <div className="flex items-center justify-end gap-2 pt-2">
        <DialogClose disabled={submitting}>Cancel</DialogClose>
        <Button type="submit" variant="primary" disabled={submitting}>
          {submitting ? "Creating Season..." : "Create Season"}
        </Button>
      </div>
    </form>
  );
}
