import { z } from "zod";
import type { FeeKind } from "#/server/schema.ts";

export type { FeeKind };

/** Upper bound for a Fee amount in cents ($10,000). */
export const FEE_MAX_CENTS = 1_000_000;
export const FEE_PAYMENT_NOTE_MAX = 300;

export type Fee = {
  kind: FeeKind;
  amountCents: number | null;
  subPerPlayCents: number | null;
  paymentNote: string | null;
};

export const NO_FEE: Fee = {
  kind: "none",
  amountCents: null,
  subPerPlayCents: null,
  paymentNote: null,
};

const feeAmountSchema = z
  .number("Enter an amount in dollars.")
  .int("Enter an amount in whole cents.")
  .positive("Amount must be greater than $0.")
  .max(FEE_MAX_CENTS, "Amount cannot exceed $10,000.");

/**
 * Fee input for both the League default and a Season override. The transform
 * normalises stale fields (a No Fee league never carries an amount, and only a
 * Season Fee can carry a Sub Per-Play Fee) so callers always get a clean `Fee`.
 */
export const feeInputSchema = z
  .object({
    kind: z.enum(["none", "season", "per_play"]).default("none"),
    amountCents: feeAmountSchema.nullable().optional(),
    subPerPlayCents: feeAmountSchema.nullable().optional(),
    paymentNote: z
      .string()
      .trim()
      .max(FEE_PAYMENT_NOTE_MAX, `Payment note cannot exceed ${FEE_PAYMENT_NOTE_MAX} characters.`)
      .nullable()
      .optional(),
  })
  .superRefine((input, ctx) => {
    const subPerPlayCents = input.subPerPlayCents ?? null;
    if (input.kind !== "season" && subPerPlayCents !== null) {
      ctx.addIssue({
        code: "custom",
        path: ["subPerPlayCents"],
        message: "A Sub Per-Play Fee is only available with a Season Fee.",
      });
    }

    if (input.kind === "none") {
      if (input.paymentNote) {
        ctx.addIssue({
          code: "custom",
          path: ["paymentNote"],
          message: "Remove the payment note or choose a Fee.",
        });
      }
      return;
    }

    if (input.amountCents === null || input.amountCents === undefined) {
      ctx.addIssue({
        code: "custom",
        path: ["amountCents"],
        message: "Enter the Fee amount.",
      });
    }
  })
  .transform((input): Fee =>
    normalizeFee({
      kind: input.kind,
      amountCents: input.amountCents ?? null,
      subPerPlayCents: input.subPerPlayCents ?? null,
      paymentNote: input.paymentNote ?? null,
    }),
  );

export function normalizeFee(fee: Fee): Fee {
  if (fee.kind === "none") {
    return NO_FEE;
  }

  const paymentNote = fee.paymentNote?.trim();

  return {
    kind: fee.kind,
    amountCents: fee.amountCents ?? null,
    subPerPlayCents: fee.kind === "season" ? (fee.subPerPlayCents ?? null) : null,
    paymentNote: paymentNote ? paymentNote : null,
  };
}

export function formatCents(amountCents: number): string {
  const dollars = amountCents / 100;
  const fractionDigits = Number.isInteger(dollars) ? 0 : 2;
  return new Intl.NumberFormat("en-US", {
    style: "currency",
    currency: "USD",
    minimumFractionDigits: fractionDigits,
    maximumFractionDigits: fractionDigits,
  }).format(dollars);
}

export function formatFee(fee: Fee): string | null {
  if (fee.kind === "none" || fee.amountCents === null) {
    return null;
  }

  const per = fee.kind === "season" ? "Season" : "League Day played";
  return `${formatCents(fee.amountCents)} per ${per}`;
}

export function formatSubPerPlayFee(fee: Fee): string | null {
  if (fee.kind !== "season" || fee.subPerPlayCents === null) {
    return null;
  }

  return `${formatCents(fee.subPerPlayCents)} per League Day for Subs`;
}

type FeeColumns = {
  feeKind: FeeKind | null;
  feeAmountCents: number | null;
  feeSubPerPlayCents: number | null;
  feePaymentNote: string | null;
};

function feeFromColumns(columns: FeeColumns, kind: FeeKind): Fee {
  return {
    kind,
    amountCents: columns.feeAmountCents,
    subPerPlayCents: columns.feeSubPerPlayCents,
    paymentNote: columns.feePaymentNote,
  };
}

/** Reads a League's default Fee; a League always has a Fee kind. */
export function leagueFeeFromRow(row: FeeColumns & { feeKind: FeeKind }): Fee {
  return feeFromColumns(row, row.feeKind);
}

/** Reads a Season's override; a null kind means the Season follows the League default. */
export function seasonFeeOverrideFromRow(row: FeeColumns): Fee | null {
  if (row.feeKind === null) {
    return null;
  }
  return feeFromColumns(row, row.feeKind);
}

export function resolveEffectiveFee(leagueFee: Fee, seasonOverride: Fee | null): Fee {
  return seasonOverride ?? leagueFee;
}

/** How a Player is enrolled in a Season: on a Team or in the Pool, or filling in as a Sub. */
export type SeasonFeeRole = "rostered" | "sub";

/** The Fee a Player sees, already formatted for display. */
export type ApplicableFee = {
  amountCents: number;
  amount: string;
  label: string;
  paymentNote: string | null;
};

function applicableFee(
  amountCents: number,
  label: string,
  paymentNote: string | null,
): ApplicableFee {
  return { amountCents, amount: formatCents(amountCents), label, paymentNote };
}

/**
 * The Fee that applies to a Player, given the Season's effective Fee and the
 * Player's role in that Season. Season Fee Leagues charge rostered Players the
 * Season Fee and Subs the optional Sub Per-Play Fee; Per-Play Fee Leagues charge
 * everyone the same. Returns null when nothing applies.
 */
export function feeForRole(effectiveFee: Fee, role: SeasonFeeRole): ApplicableFee | null {
  switch (effectiveFee.kind) {
    case "none":
      return null;
    case "per_play":
      return effectiveFee.amountCents === null
        ? null
        : applicableFee(
            effectiveFee.amountCents,
            "per League Day played",
            effectiveFee.paymentNote,
          );
    case "season":
      if (role === "rostered") {
        return effectiveFee.amountCents === null
          ? null
          : applicableFee(effectiveFee.amountCents, "per Season", effectiveFee.paymentNote);
      }
      return effectiveFee.subPerPlayCents === null
        ? null
        : applicableFee(
            effectiveFee.subPerPlayCents,
            "per League Day played",
            effectiveFee.paymentNote,
          );
  }
}
