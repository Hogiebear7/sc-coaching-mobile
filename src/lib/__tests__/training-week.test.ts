import { describe, expect, it } from "vitest";

import { dateThisWeek, reminderTime, sessionKcal } from "@/lib/training-week";

describe("training week", () => {
  it("estimates a session's calories the way the website does", () => {
    expect(sessionKcal({ activityType: "gym", intensity: "heavy", estimatedDurationMins: 60 }, 80)).toBe(440);
    expect(sessionKcal({ activityType: "gym", intensity: null, estimatedDurationMins: null }, 80)).toBe(320);
    expect(sessionKcal({ activityType: "rest", intensity: null }, 80)).toBe(0);
    expect(sessionKcal({ activityType: "gym", intensity: "light" }, null)).toBe(0);
  });

  it("finds each day within the Monday-first week", () => {
    const wednesday = new Date(2026, 11, 16);
    expect(dateThisWeek(1, wednesday)).toBe("2026-12-14");
    expect(dateThisWeek(0, wednesday)).toBe("2026-12-20");
    expect(dateThisWeek(1, new Date(2026, 11, 20))).toBe("2026-12-14");
  });

  it("reminds an hour before, even across midnight", () => {
    expect(reminderTime(2, "18:30")).toEqual({ day: 2, hour: 17, minute: 30 });
    expect(reminderTime(0, "00:15")).toEqual({ day: 6, hour: 23, minute: 15 });
  });
});
