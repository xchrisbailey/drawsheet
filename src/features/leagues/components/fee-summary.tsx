import type { Fee } from "#/features/leagues/fees.ts";
import { formatFee, formatSubPerPlayFee } from "#/features/leagues/fees.ts";

/**
 * The one place a Fee is displayed: the formatted amount, the optional Sub
 * Per-Play line, and the payment note. The Fee preview, League overview and
 * Season header all render through it so the three parts can't drift.
 */
export function FeeSummary({
  fee,
  emptyAmountText = "No Fee",
  layout = "stacked",
}: {
  fee: Fee;
  /** Shown when the Fee has no amount yet; the preview asks for one instead. */
  emptyAmountText?: string;
  layout?: "stacked" | "inline";
}) {
  const formatted = formatFee(fee);
  const subFormatted = formatSubPerPlayFee(fee);
  const paymentNote = fee.paymentNote;

  if (layout === "inline") {
    return (
      <div className="flex flex-wrap items-center gap-2">
        <span className="font-mono tabular-nums text-callout font-medium text-text">
          {formatted ?? emptyAmountText}
        </span>
        {subFormatted ? (
          <span className="font-mono tabular-nums text-caption text-text-muted">
            {subFormatted}
          </span>
        ) : null}
        {paymentNote ? (
          <span className="wrap-anywhere text-caption text-text-muted">{paymentNote}</span>
        ) : null}
      </div>
    );
  }

  return (
    <div className="flex flex-col gap-1">
      <p
        className={
          formatted
            ? "font-mono tabular-nums text-callout font-medium text-text"
            : "text-callout text-text-muted"
        }
      >
        {formatted ?? emptyAmountText}
      </p>
      {subFormatted ? (
        <p className="font-mono tabular-nums text-caption text-text-muted">{subFormatted}</p>
      ) : null}
      {paymentNote ? (
        <p className="wrap-anywhere text-caption text-text-muted">{paymentNote}</p>
      ) : null}
    </div>
  );
}
