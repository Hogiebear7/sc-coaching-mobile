import { describe, expect, it } from "vitest";

import { isoDate, monthRows, rowOf, weekMiddle } from "@/lib/calendar-grid";

const d = (s: string) => new Date(`${s}T00:00:00`);

describe("train calendar grid", () => {
  it("covers the whole month in Monday rows", () => {
    const rows = monthRows(d("2026-12-18"));
    expect(rows).toHaveLength(5);
    expect(isoDate(rows[0][0])).toBe("2026-11-30");
    expect(isoDate(rows[4][6])).toBe("2027-01-03");
    expect(monthRows(d("2026-08-01"))).toHaveLength(6);
    expect(monthRows(d("2027-02-10"))).toHaveLength(4);
  });
  it("finds the row of a day", () => {
    expect(rowOf(monthRows(d("2026-12-18")), d("2026-12-18"))).toBe(2);
  });
  it("a week spanning two months belongs to the month with most of it, and that month's grid holds it", () => {
    const mid = weekMiddle(d("2027-01-01"));
    expect(isoDate(mid)).toBe("2026-12-31");
    expect(rowOf(monthRows(mid), d("2027-01-01"))).toBe(4);
  });
});
