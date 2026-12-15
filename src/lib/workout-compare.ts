// "How did this go compared with last time" for one exercise on the workout
// summary. Pure, so it can be tested without the logging screen.
//
// Compared by total volume (weight x reps, summed over the sets). Anything
// without weights (bodyweight, holds) is compared by total reps instead, and
// when neither side has a usable number there is simply no comparison.

export interface CompareSet {
  weight: number | null;
  reps: number | null;
}

export interface LastTimeComparison {
  direction: "up" | "down" | "same" | "first";
  /** Short text for the summary row, e.g. "+8% vs last time". */
  label: string;
}

function totals(sets: CompareSet[]): { volume: number; reps: number } {
  let volume = 0;
  let reps = 0;
  for (const s of sets) {
    if (s.reps === null || !Number.isFinite(s.reps)) continue;
    reps += s.reps;
    if (s.weight !== null && Number.isFinite(s.weight)) volume += s.weight * s.reps;
  }
  return { volume, reps };
}

export function compareToLastTime(current: CompareSet[], last: CompareSet[] | null): LastTimeComparison | null {
  if (last === null) return { direction: "first", label: "First time logged" };
  const now = totals(current);
  const before = totals(last);

  const useVolume = now.volume > 0 && before.volume > 0;
  const a = useVolume ? now.volume : now.reps;
  const b = useVolume ? before.volume : before.reps;
  if (!(a > 0) || !(b > 0)) return null;

  const pct = Math.round(((a - b) / b) * 100);
  if (pct === 0) return { direction: "same", label: "Same as last time" };
  const unit = useVolume ? "" : " reps";
  if (pct > 0) return { direction: "up", label: `+${pct}%${unit} vs last time` };
  return { direction: "down", label: `${pct}%${unit} vs last time`.replace("-", "−") };
}

interface EntryLike {
  weight: string | null;
  reps: number | null;
  sets: number | null;
  setDetails?: { weight: string | null; reps: number | null; repsRight?: number | null; repsLeft?: number | null }[] | null;
}

function num(v: string | null): number | null {
  if (v === null || v.trim() === "") return null;
  const n = parseFloat(v);
  return Number.isFinite(n) ? n : null;
}

/** Turns a saved exercise entry into plain sets, the same way the history screens read them. */
export function entryToCompareSets(ex: EntryLike): CompareSet[] {
  if (ex.setDetails && ex.setDetails.length > 0) {
    return ex.setDetails.map((s) => ({
      weight: num(s.weight),
      reps: s.reps ?? (s.repsRight != null && s.repsLeft != null ? s.repsRight + s.repsLeft : null),
    }));
  }
  return Array.from({ length: ex.sets ?? 1 }, () => ({ weight: num(ex.weight), reps: ex.reps }));
}
