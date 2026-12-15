import { describe, expect, it } from "vitest";

import { compareToLastTime, entryToCompareSets } from "../workout-compare";

describe("compareToLastTime", () => {
  it("says first time when there is no earlier entry", () => {
    expect(compareToLastTime([{ weight: 50, reps: 5 }], null)).toEqual({ direction: "first", label: "First time logged" });
  });
  it("compares volume when both have weights", () => {
    const r = compareToLastTime([{ weight: 60, reps: 10 }], [{ weight: 50, reps: 10 }]);
    expect(r).toEqual({ direction: "up", label: "+20% vs last time" });
  });
  it("shows a drop with a proper minus", () => {
    const r = compareToLastTime([{ weight: 40, reps: 10 }], [{ weight: 50, reps: 10 }]);
    expect(r).toEqual({ direction: "down", label: "−20% vs last time" });
  });
  it("says same when equal", () => {
    expect(compareToLastTime([{ weight: 50, reps: 10 }], [{ weight: 50, reps: 10 }])?.direction).toBe("same");
  });
  it("falls back to reps for bodyweight", () => {
    const r = compareToLastTime([{ weight: null, reps: 12 }], [{ weight: null, reps: 10 }]);
    expect(r).toEqual({ direction: "up", label: "+20% reps vs last time" });
  });
  it("gives nothing when there is no usable number", () => {
    expect(compareToLastTime([{ weight: null, reps: null }], [{ weight: 50, reps: 10 }])).toBeNull();
  });
});

describe("entryToCompareSets", () => {
  it("uses set details, including per-side reps", () => {
    const sets = entryToCompareSets({
      weight: null, reps: null, sets: null,
      setDetails: [{ weight: "20", reps: null, repsRight: 8, repsLeft: 8 }, { weight: "20", reps: 10 }],
    });
    expect(sets).toEqual([{ weight: 20, reps: 16 }, { weight: 20, reps: 10 }]);
  });
  it("repeats the shared values when there is no breakdown", () => {
    expect(entryToCompareSets({ weight: "30", reps: 8, sets: 3 })).toHaveLength(3);
  });
});
