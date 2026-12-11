import type { ApplicableFee } from "#/features/leagues/fees.ts";

export function FeeLine({ fee, className = "" }: { fee: ApplicableFee; className?: string }) {
  return (
    <div className={`flex min-w-0 flex-col gap-0.5 ${className}`.trim()}>
      <p className="text-callout text-text">
        <span className="text-text-muted">Fee: </span>
        <span className="font-mono tabular-nums font-medium">{fee.amount}</span> {fee.label}
      </p>
      {fee.paymentNote ? (
        <p className="wrap-anywhere text-caption text-text-muted">{fee.paymentNote}</p>
      ) : null}
    </div>
  );
}
