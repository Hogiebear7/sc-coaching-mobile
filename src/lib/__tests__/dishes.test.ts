import { describe, expect, it } from "vitest";

import { ingredientTotals, parseStepsText, perServing, scaledGrams, tagLabel, TAG_GROUPS } from "@/lib/dishes";

describe("dish arithmetic", () => {
  it("adds up calories and macros by grams and divides per serving", () => {
    const t = ingredientTotals([
      { grams: 200, nutrition100g: { calories: 150, proteinG: 10, carbsG: 20, fatG: 5 } },
      { grams: 50, nutrition100g: { calories: 100, proteinG: 10, carbsG: 20, fatG: 5 } },
    ]);
    expect(t.calories).toBe(350);
    expect(perServing(t, 2).calories).toBe(175);
    expect(perServing(t, 0).calories).toBe(350);
  });
  it("scales amounts for a different number of servings in 0.25 steps", () => {
    expect(scaledGrams(200, 2, 3.25)).toBe(325);
    expect(scaledGrams(200, 0, 3)).toBe(200);
  });
  it("reads a method typed one step per line, dropping numbering", () => {
    expect(parseStepsText("1. Mix\n\n2) Bake\n Serve ")).toEqual(["Mix", "Bake", "Serve"]);
  });
  it("has the agreed pick-lists", () => {
    expect(TAG_GROUPS.find((g) => g.key === "diet")!.options.map((o) => o.value)).toEqual(["vegetarian", "vegan", "gluten-free", "dairy-free", "high-protein", "low-carb", "pescatarian", "nut-free", "egg-free"]);
    expect(TAG_GROUPS.find((g) => g.key === "type")!.options.map((o) => o.value)).toContain("baking-savoury");
    expect(tagLabel("gluten-free")).toBe("Gluten free");
  });
});

import { ingredientFromAiItem } from "@/lib/dishes";

describe("AI items become ingredients", () => {
  it("uses the grams in the description to get per-100 g figures", () => {
    const r = ingredientFromAiItem({ name: "Rice", servingDescription: "1 cup (200 g)", calories: 260, proteinG: 5, carbsG: 56, fatG: 0.4 });
    expect(r.grams).toBe(200);
    expect(r.nutrition100g.calories).toBe(130);
    expect(r.amountKnown).toBe(true);
  });
  it("when no grams are given, counts the portion as 100 g and says the amount is unknown", () => {
    const r = ingredientFromAiItem({ name: "Egg", servingDescription: "1 large", calories: 70, proteinG: 6, carbsG: 0.5, fatG: 5 });
    expect(r.grams).toBe(100);
    expect(r.nutrition100g.calories).toBe(70);
    expect(r.amountKnown).toBe(false);
  });
});
