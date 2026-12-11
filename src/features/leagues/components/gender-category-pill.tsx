import { formatGenderCategory } from "#/features/leagues/gender-category.ts";
import type { GenderCategory } from "#/features/leagues/gender-category.ts";

const SIZE_CLASSES = {
  sm: "px-2 py-1",
  md: "px-3 py-1",
} as const;

/**
 * The League's Gender Category as a pill. Open has no label, so this renders
 * nothing rather than an empty pill.
 */
export function GenderCategoryPill({
  category,
  size = "sm",
}: {
  category: GenderCategory;
  size?: keyof typeof SIZE_CLASSES;
}) {
  const label = formatGenderCategory(category);
  if (!label) {
    return null;
  }

  return (
    <span
      className={`inline-flex items-center rounded-full border border-border-strong bg-bg text-caption font-medium text-text ${SIZE_CLASSES[size]}`}
    >
      {label}
    </span>
  );
}
