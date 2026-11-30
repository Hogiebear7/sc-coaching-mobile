// Small rules about the weight on each set, kept free of React so they can be tested.
//
// A member who logs "4 x 12" on a squat but never types a weight ends up with a history line that says "4x12" and nothing else; the grey number in an
// empty weight box is only a suggestion from last time, not something that gets saved. Two helpers deal with it: a new set starts with the weight of the
// set above it, and the log screen can warn before saving sets that have reps but no weight.
import type { ExerciseRow, SetRow } from "@/lib/workout-draft";

/** The weight a newly added set should start with: the set above it, when that one has a weight (a time or "BW" counts too). Otherwise empty. */
export function weightForNewSet(setRows: Pick<SetRow, "weight">[]): string {
  const last = setRows[setRows.length - 1];
  return last?.weight.trim() ? last.weight : "";
}

/**
 * The exercises that have a set with reps but no weight, in the order they appear, for the "some sets have no weight" warning. Only exercises measured in kg
 * are checked (a time or a band is a different kind of entry), and "BW" (bodyweight) counts as a weight.
 */
export function exercisesWithMissingWeight(rows: Pick<ExerciseRow, "name" | "unitMode" | "setRows">[]): string[] {
  const names: string[] = [];
  for (const row of rows) {
    if (row.unitMode !== "weight") continue;
    const missing = row.setRows.some((s) => !s.weight.trim() && (s.reps.trim() !== "" || s.repsRight.trim() !== "" || s.repsLeft.trim() !== ""));
    if (missing) names.push(row.name.trim() || "An exercise");
  }
  return names;
}
