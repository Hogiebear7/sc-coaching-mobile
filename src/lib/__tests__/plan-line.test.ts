import { describe, expect, it } from "vitest";

import { planLine } from "../plan-line";

describe("planLine", () => {
  it("says a gym member's app features come with the Membership", () => {
    expect(planLine(null, "complimentary", true)).toBe("Included with their gym Membership");
    expect(planLine(null, "complimentary", undefined)).toBe("Included with their gym Membership");
  });

  it("says Free when nothing covers them", () => {
    expect(planLine(null, "free", false)).toBe("Free (no App Subscription)");
    expect(planLine(null, "complimentary", false)).toBe("Free (no App Subscription)");
  });

  it("keeps a member's own plan ahead of the Membership", () => {
    expect(planLine({ source: "staff_grant", currentPeriodEnd: null, trial: false }, "complimentary", true)).toBe("Complimentary, no end date");
    expect(planLine({ source: "google_play", currentPeriodEnd: null, trial: false }, "paid", true)).toBe("Paid through Google Play");
  });
});
