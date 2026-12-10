import { useState } from "react";
import { Field, FieldDescription, FieldError, FieldLabel } from "#/components/ui/field.tsx";
import { Input } from "#/components/ui/input.tsx";
import type { InputProps } from "#/components/ui/input.tsx";
import {
  SegmentedControl,
  SegmentedControlIndicator,
  SegmentedControlItem,
} from "#/components/ui/segmented-control.tsx";
import { Textarea } from "#/components/ui/textarea.tsx";
import type { Fee, FeeKind } from "#/features/leagues/fees.ts";
import {
  FEE_PAYMENT_NOTE_MAX,
  formatFee,
  formatSubPerPlayFee,
  normalizeFee,
} from "#/features/leagues/fees.ts";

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
  const [lastValue, setLastValue] = useState(value);

  // The Fee can be reset from outside (dialog reopen, switching Fee kind), so re-sync.
  if (value !== lastValue) {
    setLastValue(value);
    if (dollarTextToCents(text) !== value) {
      setText(centsToDollarText(value));
    }
  }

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

export type FeeFieldsProps = {
  value: Fee;
  onChange: (fee: Fee) => void;
  /** The League default and a Season override use the same fields, with different copy. */
  context: "league" | "season";
  error?: { field?: string; message: string } | null;
};

/** Shared Fee editor for the League default and a Season's override. */
export function FeeFields({ value, onChange, context, error }: FeeFieldsProps) {
  const fieldError = (field: string) => (error?.field === field ? error.message : null);

  return (
    <div className="flex flex-col gap-4">
      <Field name="fee.kind" invalid={error?.field === "fee.kind" ? true : undefined}>
        <FieldLabel>Fee kind</FieldLabel>
        <SegmentedControl
          value={value.kind}
          onValueChange={(next) => {
            if (next !== "none" && next !== "season" && next !== "per_play") {
              return;
            }
            onChange(normalizeFee({ ...value, kind: next satisfies FeeKind }));
          }}
        >
          <SegmentedControlIndicator />
          <SegmentedControlItem value="none">No Fee</SegmentedControlItem>
          <SegmentedControlItem value="season">Season Fee</SegmentedControlItem>
          <SegmentedControlItem value="per_play">Per-Play Fee</SegmentedControlItem>
        </SegmentedControl>
        <FieldDescription>
          {context === "league"
            ? "The default Fee for every Season. Drawsheet only displays the Fee; it never collects money."
            : "Overrides the League default for this Season. Drawsheet only displays the Fee; it never collects money."}
        </FieldDescription>
        {fieldError("fee.kind") ? <FieldError match>{fieldError("fee.kind")}</FieldError> : null}
      </Field>

      {value.kind === "none" ? null : (
        <div className="flex flex-col gap-4">
          <div className="grid gap-4 sm:grid-cols-2">
            <Field
              name="fee.amountCents"
              invalid={error?.field === "fee.amountCents" ? true : undefined}
            >
              <FieldLabel>{value.kind === "season" ? "Season Fee" : "Per-Play Fee"}</FieldLabel>
              <DollarsInput
                placeholder="120.00"
                value={value.amountCents}
                onValueChange={(cents) => onChange({ ...value, amountCents: cents })}
              />
              <FieldDescription>Amount in US dollars, for example 120.00.</FieldDescription>
              {fieldError("fee.amountCents") ? (
                <FieldError match>{fieldError("fee.amountCents")}</FieldError>
              ) : null}
            </Field>

            {value.kind === "season" ? (
              <Field
                name="fee.subPerPlayCents"
                invalid={error?.field === "fee.subPerPlayCents" ? true : undefined}
              >
                <FieldLabel>Sub Per-Play Fee</FieldLabel>
                <DollarsInput
                  placeholder="15.00"
                  value={value.subPerPlayCents}
                  onValueChange={(cents) => onChange({ ...value, subPerPlayCents: cents })}
                />
                <FieldDescription>
                  Optional. Charged per League Day to Subs instead of the Season Fee.
                </FieldDescription>
                {fieldError("fee.subPerPlayCents") ? (
                  <FieldError match>{fieldError("fee.subPerPlayCents")}</FieldError>
                ) : null}
              </Field>
            ) : null}
          </div>

          <Field
            name="fee.paymentNote"
            invalid={error?.field === "fee.paymentNote" ? true : undefined}
          >
            <FieldLabel>Payment note</FieldLabel>
            <Textarea
              rows={3}
              maxLength={FEE_PAYMENT_NOTE_MAX}
              placeholder="Venmo @chris by week 2"
              value={value.paymentNote ?? ""}
              onValueChange={(next) =>
                onChange({ ...value, paymentNote: next === "" ? null : next })
              }
            />
            <FieldDescription>
              Optional. How and when Players should pay, up to 300 characters.
            </FieldDescription>
            {fieldError("fee.paymentNote") ? (
              <FieldError match>{fieldError("fee.paymentNote")}</FieldError>
            ) : null}
          </Field>
        </div>
      )}

      <FeePreview fee={value} />
    </div>
  );
}
