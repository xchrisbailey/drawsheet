import { useForm } from "@tanstack/react-form";
import { PlusIcon, Trash2Icon } from "lucide-react";
import { useMemo, useState } from "react";
import { Button } from "#/components/ui/button.tsx";
import { Card } from "#/components/ui/card.tsx";
import {
  Combobox,
  ComboboxContent,
  ComboboxEmpty,
  ComboboxInput,
  ComboboxItem,
  ComboboxList,
  ComboboxTrigger,
} from "#/components/ui/combobox.tsx";
import {
  Field,
  FieldDescription,
  FieldError,
  FieldGroup,
  FieldLabel,
  FieldLegend,
  FieldSet,
} from "#/components/ui/field.tsx";
import { Input } from "#/components/ui/input.tsx";
import type { InputProps } from "#/components/ui/input.tsx";
import {
  NumberInput,
  NumberInputControl,
  NumberInputDecrement,
  NumberInputGroup,
  NumberInputIncrement,
} from "#/components/ui/number-input.tsx";
import {
  SegmentedControl,
  SegmentedControlIndicator,
  SegmentedControlItem,
} from "#/components/ui/segmented-control.tsx";
import { Textarea } from "#/components/ui/textarea.tsx";
import { nextCourtName } from "#/features/leagues/court-slots.ts";
import type { Fee, FeeKind } from "#/features/leagues/fees.ts";
import {
  FEE_PAYMENT_NOTE_MAX,
  formatFee,
  formatSubPerPlayFee,
  NO_FEE,
  normalizeFee,
} from "#/features/leagues/fees.ts";
import type { LeagueInput } from "#/features/leagues/leagues.schema.ts";
import {
  isValidIanaTimeZone,
  leagueInputSchema,
  SUPPORTED_TIMEZONES,
} from "#/features/leagues/leagues.schema.ts";
import { fieldFromIssuePath, toAppError } from "#/server/errors.ts";
import type { LeagueDiscipline, LeagueFormat, TeamStandingsMode } from "#/server/schema.ts";

export type LeagueFormProps = {
  mode: "create" | "edit";
  initialValues?: LeagueInput;
  lockStructure?: boolean;
  submitLabel: string;
  pendingLabel: string;
  onSubmit: (values: LeagueInput) => Promise<void>;
  onCancel?: () => void;
};

function defaultBrowserTimezone(): string {
  if (typeof Intl !== "undefined") {
    const resolved = Intl.DateTimeFormat().resolvedOptions().timeZone;
    if (resolved && isValidIanaTimeZone(resolved)) {
      return resolved;
    }
  }
  return "America/New_York";
}

function addMinutesToTime(hhmm: string, deltaMinutes: number): string {
  const parts = /^([01]\d|2[0-3]):([0-5]\d)$/.exec(hhmm);
  if (!parts) {
    return "19:30";
  }
  const hours = Number.parseInt(parts[1] ?? "18", 10);
  const mins = Number.parseInt(parts[2] ?? "00", 10);
  const total = (hours * 60 + mins + deltaMinutes) % (24 * 60);
  const nextH = String(Math.floor(total / 60)).padStart(2, "0");
  const nextM = String(total % 60).padStart(2, "0");
  return `${nextH}:${nextM}`;
}

const DOLLAR_TEXT_PATTERN = /^\d*(?:\.\d{0,2})?$/;

function centsToDollarText(cents: number | null): string {
  if (cents === null) {
    return "";
  }
  return Number.isInteger(cents / 100) ? String(cents / 100) : (cents / 100).toFixed(2);
}

function dollarTextToCents(text: string): number | null {
  if (text === "" || !/\d/.test(text)) {
    return null;
  }
  return Math.round(Number(text) * 100);
}

/** Keeps the raw dollar text so partial input such as "15." survives a keystroke. */
function DollarsInput({
  value,
  onValueChange,
  ...props
}: {
  value: number | null;
  onValueChange: (cents: number | null) => void;
} & Omit<InputProps, "value" | "onValueChange">) {
  const [text, setText] = useState(() => centsToDollarText(value));

  return (
    <Input
      {...props}
      inputMode="decimal"
      value={text}
      onValueChange={(next) => {
        if (!DOLLAR_TEXT_PATTERN.test(next)) {
          return;
        }
        setText(next);
        onValueChange(dollarTextToCents(next));
      }}
    />
  );
}

function FeePreview({ fee }: { fee: Fee }) {
  const formatted = formatFee(fee);
  const subFormatted = formatSubPerPlayFee(fee);

  return (
    <div className="rounded-md border border-border bg-bg p-3 text-callout">
      <p className={formatted ? "font-mono tabular-nums font-medium text-text" : "text-text-muted"}>
        {formatted ?? (fee.kind === "none" ? "No Fee" : "Enter an amount to preview the Fee.")}
      </p>
      {subFormatted ? (
        <p className="mt-0.5 font-mono tabular-nums text-caption text-text-muted">{subFormatted}</p>
      ) : null}
      {fee.paymentNote ? (
        <p className="mt-1 wrap-anywhere text-caption text-text-muted">{fee.paymentNote}</p>
      ) : null}
    </div>
  );
}

export function LeagueForm({
  mode,
  initialValues,
  lockStructure = false,
  submitLabel,
  pendingLabel,
  onSubmit,
  onCancel,
}: LeagueFormProps) {
  const [serverError, setServerError] = useState<{ field?: string; message: string } | null>(null);
  const [savedNotice, setSavedNotice] = useState(false);

  const timezoneItems = useMemo(
    () => SUPPORTED_TIMEZONES.map((tz) => ({ value: tz, label: tz.replaceAll("_", " ") })),
    [],
  );

  const defaults: LeagueInput = initialValues ?? {
    name: "",
    discipline: "doubles",
    format: "team",
    timezone: defaultBrowserTimezone(),
    defaultVenue: "",
    defaultCourtSlots: [
      { court: "Court 1", startTime: "18:30" },
      { court: "Court 2", startTime: "18:30" },
    ],
    teamLinesPerMatch: 3,
    teamStandingsMode: "team_match_wins",
    defaultAskDaysBefore: 5,
    defaultReminderDaysBefore: 2,
    fee: NO_FEE,
  };

  const form = useForm({
    defaultValues: defaults,
    onSubmit: async ({ value }) => {
      setServerError(null);
      setSavedNotice(false);

      const payload: LeagueInput =
        value.format === "team"
          ? {
              ...value,
              teamLinesPerMatch: value.teamLinesPerMatch ?? 3,
              teamStandingsMode: value.teamStandingsMode ?? "team_match_wins",
            }
          : {
              ...value,
              teamLinesPerMatch: null,
              teamStandingsMode: null,
            };

      const parsed = leagueInputSchema.safeParse(payload);
      if (!parsed.success) {
        const issue = parsed.error.issues[0];
        setServerError({
          field: fieldFromIssuePath(issue?.path ?? []),
          message: issue?.message ?? "Check your League settings.",
        });
        return;
      }

      try {
        await onSubmit(parsed.data);
        if (mode === "edit") {
          setSavedNotice(true);
        }
      } catch (error) {
        const appError = toAppError(error);
        setServerError({ field: appError.field, message: appError.message });
      }
    },
  });

  return (
    <form
      className="flex flex-col gap-6"
      noValidate
      onSubmit={(event) => {
        event.preventDefault();
        void form.handleSubmit();
      }}
    >
      {serverError && !serverError.field ? (
        <div
          role="alert"
          className="rounded-md border border-danger bg-danger-subtle px-4 py-3 text-callout text-danger-text"
        >
          {serverError.message}
        </div>
      ) : null}

      {savedNotice ? (
        <div
          role="status"
          className="rounded-md border border-success bg-success-subtle px-4 py-3 text-callout text-success-text"
        >
          League settings saved.
        </div>
      ) : null}

      <Card>
        <FieldSet>
          <FieldLegend>Format &amp; Identity</FieldLegend>
          <FieldGroup>
            <form.Field name="name">
              {(field) => (
                <Field name={field.name} invalid={serverError?.field === "name" ? true : undefined}>
                  <FieldLabel>League name</FieldLabel>
                  <Input
                    placeholder="Tuesday Night Doubles"
                    maxLength={100}
                    required
                    value={field.state.value}
                    onValueChange={(next) => {
                      field.handleChange(next);
                      setSavedNotice(false);
                      if (serverError) {
                        setServerError(null);
                      }
                    }}
                  />
                  {serverError?.field === "name" ? (
                    <FieldError match>{serverError.message}</FieldError>
                  ) : (
                    <FieldError />
                  )}
                </Field>
              )}
            </form.Field>

            <div className="grid gap-4 sm:grid-cols-2">
              <form.Field name="discipline">
                {(field) => (
                  <Field
                    name={field.name}
                    invalid={serverError?.field === "discipline" ? true : undefined}
                  >
                    <FieldLabel>Discipline</FieldLabel>
                    <SegmentedControl
                      disabled={lockStructure}
                      value={field.state.value}
                      onValueChange={(next) => {
                        if (lockStructure) {
                          return;
                        }
                        if (next === "singles" || next === "doubles") {
                          field.handleChange(next satisfies LeagueDiscipline);
                          setSavedNotice(false);
                        }
                      }}
                    >
                      <SegmentedControlIndicator />
                      <SegmentedControlItem value="singles">Singles</SegmentedControlItem>
                      <SegmentedControlItem value="doubles">Doubles</SegmentedControlItem>
                    </SegmentedControl>
                    <FieldDescription>
                      {lockStructure
                        ? "Locked once a Season exists for this League."
                        : "Leagues are strictly singles or doubles—never mixed."}
                    </FieldDescription>
                    {serverError?.field === "discipline" ? (
                      <FieldError match>{serverError.message}</FieldError>
                    ) : null}
                  </Field>
                )}
              </form.Field>

              <form.Field name="format">
                {(field) => (
                  <Field
                    name={field.name}
                    invalid={serverError?.field === "format" ? true : undefined}
                  >
                    <FieldLabel>Format</FieldLabel>
                    <SegmentedControl
                      disabled={lockStructure}
                      value={field.state.value}
                      onValueChange={(next) => {
                        if (lockStructure) {
                          return;
                        }
                        if (next === "team" || next === "pool") {
                          field.handleChange(next satisfies LeagueFormat);
                          if (next === "team") {
                            const lines = form.getFieldValue("teamLinesPerMatch");
                            if (lines === null || lines === undefined) {
                              form.setFieldValue("teamLinesPerMatch", 3);
                            }
                            const modeVal = form.getFieldValue("teamStandingsMode");
                            if (modeVal === null || modeVal === undefined) {
                              form.setFieldValue("teamStandingsMode", "team_match_wins");
                            }
                          }
                          setSavedNotice(false);
                        }
                      }}
                    >
                      <SegmentedControlIndicator />
                      <SegmentedControlItem value="team">Team</SegmentedControlItem>
                      <SegmentedControlItem value="pool">Pool</SegmentedControlItem>
                    </SegmentedControl>
                    <FieldDescription>
                      {lockStructure
                        ? "Locked once a Season exists for this League."
                        : "Team uses fixed Team rosters; Pool pairs individual Players each League Day."}
                    </FieldDescription>
                    {serverError?.field === "format" ? (
                      <FieldError match>{serverError.message}</FieldError>
                    ) : null}
                  </Field>
                )}
              </form.Field>
            </div>

            <form.Subscribe selector={(state) => state.values.format}>
              {(format) =>
                format === "team" ? (
                  <div className="grid gap-4 rounded-md border border-border bg-bg p-4 sm:grid-cols-2">
                    <form.Field name="teamLinesPerMatch">
                      {(field) => (
                        <Field
                          name={field.name}
                          invalid={serverError?.field === "teamLinesPerMatch" ? true : undefined}
                        >
                          <FieldLabel>Lines per Team Match</FieldLabel>
                          <NumberInput
                            value={field.state.value ?? 3}
                            min={1}
                            max={12}
                            onValueChange={(next) => {
                              field.handleChange(next ?? 1);
                              setSavedNotice(false);
                              if (serverError) {
                                setServerError(null);
                              }
                            }}
                          >
                            <NumberInputGroup>
                              <NumberInputDecrement aria-label="Decrease lines per Team Match" />
                              <NumberInputControl />
                              <NumberInputIncrement aria-label="Increase lines per Team Match" />
                            </NumberInputGroup>
                          </NumberInput>
                          <FieldDescription>
                            Default numbered Lines per Team Match (e.g., 3 for Doubles 1–3).
                          </FieldDescription>
                          {serverError?.field === "teamLinesPerMatch" ? (
                            <FieldError match>{serverError.message}</FieldError>
                          ) : null}
                        </Field>
                      )}
                    </form.Field>

                    <form.Field name="teamStandingsMode">
                      {(field) => (
                        <Field
                          name={field.name}
                          invalid={serverError?.field === "teamStandingsMode" ? true : undefined}
                        >
                          <FieldLabel>Standings ranking</FieldLabel>
                          <SegmentedControl
                            value={field.state.value ?? "team_match_wins"}
                            onValueChange={(next) => {
                              if (next === "team_match_wins" || next === "total_line_wins") {
                                field.handleChange(next satisfies TeamStandingsMode);
                                setSavedNotice(false);
                              }
                            }}
                          >
                            <SegmentedControlIndicator />
                            <SegmentedControlItem value="team_match_wins">
                              Team Match wins
                            </SegmentedControlItem>
                            <SegmentedControlItem value="total_line_wins">
                              Total Line wins
                            </SegmentedControlItem>
                          </SegmentedControl>
                          <FieldDescription>
                            Choose whether Season standings rank by Team Match wins or total Line
                            wins.
                          </FieldDescription>
                        </Field>
                      )}
                    </form.Field>
                  </div>
                ) : null
              }
            </form.Subscribe>
          </FieldGroup>
        </FieldSet>
      </Card>

      <Card>
        <FieldSet>
          <FieldLegend>Fee</FieldLegend>
          <FieldGroup>
            <form.Field name="fee.kind">
              {(field) => (
                <Field
                  name={field.name}
                  invalid={serverError?.field === "fee.kind" ? true : undefined}
                >
                  <FieldLabel>Fee kind</FieldLabel>
                  <SegmentedControl
                    value={field.state.value}
                    onValueChange={(next) => {
                      if (next !== "none" && next !== "season" && next !== "per_play") {
                        return;
                      }
                      const currentFee = form.getFieldValue("fee") ?? NO_FEE;
                      form.setFieldValue(
                        "fee",
                        normalizeFee({ ...currentFee, kind: next satisfies FeeKind }),
                      );
                      setSavedNotice(false);
                      if (serverError) {
                        setServerError(null);
                      }
                    }}
                  >
                    <SegmentedControlIndicator />
                    <SegmentedControlItem value="none">No Fee</SegmentedControlItem>
                    <SegmentedControlItem value="season">Season Fee</SegmentedControlItem>
                    <SegmentedControlItem value="per_play">Per-Play Fee</SegmentedControlItem>
                  </SegmentedControl>
                  <FieldDescription>
                    The default Fee for every Season. Drawsheet only displays the Fee; it never
                    collects money.
                  </FieldDescription>
                  {serverError?.field === "fee.kind" ? (
                    <FieldError match>{serverError.message}</FieldError>
                  ) : null}
                </Field>
              )}
            </form.Field>

            <form.Subscribe selector={(state) => state.values.fee?.kind ?? "none"}>
              {(kind) =>
                kind === "none" ? null : (
                  <div className="flex flex-col gap-4">
                    <div className="grid gap-4 sm:grid-cols-2">
                      <form.Field name="fee.amountCents">
                        {(field) => (
                          <Field
                            name={field.name}
                            invalid={serverError?.field === "fee.amountCents" ? true : undefined}
                          >
                            <FieldLabel>
                              {kind === "season" ? "Season Fee" : "Per-Play Fee"}
                            </FieldLabel>
                            <DollarsInput
                              placeholder="120.00"
                              value={field.state.value ?? null}
                              onValueChange={(cents) => {
                                field.handleChange(cents);
                                setSavedNotice(false);
                                if (serverError) {
                                  setServerError(null);
                                }
                              }}
                            />
                            <FieldDescription>
                              Amount in US dollars, for example 120.00.
                            </FieldDescription>
                            {serverError?.field === "fee.amountCents" ? (
                              <FieldError match>{serverError.message}</FieldError>
                            ) : null}
                          </Field>
                        )}
                      </form.Field>

                      {kind === "season" ? (
                        <form.Field name="fee.subPerPlayCents">
                          {(field) => (
                            <Field
                              name={field.name}
                              invalid={
                                serverError?.field === "fee.subPerPlayCents" ? true : undefined
                              }
                            >
                              <FieldLabel>Sub Per-Play Fee</FieldLabel>
                              <DollarsInput
                                placeholder="15.00"
                                value={field.state.value ?? null}
                                onValueChange={(cents) => {
                                  field.handleChange(cents);
                                  setSavedNotice(false);
                                  if (serverError) {
                                    setServerError(null);
                                  }
                                }}
                              />
                              <FieldDescription>
                                Optional. Charged per League Day to Subs instead of the Season Fee.
                              </FieldDescription>
                              {serverError?.field === "fee.subPerPlayCents" ? (
                                <FieldError match>{serverError.message}</FieldError>
                              ) : null}
                            </Field>
                          )}
                        </form.Field>
                      ) : null}
                    </div>

                    <form.Field name="fee.paymentNote">
                      {(field) => (
                        <Field
                          name={field.name}
                          invalid={serverError?.field === "fee.paymentNote" ? true : undefined}
                        >
                          <FieldLabel>Payment note</FieldLabel>
                          <Textarea
                            rows={3}
                            maxLength={FEE_PAYMENT_NOTE_MAX}
                            placeholder="Venmo @chris by week 2"
                            value={field.state.value ?? ""}
                            onValueChange={(next) => {
                              field.handleChange(next);
                              setSavedNotice(false);
                              if (serverError) {
                                setServerError(null);
                              }
                            }}
                          />
                          <FieldDescription>
                            Optional. How and when Players should pay, up to 300 characters.
                          </FieldDescription>
                          {serverError?.field === "fee.paymentNote" ? (
                            <FieldError match>{serverError.message}</FieldError>
                          ) : null}
                        </Field>
                      )}
                    </form.Field>
                  </div>
                )
              }
            </form.Subscribe>

            <form.Subscribe selector={(state) => state.values.fee}>
              {(feeValue) => <FeePreview fee={feeValue ?? NO_FEE} />}
            </form.Subscribe>
          </FieldGroup>
        </FieldSet>
      </Card>

      <Card>
        <FieldSet>
          <FieldLegend>Venue, Courts &amp; Timezone</FieldLegend>
          <FieldGroup>
            <div className="grid gap-4 sm:grid-cols-2">
              <form.Field name="defaultVenue">
                {(field) => (
                  <Field
                    name={field.name}
                    invalid={serverError?.field === "defaultVenue" ? true : undefined}
                  >
                    <FieldLabel>Default venue</FieldLabel>
                    <Input
                      placeholder="Oakridge Tennis Center"
                      maxLength={120}
                      required
                      value={field.state.value}
                      onValueChange={(next) => {
                        field.handleChange(next);
                        setSavedNotice(false);
                        if (serverError) {
                          setServerError(null);
                        }
                      }}
                    />
                    {serverError?.field === "defaultVenue" ? (
                      <FieldError match>{serverError.message}</FieldError>
                    ) : (
                      <FieldError />
                    )}
                  </Field>
                )}
              </form.Field>

              <form.Field name="timezone">
                {(field) => (
                  <Field
                    name={field.name}
                    invalid={serverError?.field === "timezone" ? true : undefined}
                  >
                    <FieldLabel>Timezone (IANA)</FieldLabel>
                    <Combobox
                      autoHighlight
                      value={field.state.value}
                      itemToLabel={(val) => val.replaceAll("_", " ")}
                      onValueChange={(next) => {
                        if (typeof next === "string" && next.length > 0) {
                          field.handleChange(next);
                          setSavedNotice(false);
                          if (serverError) {
                            setServerError(null);
                          }
                        }
                      }}
                    >
                      <div className="flex items-center gap-2">
                        <ComboboxInput placeholder="Search IANA timezone (e.g. America/New_York)" />
                        <ComboboxTrigger aria-label="Show timezones" />
                      </div>
                      <ComboboxContent>
                        <ComboboxEmpty>No matching IANA Timezone.</ComboboxEmpty>
                        <ComboboxList>
                          {timezoneItems.map((tz) => (
                            <ComboboxItem key={tz.value} value={tz.value} label={tz.label}>
                              {tz.value}
                            </ComboboxItem>
                          ))}
                        </ComboboxList>
                      </ComboboxContent>
                    </Combobox>
                    <FieldDescription>
                      All League Day times and ask/reminder schedules use this local Timezone.
                    </FieldDescription>
                    {serverError?.field === "timezone" ? (
                      <FieldError match>{serverError.message}</FieldError>
                    ) : null}
                  </Field>
                )}
              </form.Field>
            </div>

            <form.Field name="defaultCourtSlots">
              {(field) => {
                const slots = field.state.value;
                return (
                  <Field
                    name={field.name}
                    invalid={serverError?.field === "defaultCourtSlots" ? true : undefined}
                  >
                    <FieldLabel>Default court-and-time slots</FieldLabel>
                    <FieldDescription>
                      Add one slot per court. Use different start times for staggered flights.
                    </FieldDescription>

                    <div className="flex flex-col gap-2 pt-1">
                      {slots.map((slot, index) => (
                        <div
                          key={index}
                          className="flex flex-wrap items-center gap-2 rounded-md border border-border bg-bg p-2 sm:flex-nowrap"
                        >
                          <Input
                            aria-label={`Court name for slot ${index + 1}`}
                            placeholder={`Court ${index + 1}`}
                            value={slot.court}
                            className="flex-1 min-w-36"
                            onValueChange={(nextCourt) => {
                              const nextSlots = slots.map((s, idx) =>
                                idx === index ? { ...s, court: nextCourt } : s,
                              );
                              field.handleChange(nextSlots);
                              setSavedNotice(false);
                              if (serverError) {
                                setServerError(null);
                              }
                            }}
                          />
                          <Input
                            type="time"
                            aria-label={`Start time for slot ${index + 1}`}
                            value={slot.startTime}
                            className="w-36 font-mono tabular-nums"
                            onValueChange={(nextTime) => {
                              const nextSlots = slots.map((s, idx) =>
                                idx === index ? { ...s, startTime: nextTime } : s,
                              );
                              field.handleChange(nextSlots);
                              setSavedNotice(false);
                              if (serverError) {
                                setServerError(null);
                              }
                            }}
                          />
                          <Button
                            type="button"
                            variant="ghost"
                            size="icon"
                            aria-label={`Remove slot ${index + 1}`}
                            disabled={slots.length <= 1}
                            onClick={() => {
                              if (slots.length <= 1) {
                                return;
                              }
                              field.handleChange(slots.filter((_, idx) => idx !== index));
                              setSavedNotice(false);
                            }}
                          >
                            <Trash2Icon className="h-4 w-4" aria-hidden="true" />
                          </Button>
                        </div>
                      ))}
                    </div>

                    <div className="flex flex-wrap items-center gap-2 pt-2">
                      <Button
                        type="button"
                        variant="secondary"
                        size="sm"
                        onClick={() => {
                          const lastTime = slots.at(-1)?.startTime ?? "18:30";
                          field.handleChange([
                            ...slots,
                            { court: nextCourtName(slots), startTime: lastTime },
                          ]);
                          setSavedNotice(false);
                        }}
                      >
                        <PlusIcon className="h-4 w-4" aria-hidden="true" />
                        Add court slot
                      </Button>
                      <Button
                        type="button"
                        variant="ghost"
                        size="sm"
                        onClick={() => {
                          const lastTime = slots.at(-1)?.startTime ?? "18:30";
                          field.handleChange([
                            ...slots,
                            {
                              court: "Court 1",
                              startTime: addMinutesToTime(lastTime, 90),
                            },
                          ]);
                          setSavedNotice(false);
                        }}
                      >
                        <PlusIcon className="h-4 w-4" aria-hidden="true" />
                        Add staggered flight
                      </Button>
                    </div>

                    {serverError?.field === "defaultCourtSlots" ? (
                      <FieldError match>{serverError.message}</FieldError>
                    ) : null}
                  </Field>
                );
              }}
            </form.Field>
          </FieldGroup>
        </FieldSet>
      </Card>

      <Card>
        <FieldSet>
          <FieldLegend>Availability Cadence Defaults</FieldLegend>
          <FieldGroup>
            <div className="grid gap-4 sm:grid-cols-2">
              <form.Field name="defaultAskDaysBefore">
                {(field) => (
                  <Field
                    name={field.name}
                    invalid={serverError?.field === "defaultAskDaysBefore" ? true : undefined}
                  >
                    <FieldLabel>Ask days before League Day</FieldLabel>
                    <NumberInput
                      value={field.state.value}
                      min={0}
                      max={30}
                      onValueChange={(next) => {
                        field.handleChange(next ?? 0);
                        setSavedNotice(false);
                        if (serverError) {
                          setServerError(null);
                        }
                      }}
                    >
                      <NumberInputGroup>
                        <NumberInputDecrement aria-label="Decrease ask days before" />
                        <NumberInputControl />
                        <NumberInputIncrement aria-label="Increase ask days before" />
                      </NumberInputGroup>
                    </NumberInput>
                    <FieldDescription>
                      Automatically send weekly Availability asks N days before play.
                    </FieldDescription>
                    {serverError?.field === "defaultAskDaysBefore" ? (
                      <FieldError match>{serverError.message}</FieldError>
                    ) : null}
                  </Field>
                )}
              </form.Field>

              <form.Field name="defaultReminderDaysBefore">
                {(field) => (
                  <Field
                    name={field.name}
                    invalid={serverError?.field === "defaultReminderDaysBefore" ? true : undefined}
                  >
                    <FieldLabel>Reminder days before League Day</FieldLabel>
                    <NumberInput
                      value={field.state.value}
                      min={0}
                      max={30}
                      onValueChange={(next) => {
                        field.handleChange(next ?? 0);
                        setSavedNotice(false);
                        if (serverError) {
                          setServerError(null);
                        }
                      }}
                    >
                      <NumberInputGroup>
                        <NumberInputDecrement aria-label="Decrease reminder days before" />
                        <NumberInputControl />
                        <NumberInputIncrement aria-label="Increase reminder days before" />
                      </NumberInputGroup>
                    </NumberInput>
                    <FieldDescription>
                      Nudge non-responders and Maybe Players M days before play.
                    </FieldDescription>
                    {serverError?.field === "defaultReminderDaysBefore" ? (
                      <FieldError match>{serverError.message}</FieldError>
                    ) : null}
                  </Field>
                )}
              </form.Field>
            </div>
          </FieldGroup>
        </FieldSet>
      </Card>

      <div className="flex flex-wrap items-center justify-end gap-3">
        {onCancel ? (
          <Button type="button" variant="secondary" onClick={onCancel}>
            Cancel
          </Button>
        ) : null}
        <form.Subscribe selector={(state) => state.isSubmitting}>
          {(isSubmitting) => (
            <Button type="submit" disabled={isSubmitting}>
              {isSubmitting ? pendingLabel : submitLabel}
            </Button>
          )}
        </form.Subscribe>
      </div>
    </form>
  );
}
