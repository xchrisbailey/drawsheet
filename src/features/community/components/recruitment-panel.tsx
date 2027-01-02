import { useForm } from "@tanstack/react-form";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { MegaphoneIcon, PencilIcon } from "lucide-react";
import { useState } from "react";
import { Button } from "#/components/ui/button.tsx";
import { Card } from "#/components/ui/card.tsx";
import { Checkbox, CheckboxIndicator } from "#/components/ui/checkbox.tsx";
import {
  Dialog,
  DialogBackdrop,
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
import { FeeSummary } from "#/features/leagues/components/fee-summary.tsx";
import type { SeasonDetail } from "#/features/seasons/seasons.server.ts";
import { toAppError } from "#/server/errors.ts";
import { closeRecruitmentFn, updateRecruitmentSettingsFn } from "../recruitment.functions.ts";
import { recruitmentSettingsQueryOptions } from "../recruitment.queries.ts";
import type { RecruitmentEntryMode } from "../recruitment.schema.ts";
import type { RecruitmentSettings } from "../recruitment.server.ts";

export type RecruitmentSettingsFormValues = {
  listed: boolean;
  location: string;
  schedule: string;
  level: string;
  capacity: number;
  subOpen: boolean;
  entry: RecruitmentEntryMode;
};

type RecruitmentField = "location" | "schedule" | "level" | "capacity" | "entry";
type RecruitmentFieldErrors = Partial<Record<RecruitmentField, string>>;

function isRecruitmentField(value: string | undefined): value is RecruitmentField {
  return (
    value === "location" ||
    value === "schedule" ||
    value === "level" ||
    value === "capacity" ||
    value === "entry"
  );
}

function formatDiscipline(discipline: SeasonDetail["league"]["discipline"]): string {
  return discipline === "singles" ? "Singles" : "Doubles";
}

function formatLeagueFormat(format: SeasonDetail["league"]["format"]): string {
  return format === "team" ? "Team" : "Player Pool";
}

export function RecruitmentSettingsEditor({
  settings,
  onSubmit,
  onCancel,
}: {
  settings: RecruitmentSettings;
  onSubmit: (values: RecruitmentSettingsFormValues) => Promise<void>;
  onCancel: () => void;
}) {
  const [fieldErrors, setFieldErrors] = useState<RecruitmentFieldErrors>({});
  const [formError, setFormError] = useState<string | null>(null);

  function clearFieldError(field: RecruitmentField) {
    setFieldErrors((prev) => {
      if (!prev[field]) {
        return prev;
      }
      const next = { ...prev };
      delete next[field];
      return next;
    });
  }

  const [defaultValues] = useState(() => ({
    listed: settings.listed,
    location: settings.location,
    schedule: settings.schedule,
    level: settings.level,
    capacityText: String(settings.capacity),
    subOpen: settings.subOpen,
    entry: settings.entry,
  }));

  const form = useForm({
    defaultValues,
    onSubmit: async ({ value }) => {
      setFormError(null);

      const nextErrors: RecruitmentFieldErrors = {};
      const trimmedLocation = value.location.trim();
      const trimmedSchedule = value.schedule.trim();
      const trimmedLevel = value.level.trim();
      const parsedCapacity = Number(value.capacityText);

      if (!trimmedLocation) {
        nextErrors.location = "Enter where this Season plays.";
      }
      if (!trimmedSchedule) {
        nextErrors.schedule = "Describe when this Season plays.";
      }
      if (!trimmedLevel) {
        nextErrors.level = "Describe the expected rating level.";
      }
      if (!Number.isInteger(parsedCapacity) || parsedCapacity < 1) {
        nextErrors.capacity = "Enter a whole number of Players (at least 1).";
      } else if (parsedCapacity > 1000) {
        nextErrors.capacity = "Capacity cannot exceed 1000 Players.";
      } else if (parsedCapacity < settings.rosterCount) {
        nextErrors.capacity = `Capacity cannot be less than the ${settings.rosterCount} ${settings.rosterCount === 1 ? "Player" : "Players"} already on the regular roster.`;
      }

      if (Object.keys(nextErrors).length > 0) {
        setFieldErrors(nextErrors);
        return;
      }

      setFieldErrors({});
      try {
        await onSubmit({
          listed: value.listed,
          location: trimmedLocation,
          schedule: trimmedSchedule,
          level: trimmedLevel,
          capacity: parsedCapacity,
          subOpen: value.subOpen,
          entry: value.entry,
        });
      } catch (error) {
        const appError = toAppError(error);
        if (isRecruitmentField(appError.field)) {
          setFieldErrors({ [appError.field]: appError.message });
        } else {
          setFormError(appError.message);
        }
      }
    },
  });

  return (
    <form
      onSubmit={(event) => {
        event.preventDefault();
        void form.handleSubmit();
      }}
      className="flex flex-col gap-4"
      noValidate
    >
      <form.Subscribe selector={(state) => state.isSubmitting}>
        {(busy) => (
          <>
            <form.Field name="listed">
              {(field) => (
                <div className="flex flex-col gap-1">
                  <label className="flex cursor-pointer items-center gap-2 text-callout text-text select-none">
                    <Checkbox
                      checked={field.state.value}
                      onCheckedChange={(next) => field.handleChange(next === true)}
                      disabled={busy}
                    >
                      <CheckboxIndicator />
                    </Checkbox>
                    <span>Publish recruitment listing</span>
                  </label>
                  <p className="text-caption text-text-muted">
                    Unlisted Seasons stay hidden from discovery. An open Sub List still accepts
                    invitations.
                  </p>
                </div>
              )}
            </form.Field>

            <form.Field name="location">
              {(field) => (
                <Field name="location" invalid={fieldErrors.location ? true : undefined}>
                  <FieldLabel>Location</FieldLabel>
                  <Input
                    placeholder="Oakridge Tennis Center"
                    maxLength={200}
                    value={field.state.value}
                    onValueChange={(next) => {
                      field.handleChange(next);
                      clearFieldError("location");
                    }}
                    disabled={busy}
                  />
                  {fieldErrors.location ? (
                    <FieldError match>{fieldErrors.location}</FieldError>
                  ) : null}
                </Field>
              )}
            </form.Field>

            <form.Field name="schedule">
              {(field) => (
                <Field name="schedule" invalid={fieldErrors.schedule ? true : undefined}>
                  <FieldLabel>Schedule</FieldLabel>
                  <Textarea
                    placeholder="Tuesdays 6:30–8:30 PM, May 5–Jun 30"
                    maxLength={300}
                    value={field.state.value}
                    onValueChange={(next) => {
                      field.handleChange(next);
                      clearFieldError("schedule");
                    }}
                    disabled={busy}
                  />
                  {fieldErrors.schedule ? (
                    <FieldError match>{fieldErrors.schedule}</FieldError>
                  ) : null}
                </Field>
              )}
            </form.Field>

            <form.Field name="level">
              {(field) => (
                <Field name="level" invalid={fieldErrors.level ? true : undefined}>
                  <FieldLabel>Rating expectations</FieldLabel>
                  <Input
                    placeholder="3.5–4.5 NTRP (self-reported)"
                    maxLength={120}
                    value={field.state.value}
                    onValueChange={(next) => {
                      field.handleChange(next);
                      clearFieldError("level");
                    }}
                    disabled={busy}
                  />
                  {fieldErrors.level ? <FieldError match>{fieldErrors.level}</FieldError> : null}
                </Field>
              )}
            </form.Field>

            <form.Field name="capacityText">
              {(field) => (
                <Field name="capacity" invalid={fieldErrors.capacity ? true : undefined}>
                  <FieldLabel>Regular roster capacity</FieldLabel>
                  <Input
                    type="number"
                    inputMode="numeric"
                    min={1}
                    max={1000}
                    step={1}
                    className="font-mono tabular-nums"
                    value={field.state.value}
                    onValueChange={(next) => {
                      field.handleChange(next);
                      clearFieldError("capacity");
                    }}
                    disabled={busy}
                  />
                  <FieldDescription>
                    Total regular roster spots, including the {settings.rosterCount} already
                    rostered in this Season. Sub List Players do not count against capacity.
                  </FieldDescription>
                  {fieldErrors.capacity ? (
                    <FieldError match>{fieldErrors.capacity}</FieldError>
                  ) : null}
                </Field>
              )}
            </form.Field>

            <form.Field name="entry">
              {(field) => (
                <Field name="entry" invalid={fieldErrors.entry ? true : undefined}>
                  <FieldLabel>Entry mode</FieldLabel>
                  <SegmentedControl
                    aria-label="Entry mode"
                    value={field.state.value}
                    onValueChange={(next) => {
                      if (next === "approval" || next === "instant") {
                        field.handleChange(next);
                        clearFieldError("entry");
                      }
                    }}
                    disabled={busy}
                  >
                    <SegmentedControlIndicator />
                    <SegmentedControlItem value="approval">Approval required</SegmentedControlItem>
                    <SegmentedControlItem value="instant">Instant entry</SegmentedControlItem>
                  </SegmentedControl>
                  <FieldDescription>
                    {field.state.value === "instant"
                      ? "Players who join are added directly to the regular roster until capacity is full."
                      : "Players submit an application for an Organizer to approve."}
                  </FieldDescription>
                  {fieldErrors.entry ? <FieldError match>{fieldErrors.entry}</FieldError> : null}
                </Field>
              )}
            </form.Field>

            <form.Field name="subOpen">
              {(field) => (
                <div className="flex flex-col gap-1">
                  <label className="flex cursor-pointer items-center gap-2 text-callout text-text select-none">
                    <Checkbox
                      checked={field.state.value}
                      onCheckedChange={(next) => field.handleChange(next === true)}
                      disabled={busy}
                    >
                      <CheckboxIndicator />
                    </Checkbox>
                    <span>Open Sub List to new Subs</span>
                  </label>
                  <p className="text-caption text-text-muted">
                    Allows Players to volunteer for the Sub List without changing regular roster
                    capacity.
                  </p>
                </div>
              )}
            </form.Field>

            <div className="rounded-md border border-border bg-bg p-3 flex flex-col gap-1">
              <p className="text-caption font-medium text-text-muted">
                {formatDiscipline(settings.discipline)} · {formatLeagueFormat(settings.format)}
              </p>
              <FeeSummary fee={settings.fee} layout="inline" />
            </div>

            {formError ? (
              <div
                role="alert"
                className="rounded-md border border-danger bg-danger-subtle px-3 py-2 text-callout text-danger-text"
              >
                {formError}
              </div>
            ) : null}

            <div className="flex flex-wrap items-center justify-end gap-2">
              <Button
                variant="secondary"
                size="sm"
                type="button"
                disabled={busy}
                onClick={onCancel}
              >
                Cancel
              </Button>
              <Button variant="primary" size="sm" type="submit" disabled={busy}>
                Save recruitment
              </Button>
            </div>
          </>
        )}
      </form.Subscribe>
    </form>
  );
}

export function SeasonRecruitmentPanel({
  detail,
}: {
  detail: {
    league: Pick<SeasonDetail["league"], "id" | "discipline" | "format">;
    season: Pick<SeasonDetail["season"], "id" | "name">;
  };
}) {
  const leagueId = detail.league.id;
  const seasonId = detail.season.id;
  const queryClient = useQueryClient();
  const settingsQuery = useQuery(recruitmentSettingsQueryOptions(leagueId, seasonId));

  const [editorOpen, setEditorOpen] = useState(false);
  const [busy, setBusy] = useState(false);
  const [statusNotice, setStatusNotice] = useState<string | null>(null);
  const [actionError, setActionError] = useState<string | null>(null);

  const settings = settingsQuery.data;

  async function refreshRecruitment() {
    await queryClient.invalidateQueries({ queryKey: ["community"] });
  }

  async function handleSave(values: RecruitmentSettingsFormValues) {
    await updateRecruitmentSettingsFn({
      data: { leagueId, seasonId, ...values },
    });
    await refreshRecruitment();
    setEditorOpen(false);
    setStatusNotice(
      values.listed
        ? "Recruitment listing published."
        : "Recruitment settings saved; the Season is not listed.",
    );
  }

  async function handleCloseRecruitment() {
    setActionError(null);
    setStatusNotice(null);
    setBusy(true);
    try {
      await closeRecruitmentFn({ data: { leagueId, seasonId } });
      await refreshRecruitment();
      setStatusNotice("Recruitment closed. Existing Teams and memberships are unchanged.");
    } catch (error) {
      setActionError(toAppError(error).message);
    } finally {
      setBusy(false);
    }
  }

  return (
    <Card className="flex flex-col gap-4">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div className="min-w-0 flex-1 flex flex-col gap-1">
          <div className="flex items-center gap-2">
            <MegaphoneIcon className="h-4 w-4 text-text-muted" aria-hidden="true" />
            <h3 className="text-title3 text-text">Recruitment</h3>
          </div>
          <p className="text-callout text-text-muted">
            Publish this Season to Players discovering leagues, with location, schedule, rating
            expectations, Fees, open places and Sub List openings.
          </p>
        </div>
        {settings ? (
          <div className="flex flex-wrap items-center gap-2">
            <Button
              variant="secondary"
              size="sm"
              onClick={() => {
                setActionError(null);
                setStatusNotice(null);
                setEditorOpen(true);
              }}
            >
              <PencilIcon className="h-3.5 w-3.5" aria-hidden="true" />
              {settings.listed ? "Edit listing" : "Configure recruitment"}
            </Button>
            {settings.listed || settings.subOpen ? (
              <Button variant="ghost" size="sm" disabled={busy} onClick={handleCloseRecruitment}>
                Close recruitment
              </Button>
            ) : null}
          </div>
        ) : null}
      </div>

      {settingsQuery.isPending ? (
        <p className="text-callout text-text-muted">Loading recruitment settings…</p>
      ) : null}

      {settingsQuery.isError ? (
        <div
          role="alert"
          className="rounded-md border border-danger bg-danger-subtle px-3 py-2 text-callout text-danger-text"
        >
          {toAppError(settingsQuery.error).message}
        </div>
      ) : null}

      {actionError ? (
        <div
          role="alert"
          className="rounded-md border border-danger bg-danger-subtle px-3 py-2 text-callout text-danger-text"
        >
          {actionError}
        </div>
      ) : null}

      {statusNotice ? (
        <div
          role="status"
          className="flex flex-wrap items-center justify-between gap-2 rounded-md border border-success bg-success-subtle px-3 py-2 text-callout text-success-text"
        >
          <span>{statusNotice}</span>
          <Button variant="ghost" size="sm" onClick={() => setStatusNotice(null)}>
            Dismiss
          </Button>
        </div>
      ) : null}

      {settings ? (
        <div className="flex flex-col gap-4">
          <div className="flex flex-wrap items-center gap-2">
            <span
              className={
                settings.listed
                  ? "rounded-full bg-success-subtle px-2.5 py-0.5 text-caption font-medium text-success-text"
                  : "rounded-full bg-bg-subtle px-2.5 py-0.5 text-caption font-medium text-text-muted"
              }
            >
              {settings.listed ? "Listed publicly" : "Unlisted"}
            </span>
            <span className="rounded-full bg-bg-subtle px-2.5 py-0.5 text-caption font-medium text-text-muted">
              {settings.entry === "instant" ? "Instant entry" : "Approval required"}
            </span>
            <span className="rounded-full bg-bg-subtle px-2.5 py-0.5 text-caption font-medium text-text-muted">
              {settings.subOpen ? "Sub List open" : "Sub List closed"}
            </span>
            <span className="rounded-full bg-bg-subtle px-2.5 py-0.5 text-caption font-medium text-text-muted">
              {formatDiscipline(settings.discipline)} · {formatLeagueFormat(settings.format)}
            </span>
          </div>

          <dl className="grid gap-3 sm:grid-cols-2">
            <div className="flex min-w-0 flex-col gap-1">
              <dt className="text-caption font-medium text-text-muted">Location</dt>
              <dd className="wrap-anywhere text-callout text-text">
                {settings.location || "Not set"}
              </dd>
            </div>
            <div className="flex min-w-0 flex-col gap-1">
              <dt className="text-caption font-medium text-text-muted">Schedule</dt>
              <dd className="wrap-anywhere text-callout text-text">
                {settings.schedule || "Not set"}
              </dd>
            </div>
            <div className="flex min-w-0 flex-col gap-1">
              <dt className="text-caption font-medium text-text-muted">Rating expectations</dt>
              <dd className="wrap-anywhere text-callout text-text">
                {settings.level || "Not set"}
              </dd>
            </div>
            <div className="flex min-w-0 flex-col gap-1">
              <dt className="text-caption font-medium text-text-muted">Fees</dt>
              <dd>
                <FeeSummary fee={settings.fee} layout="inline" />
              </dd>
            </div>
          </dl>

          <div className="flex flex-wrap items-center justify-between gap-2 rounded-md border border-border bg-bg p-3">
            <div className="flex flex-col gap-0.5">
              <p className="text-caption font-medium text-text-muted">
                Regular roster capacity (including existing Players)
              </p>
              <p className="font-mono tabular-nums text-callout text-text">
                {settings.rosterCount} of {settings.capacity} filled · {settings.remaining}{" "}
                remaining
              </p>
            </div>
            {!settings.listed ? (
              <p className="text-caption text-text-muted">
                Hidden from public discovery. Existing Teams and memberships are unaffected.
              </p>
            ) : null}
          </div>
        </div>
      ) : null}

      <Dialog open={editorOpen} onOpenChange={setEditorOpen}>
        <DialogBackdrop />
        <DialogContent className="max-w-xl">
          {editorOpen && settings ? (
            <>
              <DialogTitle>Recruitment listing</DialogTitle>
              <DialogDescription>
                Set the details Players see for {detail.season.name} and whether they join instantly
                or require approval.
              </DialogDescription>
              <RecruitmentSettingsEditor
                settings={settings}
                onSubmit={handleSave}
                onCancel={() => setEditorOpen(false)}
              />
            </>
          ) : null}
        </DialogContent>
      </Dialog>
    </Card>
  );
}
