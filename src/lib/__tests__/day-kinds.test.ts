import { describe, expect, it } from "vitest";

import { classifySession, doneKindByDate, plannedKindForDate, symbolForDate } from "../day-kinds";

const ex = (weight: string | null, setWeights: (string | null)[] = []) => ({ weight, setDetails: setWeights.map((w) => ({ weight: w })) });

describe("classifySession", () => {
  it("is weights when any exercise has a load", () => {
    expect(classifySession({ exercises: [ex(null), ex("20")], runs: [] })).toBe("weights");
    expect(classifySession({ exercises: [ex(null, [null, "10"])], runs: [] })).toBe("weights");
  });
  it("is run for a run-only day", () => {
    expect(classifySession({ exercises: [], runs: [{}] })).toBe("run");
  });
  it("is bodyweight when nothing is loaded", () => {
    expect(classifySession({ exercises: [ex(null), ex("0")], runs: [] })).toBe("bodyweight");
  });
});

describe("doneKindByDate", () => {
  it("picks the strongest when a day has two sessions", () => {
    const m = doneKindByDate([
      { date: "2026-12-14", exercises: [], runs: [{}] },
      { date: "2026-12-14", exercises: [ex("50")], runs: [] },
    ]);
    expect(m.get("2026-12-14")).toBe("weights");
  });
});

describe("plannedKindForDate", () => {
  const plan = [
    { dayOfWeek: 1, activityType: "gym" as const, recurring: true, weekOf: null },
    { dayOfWeek: 3, activityType: "cardio" as const, recurring: false, weekOf: "2026-12-14" },
    { dayOfWeek: 0, activityType: "rest" as const, recurring: true, weekOf: null },
  ];
  it("uses recurring sessions every week", () => {
    expect(plannedKindForDate(plan, "2026-12-21")).toBe("weights"); // a Monday
  });
  it("uses a one-off only in its own week", () => {
    expect(plannedKindForDate(plan, "2026-12-16")).toBe("run"); // Wednesday of that week
    expect(plannedKindForDate(plan, "2026-12-23")).toBeNull();
  });
  it("maps rest", () => {
    expect(plannedKindForDate(plan, "2026-12-20")).toBe("rest"); // a Sunday
  });
});

describe("symbolForDate", () => {
  const plan = [{ dayOfWeek: 1, activityType: "gym" as const, recurring: true, weekOf: null }];
  it("shows done sessions, and plans only from today", () => {
    const done = new Map([["2026-12-07", "run" as const]]);
    expect(symbolForDate("2026-12-07", "2026-12-15", done, plan)).toEqual({ kind: "run", done: true });
    expect(symbolForDate("2026-12-14", "2026-12-15", done, plan)).toBeNull(); // past Monday, not done
    expect(symbolForDate("2026-12-21", "2026-12-15", done, plan)).toEqual({ kind: "weights", done: false });
  });
});
