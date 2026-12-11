// The "App Subscription" line staff see for one member (components/staff/StaffAccessCard.tsx).

const shortDate = (iso: string) => new Date(iso).toLocaleDateString(undefined, { day: "numeric", month: "short", year: "numeric" });

/**
 * A member with no plan of their own may still have the app features through their gym Membership: the server then puts their AI in the
 * "complimentary" group. gymActive is undefined when the server does not say (staff who cannot manage access), and false rules it out.
 */
export function planLine(
  plan: { source: string; currentPeriodEnd: string | null; trial: boolean } | null,
  kind: "free" | "trial" | "paid" | "complimentary",
  gymActive: boolean | undefined
): string {
  if (!plan) return kind === "complimentary" && gymActive !== false ? "Included with their gym Membership" : "Free (no App Subscription)";
  const until = plan.currentPeriodEnd ? ` until ${shortDate(plan.currentPeriodEnd)}` : "";
  if (plan.source === "staff_grant") return `Complimentary${until || ", no end date"}`;
  const store = plan.source === "google_play" ? "Google Play" : plan.source === "app_store" ? "App Store" : "store";
  return `${plan.trial ? "Free trial" : "Paid"} through ${store}${until}`;
}
