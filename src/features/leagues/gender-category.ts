import { GENDER_CATEGORIES } from "#/server/schema.ts";
import type { GenderCategory, LeagueDiscipline } from "#/server/schema.ts";

export { GENDER_CATEGORIES, type GenderCategory };

const GENDER_CATEGORY_LABELS: Record<GenderCategory, string | null> = {
  open: null,
  mens: "Men's",
  womens: "Women's",
  mixed: "Mixed",
};

/**
 * How every surface phrases a League's Gender Category. Open has no label so it
 * stays invisible, which means callers must treat null as "render nothing".
 */
export function formatGenderCategory(category: GenderCategory): string | null {
  return GENDER_CATEGORY_LABELS[category];
}

/** Narrows untrusted UI values (SegmentedControl) to a Gender Category. */
export function isGenderCategory(value: string | null): value is GenderCategory {
  return GENDER_CATEGORIES.some((category) => category === value);
}

/** Whether the League pairs one Man with one Woman on each side. */
export function isMixedDoubles(input: {
  genderCategory: GenderCategory;
  discipline: LeagueDiscipline;
}): boolean {
  return input.genderCategory === "mixed" && input.discipline === "doubles";
}
