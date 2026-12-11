import type { FieldErrorState } from "#/components/ui/field.tsx";
import { Field, FieldDescription, FieldLabel } from "#/components/ui/field.tsx";
import {
  SegmentedControl,
  SegmentedControlIndicator,
  SegmentedControlItem,
} from "#/components/ui/segmented-control.tsx";
import { FeeFields } from "#/features/leagues/components/fee-fields.tsx";
import type { Fee } from "#/features/leagues/fees.ts";
import { formatFee } from "#/features/leagues/fees.ts";

/** The Season Fee override editor shared by the Create and Edit Season dialogs. */
export function SeasonFeeOverrideFields({
  leagueFee,
  useCustomFee,
  fee,
  onUseCustomFeeChange,
  onFeeChange,
  error,
}: {
  leagueFee: Fee;
  useCustomFee: boolean;
  fee: Fee;
  onUseCustomFeeChange: (useCustomFee: boolean) => void;
  onFeeChange: (fee: Fee) => void;
  error: FieldErrorState;
}) {
  return (
    <div className="flex flex-col gap-3 rounded-md border border-border bg-bg p-3">
      <Field name="feeOverride">
        <FieldLabel>Fee for this Season</FieldLabel>
        <SegmentedControl
          value={useCustomFee ? "custom" : "default"}
          onValueChange={(next) => {
            if (next !== "custom" && next !== "default") {
              return;
            }
            onUseCustomFeeChange(next === "custom");
          }}
        >
          <SegmentedControlIndicator />
          <SegmentedControlItem value="default">Use League default</SegmentedControlItem>
          <SegmentedControlItem value="custom">Custom Fee</SegmentedControlItem>
        </SegmentedControl>
        <FieldDescription>
          {useCustomFee
            ? "Overrides the League default for this Season only."
            : `${formatFee(leagueFee) ?? "No Fee"}. Without a Custom Fee, this Season follows later changes to the League default.`}
        </FieldDescription>
      </Field>

      {useCustomFee ? (
        <FeeFields context="season" value={fee} onChange={onFeeChange} error={error} />
      ) : null}
    </div>
  );
}
