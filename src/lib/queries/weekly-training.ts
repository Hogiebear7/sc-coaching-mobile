import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";

import { apiFetch } from "@/lib/api-client";
import { useHasFeature } from "@/lib/queries/profile";

// Mirrors the types in the main repo's lib/profile-schema.ts.
export type TrainingDayOfWeek = 0 | 1 | 2 | 3 | 4 | 5 | 6; // matches Date#getDay(), 0 = Sunday
export type TrainingActivityType = "gym" | "sport" | "match" | "cardio" | "rest" | "other";
export type TrainingTimeOfDay = "morning" | "afternoon" | "evening";
export type TrainingIntensity = "light" | "moderate" | "heavy";

export interface WeeklyTrainingSession {
  id: string;
  dayOfWeek: TrainingDayOfWeek;
  label: string;
  activityType: TrainingActivityType;
  timeOfDay: TrainingTimeOfDay | null;
  intensity: TrainingIntensity | null;
  /** Self-reported plan value, not a logged actual. Optional/nullable for
      pre-existing sessions (see normalizeSessions in the main repo's
      app/api/mobile/weekly-training/route.ts). */
  estimatedDurationMins?: number | null;
  notes: string | null;
  /** true = repeats every week. false = a one-off for this week only — the
      server drops it once the week is over, no action needed here. */
  recurring: boolean;
  /** Server-assigned; the client never sets this directly. */
  weekOf: string | null;
  /** Set only on a session auto-created from a class booking — server-owned
      and read-only here, same as weekOf. null for a session the member
      created themselves. */
  sourceBookingId: string | null;
  /** Set only on a session auto-created from a saved AI training programme —
      server-owned and read-only here, same as sourceBookingId. */
  sourceProgramId: string | null;
  /** "HH:MM" start, if set. */
  startTime?: string | null;
  /** Remind an hour before (scheduled on this phone). */
  remind?: boolean;
  /** This week's done or skipped tick. */
  mark?: { weekOf: string; status: "done" | "skipped" } | null;
}

export interface WeeklyTrainingScheduleData {
  sessions: WeeklyTrainingSession[];
  updatedAt: string | null;
}

interface WeeklyTrainingResponse {
  success: true;
  data: WeeklyTrainingScheduleData;
}

export function useWeeklyTraining() {
  const enabled = useHasFeature("weeklyPlanner");
  return useQuery({
    enabled,
    queryKey: ["weekly-training"],
    queryFn: () => apiFetch<WeeklyTrainingResponse>("/api/mobile/weekly-training").then((r) => r.data),
  });
}

// Full-replace, same semantics as the backend route — always send the
// complete session list, not a delta.
export function useUpdateWeeklyTraining() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (sessions: WeeklyTrainingSession[]) =>
      apiFetch<WeeklyTrainingResponse>("/api/mobile/weekly-training", {
        method: "POST",
        body: { sessions },
      }).then((r) => r.data),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ["weekly-training"] });
      // The weekly plan is a fallback input to the calorie/macro target for
      // any date without its own Recovery check-in — without this, editing
      // a session leaves the Nutrition tab showing a stale number until
      // something else happens to refetch it (see nutrition.ts's identical
      // invalidation for the same reason).
      qc.invalidateQueries({ queryKey: ["my-nutrition-target"] });
      qc.invalidateQueries({ queryKey: ["weekly-nutrition-targets"] });
      // Same reason — it's also an input to the Workout Helper's session
      // tier (today's planned/booked exertion).
      qc.invalidateQueries({ queryKey: ["workout-helper-tier"] });
    },
  });
}

/** A saved training week: the plan only, with nothing tied to a date or booking. */
export interface TrainingTemplate {
  id: string;
  name: string;
  sessions: Pick<WeeklyTrainingSession, "dayOfWeek" | "label" | "activityType" | "timeOfDay" | "intensity" | "notes" | "estimatedDurationMins" | "startTime" | "remind">[];
}

export function useTrainingTemplates() {
  const enabled = useHasFeature("weeklyPlanner");
  return useQuery({
    enabled,
    queryKey: ["training-templates"],
    queryFn: () => apiFetch<{ success: true; data: TrainingTemplate[] }>("/api/mobile/weekly-training/templates").then((r) => r.data),
  });
}

export function useSaveTrainingTemplate() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (input: { name: string; sessions: WeeklyTrainingSession[] }) =>
      apiFetch<{ success: true; data: TrainingTemplate }>("/api/mobile/weekly-training/templates", { method: "POST", body: input }),
    onSuccess: () => qc.invalidateQueries({ queryKey: ["training-templates"] }),
  });
}

export function useDeleteTrainingTemplate() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (id: string) => apiFetch<{ success: true }>("/api/mobile/weekly-training/templates/delete", { method: "POST", body: { id } }),
    onSuccess: () => qc.invalidateQueries({ queryKey: ["training-templates"] }),
  });
}

export function useMarkSession() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (input: { sessionId: string; status: "done" | "skipped" | null }) =>
      apiFetch<{ success: true; data: { sessionId: string; mark: WeeklyTrainingSession["mark"] } }>("/api/mobile/weekly-training/mark", { method: "POST", body: input }).then((r) => r.data),
    onSuccess: () => qc.invalidateQueries({ queryKey: ["weekly-training"] }),
  });
}
