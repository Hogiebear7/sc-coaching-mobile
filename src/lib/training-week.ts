// Sums for the weekly training screen, kept apart from it so they can be tested.

// Extra energy above resting, per kg per hour: the same figures the website uses to set calorie targets (TRAINING_NET_MET).
const NET_MET = { light: 2.5, moderate: 4, heavy: 5.5 } as const;

interface Planned {
  activityType: string;
  intensity: "light" | "moderate" | "heavy" | null;
  estimatedDurationMins?: number | null;
}

/** About how many calories a planned session burns, to the nearest 10; 0 for rest or when weight isn't known. */
export function sessionKcal(session: Planned, weightKg: number | null | undefined): number {
  if (!weightKg || session.activityType === "rest") return 0;
  const kcal = NET_MET[session.intensity ?? "moderate"] * weightKg * ((session.estimatedDurationMins ?? 60) / 60);
  return Math.round(kcal / 10) * 10;
}

/** The date of this week's Monday-to-Sunday occurrence of a day (0 = Sunday, as stored). */
export function dateThisWeek(dayOfWeek: number, today: Date): string {
  const d = new Date(today.getFullYear(), today.getMonth(), today.getDate());
  d.setDate(d.getDate() - ((d.getDay() + 6) % 7) + ((dayOfWeek + 6) % 7));
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
}

/** One hour before "HH:MM" on a day, rolling back to the day before when the session starts just after midnight. */
export function reminderTime(dayOfWeek: number, startTime: string): { day: number; hour: number; minute: number } {
  const [h, m] = startTime.split(":").map(Number);
  return h >= 1 ? { day: dayOfWeek, hour: h - 1, minute: m } : { day: (dayOfWeek + 6) % 7, hour: 23, minute: m };
}
