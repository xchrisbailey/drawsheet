import { describe, expect, it } from "vite-plus/test";
import type { MixedDraftMatch, MixedDraftSlot } from "./mixed-warnings.ts";
import { computeMixedWarnings, neededGenderForSlot } from "./mixed-warnings.ts";

function slot(playerId: string | null, name: string | null, gender: MixedDraftSlot["gender"]) {
  return { playerId, playerName: name, gender };
}

function teamLine(
  key: string,
  sideAPlayers: Array<MixedDraftSlot>,
  sideBPlayers: Array<MixedDraftSlot>,
): MixedDraftMatch {
  return {
    key,
    label: `Doubles 1 (${key})`,
    sides: [
      { side: "a", label: "Alpha", slots: sideAPlayers },
      { side: "b", label: "Beta", slots: sideBPlayers },
    ],
  };
}

const man = (id: string) => slot(id, `Man ${id}`, "man");
const woman = (id: string) => slot(id, `Woman ${id}`, "woman");
const notSet = (id: string) => slot(id, `Unset ${id}`, "not_set");
const open = () => slot(null, null, null);

function warningsFor(
  match: MixedDraftMatch,
  yesPlayers: Parameters<typeof computeMixedWarnings>[0]["yesPlayers"] = [],
) {
  return computeMixedWarnings({
    genderCategory: "mixed",
    discipline: "doubles",
    matches: [match],
    yesPlayers,
  });
}

describe("computeMixedWarnings", () => {
  it("returns nothing for any League that isn't Mixed doubles", () => {
    const match = teamLine("line-1", [man("m1"), man("m2")], [woman("w1"), woman("w2")]);

    for (const genderCategory of ["open", "mens", "womens"] as const) {
      expect(
        computeMixedWarnings({
          genderCategory,
          discipline: "doubles",
          matches: [match],
          yesPlayers: [],
        }),
      ).toBeNull();
    }
    expect(
      computeMixedWarnings({
        genderCategory: "mixed",
        discipline: "singles",
        matches: [match],
        yesPlayers: [],
      }),
    ).toBeNull();
  });

  it("warns on each side that isn't one Man and one Woman", () => {
    const warnings = warningsFor(
      teamLine("line-1", [man("m1"), man("m2")], [woman("w1"), woman("w2")]),
    );

    const sideWarnings = warnings?.byMatch.get("line-1") ?? [];
    expect(sideWarnings.map((w) => [w.kind, w.side])).toEqual([
      ["not_mixed", "a"],
      ["not_mixed", "b"],
    ]);
    expect(sideWarnings[0].message).toContain("Alpha");
    expect(sideWarnings[0].message).toContain("Man m1");
    expect(sideWarnings[0].message).toContain("Man m2");
    expect(sideWarnings[1].message).toContain("Beta");
    expect(warnings?.total).toBe(2);
  });

  it("stays quiet about a side that pairs one Man and one Woman", () => {
    const warnings = warningsFor(
      teamLine("line-1", [man("m1"), woman("w1")], [woman("w2"), man("m2")]),
    );

    expect(warnings?.byMatch.size).toBe(0);
    expect(warnings?.total).toBe(0);
  });

  it("warns once per side holding a Player whose gender is Not set, and never guesses that side's pairing", () => {
    const warnings = warningsFor(
      teamLine("line-1", [man("m1"), notSet("x1")], [woman("w1"), notSet("x2")]),
    );

    const sideWarnings = warnings?.byMatch.get("line-1") ?? [];
    expect(sideWarnings.map((w) => [w.kind, w.side])).toEqual([
      ["player_not_set", "a"],
      ["player_not_set", "b"],
    ]);
    expect(sideWarnings[0].message).toContain("Unset x1");
    expect(sideWarnings[1].message).toContain("Unset x2");
  });

  it("says which gender an open spot needs, from the Player beside it", () => {
    const warnings = warningsFor(teamLine("line-1", [woman("w1"), open()], [man("m1"), open()]));

    const sideWarnings = warnings?.byMatch.get("line-1") ?? [];
    expect(sideWarnings.map((w) => [w.kind, w.side, w.neededGender])).toEqual([
      ["open_slot_needs_gender", "a", "man"],
      ["open_slot_needs_gender", "b", "woman"],
    ]);
    expect(sideWarnings[0].message).toContain("Man");
    expect(sideWarnings[1].message).toContain("Woman");
  });

  it("says nothing about a side that is entirely empty or whose only Player has no gender", () => {
    const warnings = warningsFor(teamLine("line-1", [open(), open()], [notSet("x1"), open()]));

    const sideWarnings = warnings?.byMatch.get("line-1") ?? [];
    expect(sideWarnings.map((w) => w.kind)).toEqual(["player_not_set"]);
  });

  it("warns about Yes Players whose gender is Not set and who aren't in a Lineup", () => {
    const warnings = warningsFor(
      teamLine("line-1", [man("m1"), woman("w1")], [man("m2"), notSet("x1")]),
      [
        { playerId: "x9", name: "Unset x9", gender: "not_set" },
        { playerId: "x1", name: "Unset x1", gender: "not_set" },
        { playerId: "w9", name: "Woman w9", gender: "woman" },
      ],
    );

    expect(warnings?.unplaced.map((w) => w.kind)).toEqual(["unplaced_not_set"]);
    expect(warnings?.unplaced[0].message).toContain("Unset x9");
    expect(warnings?.unplaced[0].message).not.toContain("Unset x1");
    expect(warnings?.total).toBe(2);
  });
});

describe("neededGenderForSlot", () => {
  it("returns the opposite gender of the Player already on the side", () => {
    expect(neededGenderForSlot([woman("w1"), open()], 2)).toBe("man");
    expect(neededGenderForSlot([man("m1"), open()], 2)).toBe("woman");
  });

  it("returns nothing for a filled slot, an empty side or a Not set partner", () => {
    expect(neededGenderForSlot([woman("w1"), man("m1")], 2)).toBeNull();
    expect(neededGenderForSlot([open(), open()], 1)).toBeNull();
    expect(neededGenderForSlot([notSet("x1"), open()], 2)).toBeNull();
  });
});
