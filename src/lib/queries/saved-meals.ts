import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";

import { apiFetch } from "@/lib/api-client";
import type { MealType } from "@/lib/queries/nutrition-diary";

// Mirrors SavedMealRecord in the main repo's lib/db.ts: a whole meal kept to log again.
export interface SavedMeal {
  id: string;
  name: string;
  items: { name: string; calories: number; proteinG: number; carbsG: number; fatG: number }[];
  createdAt: string;
}

const BASE = "/api/mobile/nutrition/saved-meals";

export function useSavedMeals() {
  return useQuery({
    queryKey: ["saved-meals"],
    queryFn: () => apiFetch<{ success: true; data: SavedMeal[] }>(BASE).then((r) => r.data),
  });
}

export function useSaveMeal() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (input: { name: string; entryIds: string[] }) =>
      apiFetch<{ success: true }>(`${BASE}/create`, { method: "POST", body: input }),
    onSuccess: () => qc.invalidateQueries({ queryKey: ["saved-meals"] }),
  });
}

export function useLogSavedMeal() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (input: { id: string; date: string; mealType: MealType }) =>
      apiFetch<{ success: true; added: number }>(`${BASE}/log`, { method: "POST", body: input }),
    onSuccess: (_res, vars) => {
      qc.invalidateQueries({ queryKey: ["nutrition-diary", vars.date] });
      qc.invalidateQueries({ queryKey: ["nutrition-recent-foods"] });
      qc.invalidateQueries({ queryKey: ["my-nutrition-target"] });
      qc.invalidateQueries({ queryKey: ["weekly-nutrition-targets"] });
    },
  });
}

export function useDeleteSavedMeal() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (id: string) => apiFetch<{ success: true }>(`${BASE}/delete`, { method: "POST", body: { id } }),
    onSuccess: () => qc.invalidateQueries({ queryKey: ["saved-meals"] }),
  });
}
