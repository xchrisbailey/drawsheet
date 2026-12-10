import type { GenderCategory } from "#/features/leagues/gender-category.ts";
import { isMixedDoubles } from "#/features/leagues/gender-category.ts";
import { formatPlayerGender } from "#/features/players/player-gender.ts";
import type { LeagueDiscipline, MatchSide, PlayerGender } from "#/server/schema.ts";

export type GenderNeed = Exclude<PlayerGender, "not_set">;

/** A slot as the builder sees it, including unsaved draft changes. */
export type MixedDraftSlot = {
  playerId: string | null;
  playerName: string | null;
  gender: PlayerGender | null;
};

export type MixedDraftSide = {
  side: MatchSide;
  /** Team name, or "Side A"/"Side B" in a Pool Match. */
  label: string;
  slots: ReadonlyArray<MixedDraftSlot>;
};

/** One Match card (Pool) or Line card (Team). */
export type MixedDraftMatch = {
  key: string;
  label: string;
  sides: ReadonlyArray<MixedDraftSide>;
};

export type MixedWarningKind =
  | "not_mixed"
  | "player_not_set"
  | "open_slot_needs_gender"
  | "unplaced_not_set";

export type MixedWarning = {
  kind: MixedWarningKind;
  /** The card this warning belongs on, or null when no card holds the Player. */
  matchKey: string | null;
  matchLabel: string | null;
  side: MatchSide | null;
  neededGender: GenderNeed | null;
  message: string;
};

export type MixedLineupWarnings = {
  byMatch: Map<string, Array<MixedWarning>>;
  unplaced: Array<MixedWarning>;
  total: number;
};

export type MixedWarningsInput = {
  genderCategory: GenderCategory;
  discipline: LeagueDiscipline;
  matches: ReadonlyArray<MixedDraftMatch>;
  /** Yes Players for the League Day; only Yes Players can be warned about. */
  yesPlayers: ReadonlyArray<{ playerId: string; name: string; gender: PlayerGender }>;
};

/**
 * The gender this open slot must hold for its side to stay one Man and one
 * Woman. Nothing is needed when the slot is filled, the side is empty, or the
 * Player beside it has no gender set.
 */
export function neededGenderForSlot(
  slots: ReadonlyArray<MixedDraftSlot>,
  position: number,
): GenderNeed | null {
  const index = position - 1;
  if (!slots[index] || slots[index].playerId) {
    return null;
  }
  const partner = slots.find((s, i) => i !== index && s.playerId);
  if (partner?.gender === "man") {
    return "woman";
  }
  if (partner?.gender === "woman") {
    return "man";
  }
  return null;
}

type SavedSlotPlayer = { id: string; name: string; gender: PlayerGender };

/**
 * The gender an open spot needs, from a saved side of Lineup slots. Shared by the
 * Team Line and Pool Match Sub alerts on the server.
 */
export function neededGenderForSavedSide(
  slots: ReadonlyArray<{ player: SavedSlotPlayer | null }>,
  position: number,
): GenderNeed | null {
  return neededGenderForSlot(
    slots.map((s) => ({
      playerId: s.player?.id ?? null,
      playerName: s.player?.name ?? null,
      gender: s.player?.gender ?? null,
    })),
    position,
  );
}

function namesOf(slots: ReadonlyArray<MixedDraftSlot>): string {
  return slots.map((s) => s.playerName ?? "Player").join(" & ");
}

function sideWarnings(
  match: MixedDraftMatch,
  side: MixedDraftSide,
  slotCount: number,
): Array<MixedWarning> {
  const warnings: Array<MixedWarning> = [];
  const filled = side.slots.filter((s) => s.playerId);

  const notSetPlayers = filled.filter((s) => s.gender === "not_set");
  if (notSetPlayers.length > 0) {
    warnings.push({
      kind: "player_not_set",
      matchKey: match.key,
      matchLabel: match.label,
      side: side.side,
      neededGender: null,
      message: `${side.label} has no gender set for ${notSetPlayers
        .map((s) => s.playerName ?? "a Player")
        .join(" & ")}.`,
    });
  }

  const genders = filled.map((s) => s.gender);
  const complete = filled.length === slotCount && notSetPlayers.length === 0;
  if (complete && !(genders.length === 2 && genders.includes("man") && genders.includes("woman"))) {
    warnings.push({
      kind: "not_mixed",
      matchKey: match.key,
      matchLabel: match.label,
      side: side.side,
      neededGender: null,
      message: `${side.label} isn't one Man and one Woman (${namesOf(filled)}).`,
    });
  }

  for (let position = 1; position <= slotCount; position += 1) {
    const needed = neededGenderForSlot(side.slots, position);
    if (needed) {
      warnings.push({
        kind: "open_slot_needs_gender",
        matchKey: match.key,
        matchLabel: match.label,
        side: side.side,
        neededGender: needed,
        message: `${side.label} needs a ${formatPlayerGender(needed)} to complete the mixed pair.`,
      });
    }
  }

  return warnings;
}

/**
 * Every Mixed-pairing warning for the current draft, computed before saving.
 * Returns null outside a Mixed doubles League so callers render nothing.
 */
export function computeMixedWarnings(input: MixedWarningsInput): MixedLineupWarnings | null {
  if (!isMixedDoubles(input)) {
    return null;
  }

  const byMatch = new Map<string, Array<MixedWarning>>();
  const placedPlayerIds = new Set<string>();

  for (const match of input.matches) {
    const warnings: Array<MixedWarning> = [];
    for (const side of match.sides) {
      for (const s of side.slots) {
        if (s.playerId) {
          placedPlayerIds.add(s.playerId);
        }
      }
      warnings.push(...sideWarnings(match, side, side.slots.length));
    }
    if (warnings.length > 0) {
      byMatch.set(match.key, warnings);
    }
  }

  const unplaced: Array<MixedWarning> = [];
  const unplacedNotSet = input.yesPlayers.filter(
    (p) => p.gender === "not_set" && !placedPlayerIds.has(p.playerId),
  );
  if (unplacedNotSet.length > 0) {
    unplaced.push({
      kind: "unplaced_not_set",
      matchKey: null,
      matchLabel: null,
      side: null,
      neededGender: null,
      message: `Gender Not set, not in a Lineup: ${unplacedNotSet.map((p) => p.name).join(", ")}.`,
    });
  }

  const total = Array.from(byMatch.values()).reduce(
    (sum, list) => sum + list.length,
    unplaced.length,
  );

  return { byMatch, unplaced, total };
}
