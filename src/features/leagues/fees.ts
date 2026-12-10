import { z } from "zod";
import { FEE_KINDS } from "#/server/schema.ts";
import type { FeeKind } from "#/server/schema.ts";

export { FEE_KINDS, type FeeKind };

/** A typo guard: four figures is a plausible Fee, five is almost always a stray zero. */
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

/** Narrows untrusted UI values (SegmentedControl, selects) to a Fee kind. */
export function isFeeKind(value: string | null): value is FeeKind {
  return value !== null && (FEE_KINDS as ReadonlyArray<string>).includes(value);
}

const feeAmountSchema = z
  .number("Enter an amount in dollars.")
  .int("Enter an amount in whole cents.")
  .positive("Amount must be greater than $0.")
  .max(FEE_MAX_CENTS, `Amount cannot exceed ${formatCents(FEE_MAX_CENTS)}.`);

/**
 * Fee input for both the League default and a Season override. The transform
 * normalises stale fields (a No Fee league never carries an amount, and only a
 * Season Fee can carry a Sub Per-Play Fee) so callers always get a clean `Fee`.
 */
export const feeInputSchema = z
  .object({
    kind: z.enum(FEE_KINDS).default("none"),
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

/**
 * Every way the UI phrases a Fee. Amount and wording are joined in one place so
 * the formatted strings and the structured `ApplicableFee` can't drift apart.
 */
const FEE_COPY = {
  perSeason: "per Season",
  perLeagueDayPlayed: "per League Day played",
  perLeagueDayForSubs: "per League Day for Subs",
} as const;

function formatFeeAmount(amountCents: number, copy: string): string {
  return `${formatCents(amountCents)} ${copy}`;
}

export function formatFee(fee: Fee): string | null {
  if (fee.kind === "none" || fee.amountCents === null) {
    return null;
  }

  return formatFeeAmount(
    fee.amountCents,
    fee.kind === "season" ? FEE_COPY.perSeason : FEE_COPY.perLeagueDayPlayed,
  );
}

export function formatSubPerPlayFee(fee: Fee): string | null {
  if (fee.kind !== "season" || fee.subPerPlayCents === null) {
    return null;
  }

  return formatFeeAmount(fee.subPerPlayCents, FEE_COPY.perLeagueDayForSubs);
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

export function effectiveFeeFor(
  leagueRow: FeeColumns & { feeKind: FeeKind },
  seasonRow: FeeColumns,
): Fee {
  return resolveEffectiveFee(leagueFeeFromRow(leagueRow), seasonFeeOverrideFromRow(seasonRow));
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
  copy: string,
  paymentNote: string | null,
): ApplicableFee {
  return { amountCents, amount: formatCents(amountCents), label: copy, paymentNote };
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
            FEE_COPY.perLeagueDayPlayed,
            effectiveFee.paymentNote,
          );
    case "season":
      if (role === "rostered") {
        return effectiveFee.amountCents === null
          ? null
          : applicableFee(effectiveFee.amountCents, FEE_COPY.perSeason, effectiveFee.paymentNote);
      }
      return effectiveFee.subPerPlayCents === null
        ? null
        : applicableFee(
            effectiveFee.subPerPlayCents,
            FEE_COPY.perLeagueDayPlayed,
            effectiveFee.paymentNote,
          );
  }
}

/** The Fee a Player owes in the Season, read straight off the League and Season rows. */
export function applicableFeeFor(
  leagueRow: FeeColumns & { feeKind: FeeKind },
  seasonRow: FeeColumns,
  role: SeasonFeeRole,
): ApplicableFee | null {
  return feeForRole(effectiveFeeFor(leagueRow, seasonRow), role);
}

/**
 * The Fee a Sub invite shows. A Player already rostered in the Season owes the
 * Season Fee, so filling an open spot adds nothing to pay; a Per-Play Fee still
 * applies to everyone who plays.
 */
export function feeForSubInvite(effectiveFee: Fee, role: SeasonFeeRole): ApplicableFee | null {
  if (role === "rostered" && effectiveFee.kind === "season") {
    return null;
  }
  return feeForRole(effectiveFee, role);
}

/** Fee form errors carry a `fee.` field path; anything else belongs to the page. */
export function isFeeField(field: string | undefined): boolean {
  return field?.startsWith("fee.") ?? false;
}
