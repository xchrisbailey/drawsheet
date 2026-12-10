import { describe, expect, it } from "vite-plus/test";
import type {
  MixedDraftMatch,
  MixedDraftSlot,
  MixedWarningKind,
  MixedWarningsInput,
} from "./mixed-warnings.ts";
import { computeMixedWarnings, neededGenderForSlot } from "./mixed-warnings.ts";

function slot(playerId: string | null, name: string | null, gender: MixedDraftSlot["gender"]) {
  return { playerId, playerName: name, gender };
}

const man = (id: string) => slot(id, `Man ${id}`, "man");
const woman = (id: string) => slot(id, `Woman ${id}`, "woman");
const notSet = (id: string) => slot(id, `Unset ${id}`, "not_set");
const open = () => slot(null, null, null);

function teamLine(sideA: Array<MixedDraftSlot>, sideB: Array<MixedDraftSlot>): MixedDraftMatch {
  return {
    key: "line-1",
    label: "Doubles 1",
    sides: [
      { side: "a", label: "Alpha", slots: sideA },
      { side: "b", label: "Beta", slots: sideB },
    ],
  };
}

function warningsFor(
  sideA: Array<MixedDraftSlot>,
  sideB: Array<MixedDraftSlot>,
  yesPlayers: MixedWarningsInput["yesPlayers"] = [],
) {
  return computeMixedWarnings({
    genderCategory: "mixed",
    discipline: "doubles",
    matches: [teamLine(sideA, sideB)],
    yesPlayers,
  });
}

const warningCases: Array<{
  kind: MixedWarningKind;
  sideA: Array<MixedDraftSlot>;
  sideB: Array<MixedDraftSlot>;
  yesPlayers?: MixedWarningsInput["yesPlayers"];
  message: RegExp;
}> = [
  {
    kind: "not_mixed",
    sideA: [man("m1"), man("m2")],
    sideB: [woman("w1"), man("m3")],
    message: /Alpha isn't one Man and one Woman \(Man m1 & Man m2\)/,
  },
  {
    kind: "player_not_set",
    sideA: [man("m1"), notSet("x1")],
    sideB: [woman("w1"), man("m3")],
    message: /Alpha has no gender set for Unset x1/,
  },
  {
    kind: "open_slot_needs_gender",
    sideA: [woman("w1"), open()],
    sideB: [man("m1"), woman("w2")],
    message: /Alpha needs a Man to complete the mixed pair/,
  },
  {
    kind: "unplaced_not_set",
    sideA: [man("m1"), woman("w1")],
    sideB: [man("m2"), woman("w2")],
    yesPlayers: [{ playerId: "x9", name: "Unset x9", gender: "not_set" }],
    message: /Gender Not set, not in a Lineup: Unset x9/,
  },
];

describe("computeMixedWarnings", () => {
  it.each(warningCases)("warns $kind", ({ kind, sideA, sideB, yesPlayers, message }) => {
    const warnings = warningsFor(sideA, sideB, yesPlayers);
    const all = [
      ...Array.from(warnings?.byMatch.values() ?? []).flat(),
      ...(warnings?.unplaced ?? []),
    ];

    expect(all.map((w) => w.kind)).toEqual([kind]);
    expect(all[0].message).toMatch(message);
    expect(warnings?.total).toBe(1);
  });

  it("returns nothing for any League that isn't Mixed doubles", () => {
    const match = teamLine([man("m1"), woman("w1")], [man("m2"), woman("w2")]);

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
