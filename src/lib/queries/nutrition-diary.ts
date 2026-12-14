import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import type { ExtraTotals, NutrientExtras } from "@/lib/nutrient-extras";
import type { MicroReference, MicroTotalView } from "@/lib/micronutrients";

import { ApiError, apiFetch } from "@/lib/api-client";
import { useHasFeature } from "@/lib/queries/profile";

// Mirrors NutritionTargetRecord/FoodEntryRecord in the main repo's lib/db.ts.
export type MealType = "breakfast" | "lunch" | "dinner" | "snack";

export const MEAL_TYPE_OPTIONS: { value: MealType; label: string }[] = [
  { value: "breakfast", label: "Breakfast" },
  { value: "lunch", label: "Lunch" },
  { value: "dinner", label: "Dinner" },
  { value: "snack", label: "Snack" },
];

// Mode a coach has set for a member's target — "auto" (the default for
// everyone) computes fresh from weight/training data; "manual" is the
// coach's own numbers; "disabled" shows nothing. Mirrors
// NutritionTargetMode in the main repo's lib/db.ts.
export type NutritionTargetMode = "auto" | "manual" | "disabled";

// Nutrition targets v2 (gym-app docs/nutrition-targets-v2-plan-2026-10.md).
// How a weekly calorie budget is spread, and how active a member is outside
// training. Mirrors profile-schema.ts in the main repo.
export type CalorieDistribution = "even" | "training";
export type ActivityLevel = "sedentary" | "light" | "moderate" | "very";
export type DistributionSource = "coach-locked" | "member" | "coach" | "default";
export type DayLogStatus = "complete" | "incomplete";

export const DISTRIBUTION_OPTIONS: { value: CalorieDistribution; label: string; detail: string }[] = [
  { value: "even", label: "Same every day", detail: "One number, your weekly budget split evenly." },
  {
    value: "training",
    label: "Match my training",
    detail: "More on heavy and match days, less on rest days — never more than 20% either way.",
  },
];

export const ACTIVITY_OPTIONS: { value: ActivityLevel; label: string; detail: string }[] = [
  { value: "sedentary", label: "Mostly sitting", detail: "Desk job, little walking" },
  { value: "light", label: "Lightly active", detail: "On your feet some of the day" },
  { value: "moderate", label: "Moderately active", detail: "On your feet most of the day" },
  { value: "very", label: "Very active", detail: "Physical job or lots of walking" },
];

// Signed % of bodyweight per week. Mirrors PACE_OPTIONS in the main repo.
export const PACE_CHOICES: { value: number; label: string }[] = [
  { value: -0.25, label: "Gentle" },
  { value: -0.5, label: "Moderate" },
  { value: -0.75, label: "Faster" },
  { value: -1, label: "Maximum" },
  { value: 0, label: "Maintain" },
  { value: 0.25, label: "Lean gain" },
  { value: 0.5, label: "Faster gain" },
];

// The raw staff-set record — what the staff editor reads/writes.
export interface NutritionTarget {
  id: string;
  userId: string;
  mode: NutritionTargetMode;
  calories: number | null;
  proteinG: number | null;
  carbsG: number | null;
  fatG: number | null;
  setByStaffId: string;
  notes: string | null;
  /** v2: the coach's default spread and whether the member can change it.
      Absent from servers that predate v2. */
  distribution?: CalorieDistribution | null;
  distributionLocked?: boolean;
  createdAt: string;
  updatedAt: string;
}

// What the member (and the Day/Week screens) actually see — the resolved
// effective target for one date, mirrors ResolvedNutritionTarget in the
// main repo's lib/nutrition-target-data.ts. calories/macros are null only
// when mode is "disabled" or there's no weight on file yet to compute from.
export interface ResolvedNutritionTarget {
  date: string;
  mode: NutritionTargetMode;
  calories: number | null;
  proteinG: number | null;
  carbsG: number | null;
  fatG: number | null;
  fuelDay: string | null;
  fuelDayLabel: string | null;
  source: "adaptive" | "estimated" | "manual" | null;
  notes: string | null;
  bodyWeightKg: number | null;
  /** Member-facing "why this number" lines — see lib/nutrition-target.ts's
      buildTargetRationale in the main repo. Null when there's nothing to
      explain (disabled/no weight on file). */
  rationale: string[] | null;
  /** True when mode is "manual" and the member set it themselves (via the
      AI Nutrition Coach's "Apply this target"), not a coach. Always false
      for auto/disabled. Mirrors ResolvedNutritionTarget in the main repo's
      lib/nutrition-target-data.ts. */
  setByMember: boolean;
  // ── v2 weekly fields. Optional: a server that predates v2 omits them, and
  //    every screen hides the matching UI when they're missing. Null when
  //    the target isn't auto-computed (manual, disabled, no weight).
  weekStart?: string | null;
  weekBudgetKcal?: number | null;
  dailyAverageKcal?: number | null;
  expenditureKcal?: number | null;
  expenditureSource?: "formula" | "learned" | null;
  completeDaysLast14?: number | null;
  pacePctPerWeek?: number | null;
  paceLimited?: boolean;
  minimumApplied?: boolean;
  distribution?: CalorieDistribution | null;
  distributionSource?: DistributionSource | null;
  /** Pregnancy / first 12 weeks after the birth / breastfeeding, when it
      shaped this target. */
  nutritionStage?: "pregnant" | "postpartum" | "breastfeeding" | null;
  stageExtraKcal?: number;
  /** Extra kcal today for training logged beyond the plan. */
  workoutExtraKcal?: number;
}

export interface ResolvedNutritionWeek {
  weekStart: string;
  days: ResolvedNutritionTarget[];
}

export interface FoodEntry extends NutrientExtras {
  /** Vitamins, minerals and omega-3 the food listed (only the known ones). */
  micros?: Record<string, number>;
  id: string;
  userId: string;
  date: string;
  mealType: MealType;
  name: string;
  calories: number;
  proteinG: number;
  carbsG: number;
  fatG: number;
  /** How much was logged, when the food came with a serving. */
  servingLabel?: string | null;
  servingGrams?: number | null;
  quantity?: number | null;
  createdAt: string;
}

export interface DailyTotals {
  calories: number;
  proteinG: number;
  carbsG: number;
  fatG: number;
}

// ── Member-facing ────────────────────────────────────────────────────────

export function useMyNutritionTarget(date?: string) {
  const enabled = useHasFeature("calorieTargets");
  return useQuery({
    enabled,
    queryKey: ["my-nutrition-target", date ?? "today"],
    queryFn: () =>
      apiFetch<{ success: true; data: ResolvedNutritionTarget | null }>(
        `/api/mobile/nutrition/target${date ? `?date=${encodeURIComponent(date)}` : ""}`
      ).then((r) => r.data),
  });
}

// The Mon-Sun week containing `date` (defaults to the week containing today).
export function useWeeklyNutritionTargets(date?: string) {
  const enabled = useHasFeature("calorieTargets");
  return useQuery({
    enabled,
    queryKey: ["weekly-nutrition-targets", date ?? "this-week"],
    queryFn: () =>
      apiFetch<{ success: true; data: ResolvedNutritionWeek | null }>(
        `/api/mobile/nutrition/targets/week${date ? `?date=${encodeURIComponent(date)}` : ""}`
      ).then((r) => r.data),
  });
}

export function useNutritionDiary(date: string) {
  return useQuery({
    queryKey: ["nutrition-diary", date],
    queryFn: () =>
      apiFetch<{ success: true; data: { entries: FoodEntry[]; totals: DailyTotals; extras?: ExtraTotals; micros?: MicroTotalView[]; references?: MicroReference[]; referenceSource?: string; dayStatus?: DayLogStatus | null } }>(
        `/api/mobile/nutrition/diary?date=${encodeURIComponent(date)}`
      ).then((r) => r.data),
  });
}

export function useRecentFoods() {
  return useQuery({
    queryKey: ["nutrition-recent-foods"],
    queryFn: () => apiFetch<{ success: true; data: FoodEntry[] }>("/api/mobile/nutrition/diary/recent").then((r) => r.data),
  });
}

export interface FoodEntryInput extends NutrientExtras {
  date: string;
  mealType: MealType;
  name: string;
  calories: number;
  proteinG: number;
  carbsG: number;
  fatG: number;
  foodId?: string | null;
  foodDomain?: "custom" | "common" | "branded" | null;
  servingLabel?: string | null;
  servingGrams?: number | null;
  quantity?: number | null;
}

export function useCreateFoodEntry() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (input: FoodEntryInput) =>
      apiFetch<{ success: true; data: FoodEntry }>("/api/mobile/nutrition/diary/create", { method: "POST", body: input }),
    onSuccess: (_res, vars) => {
      qc.invalidateQueries({ queryKey: ["nutrition-diary", vars.date] });
      qc.invalidateQueries({ queryKey: ["nutrition-recent-foods"] });
      // A logged day's actual calories feed the next day's compliance
      // adjustment on the calorie/macro target (see resolveTargetForDate in
      // the main repo's lib/nutrition-target-data.ts) — without this,
      // logging food can leave tomorrow's target stale once it becomes
      // "today".
      qc.invalidateQueries({ queryKey: ["my-nutrition-target"] });
      qc.invalidateQueries({ queryKey: ["weekly-nutrition-targets"] });
    },
  });
}

export function useDeleteFoodEntry() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: ({ id }: { id: string; date: string }) =>
      apiFetch<{ success: true }>("/api/mobile/nutrition/diary/delete", { method: "POST", body: { id } }),
    onSuccess: (_res, vars) => {
      qc.invalidateQueries({ queryKey: ["nutrition-diary", vars.date] });
      qc.invalidateQueries({ queryKey: ["my-nutrition-target"] });
      qc.invalidateQueries({ queryKey: ["weekly-nutrition-targets"] });
    },
  });
}

export interface UpdateFoodEntryInput {
  id: string;
  date: string;
  mealType?: MealType;
  name?: string;
  /** How much of the logged amount it really was: 1.5 is half as much again. */
  scale?: number;
  calories?: number;
  proteinG?: number;
  carbsG?: number;
  fatG?: number;
}

export function useUpdateFoodEntry() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: ({ date: _date, ...body }: UpdateFoodEntryInput) =>
      apiFetch<{ success: true }>("/api/mobile/nutrition/diary/update", { method: "POST", body }),
    onSuccess: (_res, vars) => {
      qc.invalidateQueries({ queryKey: ["nutrition-diary", vars.date] });
      qc.invalidateQueries({ queryKey: ["nutrition-recent-foods"] });
      qc.invalidateQueries({ queryKey: ["my-nutrition-target"] });
      qc.invalidateQueries({ queryKey: ["weekly-nutrition-targets"] });
    },
  });
}

// Target is 1ml water per kcal in the member's daily calorie target — the
// same number shown at the top of this screen. null target means there
// isn't enough data yet (no weight on file, cold start, etc), or the
// coach has disabled daily targets.
export interface HydrationData {
  date: string;
  targetMl: number | null;
  loggedMl: number;
}

export function useHydration(date: string) {
  return useQuery({
    queryKey: ["hydration", date],
    queryFn: () => apiFetch<{ success: true; data: HydrationData }>(`/api/mobile/hydration?date=${encodeURIComponent(date)}`).then((r) => r.data),
  });
}

// Pass deltaMl to add (quick-add chips) or setMl to overwrite the day's
// total outright (the manual-entry fix for an accidental double-tap).
export function useLogWater() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (input: { date: string } & ({ deltaMl: number; setMl?: never } | { setMl: number; deltaMl?: never })) =>
      apiFetch<{ success: true; data: { date: string; loggedMl: number } }>("/api/mobile/hydration", {
        method: "POST",
        body: input,
      }),
    onSuccess: (_res, vars) => qc.invalidateQueries({ queryKey: ["hydration", vars.date] }),
  });
}

// ── Staff-facing ─────────────────────────────────────────────────────────

export function useStaffNutritionTarget(userId: string | undefined) {
  return useQuery({
    queryKey: ["staff-nutrition-target", userId],
    queryFn: () =>
      apiFetch<{ success: true; data: NutritionTarget | null }>(
        `/api/mobile/staff/nutrition-target?userId=${encodeURIComponent(userId ?? "")}`
      ).then((r) => r.data),
    enabled: !!userId,
  });
}

export interface NutritionTargetInput {
  userId: string;
  /** Omit (with no numbers) to change only the distribution fields — the
      server then keeps the member's mode and numbers as they are. */
  mode?: NutritionTargetMode;
  // Required when mode is "manual"; ignored (sent or not) otherwise.
  calories?: number;
  proteinG?: number;
  carbsG?: number;
  fatG?: number;
  notes?: string;
  distribution?: CalorieDistribution | null;
  distributionLocked?: boolean;
}

export function useUpdateStaffNutritionTarget() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (input: NutritionTargetInput) =>
      apiFetch<{ success: true; data: NutritionTarget }>("/api/mobile/staff/nutrition-target/update", {
        method: "POST",
        body: input,
      }),
    onSuccess: (_res, vars) => qc.invalidateQueries({ queryKey: ["staff-nutrition-target", vars.userId] }),
  });
}

// ── v2 member preferences + day marks ────────────────────────────────────

export interface NutritionPreferences {
  calorieDistribution: CalorieDistribution | null;
  goalPacePctPerWeek: number | null;
  activityLevel: ActivityLevel | null;
  coachDistribution: CalorieDistribution | null;
  distributionLocked: boolean;
}

// null means the server doesn't have v2 yet (the route 404s) — callers hide
// the v2 controls rather than show an error.
export function useNutritionPreferences() {
  return useQuery({
    queryKey: ["nutrition-preferences"],
    queryFn: async () => {
      try {
        const r = await apiFetch<{ success: true; data: NutritionPreferences }>("/api/mobile/nutrition/preferences");
        return r.data;
      } catch (e) {
        if (e instanceof ApiError && e.status === 404) return null;
        throw e;
      }
    },
    retry: false,
  });
}

export interface NutritionPreferencesInput {
  calorieDistribution?: CalorieDistribution | null;
  goalPacePctPerWeek?: number | null;
  activityLevel?: ActivityLevel | null;
}

export function useSaveNutritionPreferences() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (input: NutritionPreferencesInput) =>
      apiFetch<{ success: true; data: NutritionPreferences }>("/api/mobile/nutrition/preferences", {
        method: "POST",
        body: input,
      }).then((r) => r.data),
    onSuccess: (data) => {
      qc.setQueryData(["nutrition-preferences"], data);
      qc.invalidateQueries({ queryKey: ["my-nutrition-target"] });
      qc.invalidateQueries({ queryKey: ["weekly-nutrition-targets"] });
    },
  });
}

export function useSetDayStatus() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (input: { date: string; status: DayLogStatus | null }) =>
      apiFetch<{ success: true; data: { date: string; status: DayLogStatus | null } }>(
        "/api/mobile/nutrition/diary/day-status",
        { method: "POST", body: input }
      ),
    onSuccess: (_res, vars) => {
      qc.invalidateQueries({ queryKey: ["nutrition-diary", vars.date] });
      qc.invalidateQueries({ queryKey: ["my-nutrition-target"] });
      qc.invalidateQueries({ queryKey: ["weekly-nutrition-targets"] });
    },
  });
}

// "Lose 0.5% a week" / "Maintain" — for pace labels across screens.
export function paceLabel(pace: number): string {
  const choice = PACE_CHOICES.find((c) => c.value === pace);
  if (pace === 0) return "Maintain";
  const verb = pace < 0 ? "Lose" : "Gain";
  return `${choice ? `${choice.label} · ` : ""}${verb} ${Math.abs(pace)}% a week`;
}
