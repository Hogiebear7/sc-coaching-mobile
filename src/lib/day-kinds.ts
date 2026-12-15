// What kind of training a day holds, for the symbols on the Train calendar.
// Pure so it can be tested without the screens.
//
//   weights     a session with loaded exercises (dumbbell)
//   run         a run or other cardio (runner)
//   bodyweight  a session with no weights (body)
//   rest        a planned rest day (body)
//   sport       a planned sport or match
//   other       anything else planned

export type DayKind = "weights" | "run" | "bodyweight" | "rest" | "sport" | "other";

interface SessionLike {
  date: string;
  exercises: { weight: string | null; setDetails?: { weight: string | null }[] | null }[];
  runs: unknown[];
}

export interface PlanLike {
  dayOfWeek: number;
  activityType: "gym" | "sport" | "match" | "cardio" | "rest" | "other";
  recurring: boolean;
  weekOf: string | null;
}

function hasLoad(ex: SessionLike["exercises"][number]): boolean {
  const num = (w: string | null | undefined) => {
    if (w === null || w === undefined) return 0;
    const n = parseFloat(w);
    return Number.isFinite(n) ? n : 0;
  };
  if (num(ex.weight) > 0) return true;
  return (ex.setDetails ?? []).some((s) => num(s.weight) > 0);
}

/** One symbol for a logged session: weights win, then a run, otherwise bodyweight. */
export function classifySession(s: Pick<SessionLike, "exercises" | "runs">): DayKind {
  if (s.exercises.some(hasLoad)) return "weights";
  if (s.runs.length > 0 && s.exercises.length === 0) return "run";
  if (s.runs.length > 0) return "run";
  return "bodyweight";
}

const PRIORITY: DayKind[] = ["weights", "run", "bodyweight", "sport", "other", "rest"];

function strongest(kinds: DayKind[]): DayKind | null {
  for (const k of PRIORITY) if (kinds.includes(k)) return k;
  return null;
}

/** The symbol for each day that has a logged session. */
export function doneKindByDate(sessions: SessionLike[]): Map<string, DayKind> {
  const byDate = new Map<string, DayKind[]>();
  for (const s of sessions) {
    const list = byDate.get(s.date) ?? [];
    list.push(classifySession(s));
    byDate.set(s.date, list);
  }
  const out = new Map<string, DayKind>();
  for (const [date, kinds] of byDate) {
    const k = strongest(kinds);
    if (k) out.set(date, k);
  }
  return out;
}

function planKind(t: PlanLike["activityType"]): DayKind {
  switch (t) {
    case "gym":
      return "weights";
    case "cardio":
      return "run";
    case "rest":
      return "rest";
    case "sport":
    case "match":
      return "sport";
    default:
      return "other";
  }
}

function addDays(iso: string, n: number): string {
  const d = new Date(`${iso}T00:00:00Z`);
  d.setUTCDate(d.getUTCDate() + n);
  return d.toISOString().slice(0, 10);
}

/** The planned sessions that fall on a date (a one-off counts only in its own week). */
export function plannedSessionsForDate<T extends PlanLike>(plan: T[], date: string): T[] {
  const dow = new Date(`${date}T00:00:00Z`).getUTCDay();
  return plan.filter((p) => {
    if (p.dayOfWeek !== dow) return false;
    if (p.recurring) return true;
    return !!p.weekOf && date >= p.weekOf && date <= addDays(p.weekOf, 6);
  });
}

/** The symbol for a date from the member's weekly plan, or null if nothing is planned. */
export function plannedKindForDate(plan: PlanLike[], date: string): DayKind | null {
  return strongest(plannedSessionsForDate(plan, date).map((p) => planKind(p.activityType)));
}

/** The symbol type for one planned session. */
export function kindForPlanned(p: Pick<PlanLike, "activityType">): DayKind {
  return planKind(p.activityType);
}

export interface DaySymbol {
  kind: DayKind;
  done: boolean;
}

/** What to draw on a day: a logged session always shows; a plan shows only from today on. */
export function symbolForDate(date: string, today: string, done: Map<string, DayKind>, plan: PlanLike[]): DaySymbol | null {
  const d = done.get(date);
  if (d) return { kind: d, done: true };
  if (date < today) return null;
  const p = plannedKindForDate(plan, date);
  return p ? { kind: p, done: false } : null;
}
