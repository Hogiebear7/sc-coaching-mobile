import { useMutation } from "@tanstack/react-query";

import { apiFetch } from "@/lib/api-client";

// Mirrors MealSuggestion in the main repo's lib/ai.ts.
export interface MealSuggestion {
  title: string;
  description: string;
  ingredientsUsed: string[];
  estimatedCalories: number;
  estimatedProteinG: number;
  estimatedCarbsG: number;
  estimatedFatG: number;
  /** Estimates like the rest. Absent or null when the server or model did not give one. */
  estimatedFiberG?: number | null;
  estimatedSugarG?: number | null;
  /** Preparation plus cooking. Absent from older servers. */
  estimatedMinutes?: number | null;
  crossSuggestion: string | null;
}

export interface MealSuggestInput {
  imageBase64?: string | null;
  ingredientsText?: string | null;
}

interface MealSuggestResponse {
  success: true;
  configured: true;
  suggestions: MealSuggestion[];
}

export interface MealGuide {
  ingredients: string[];
  steps: string[];
  prepMinutes: number | null;
  cookMinutes: number | null;
  /** Estimate for one serving. Absent from older servers. */
  nutrition?: { calories: number; proteinG: number; carbsG: number; fatG: number } | null;
}

// The method for one chosen idea, asked for only when the member opens it.
export function useMealGuide() {
  return useMutation({
    mutationFn: (input: { title: string; description: string; ingredients: string[]; addition: string | null }) =>
      apiFetch<{ success: true; guide: MealGuide }>("/api/mobile/nutrition/meal-suggest/steps", { method: "POST", body: input }).then((r) => r.guide),
  });
}

export function useMealSuggest() {
  return useMutation({
    mutationFn: (input: MealSuggestInput) =>
      apiFetch<MealSuggestResponse>("/api/mobile/nutrition/meal-suggest", {
        method: "POST",
        body: input,
      }),
  });
}
