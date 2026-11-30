import { describe, expect, it } from "vitest";

import { exercisesWithMissingWeight, weightForNewSet } from "@/lib/set-weights";

const set = (weight: string, reps = "", extra: { repsRight?: string; repsLeft?: string } = {}) => ({ weight, reps, repsRight: extra.repsRight ?? "", repsLeft: extra.repsLeft ?? "" });
const row = (name: string, sets: ReturnType<typeof set>[], unitMode: "weight" | "time" | "band" = "weight") => ({ name, unitMode, setRows: sets as never });

describe("weightForNewSet", () => {
  it("starts a new set with the weight of the set above", () => {
    expect(weightForNewSet([{ weight: "60" }, { weight: "62.5" }])).toBe("62.5");
  });
  it("copies bodyweight too", () => expect(weightForNewSet([{ weight: "BW" }])).toBe("BW"));
  it("starts empty when the set above has no weight, or there is none", () => {
    expect(weightForNewSet([{ weight: "60" }, { weight: "  " }])).toBe("");
    expect(weightForNewSet([])).toBe("");
  });
});

describe("exercisesWithMissingWeight", () => {
  it("lists an exercise with reps but no weight on any set", () => {
    expect(exercisesWithMissingWeight([row("Squat", [set("", "12"), set("", "12")])])).toEqual(["Squat"]);
  });
  it("catches the case where only the last set has a weight", () => {
    expect(exercisesWithMissingWeight([row("Row", [set("", "12"), set("", "8"), set("35", "10")])])).toEqual(["Row"]);
  });
  it("is quiet when every set with reps has a weight, or is bodyweight", () => {
    expect(exercisesWithMissingWeight([row("Bench", [set("60", "8"), set("BW", "8")])])).toEqual([]);
  });
  it("ignores empty sets, and exercises measured in time or bands", () => {
    expect(exercisesWithMissingWeight([row("Bench", [set("60", "8"), set("", "")]), row("Plank", [set("", "1")], "time"), row("Pull", [set("", "5")], "band")])).toEqual([]);
  });
  it("counts reps entered per side", () => {
    expect(exercisesWithMissingWeight([row("Split squat", [set("", "", { repsRight: "8", repsLeft: "8" })])])).toEqual(["Split squat"]);
  });
  it("names an unnamed exercise", () => {
    expect(exercisesWithMissingWeight([row("  ", [set("", "5")])])).toEqual(["An exercise"]);
  });
});
