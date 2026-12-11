import { PLAYER_GENDERS } from "#/server/schema.ts";
import type { PlayerGender } from "#/server/schema.ts";

export { PLAYER_GENDERS, type PlayerGender };

const PLAYER_GENDER_LABELS: Record<PlayerGender, string> = {
  man: "Man",
  woman: "Woman",
  not_set: "Not set",
};

/** How every surface phrases a Player's gender. */
export function formatPlayerGender(gender: PlayerGender): string {
  return PLAYER_GENDER_LABELS[gender];
}

/** Narrows untrusted UI values (SegmentedControl) to a Player gender. */
export function isPlayerGender(value: string | null): value is PlayerGender {
  return PLAYER_GENDERS.some((gender) => gender === value);
}

/**
 * Maps a bulk-import cell to a Player gender. Returns null for any value that
 * isn't blank or a recognised spelling, so the caller can reject the row
 * rather than silently guessing.
 */
export function parsePlayerGenderValue(value: string | null | undefined): PlayerGender | null {
  const normalized = value?.trim().toLowerCase() ?? "";
  if (normalized === "") {
    return "not_set";
  }
  if (normalized === "m" || normalized === "man" || normalized === "male") {
    return "man";
  }
  if (
    normalized === "w" ||
    normalized === "f" ||
    normalized === "woman" ||
    normalized === "female"
  ) {
    return "woman";
  }
  return null;
}
