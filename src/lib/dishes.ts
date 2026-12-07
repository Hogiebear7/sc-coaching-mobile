// My dishes: the fixed pick-lists and the small amount of arithmetic the screens need. Mirrors gym-app's lib/dishes.ts (the server is the authority and
// recomputes everything it stores; this only decides what to show before saving).

export const SERVING_STEP = 0.25;

export const TAG_GROUPS = [
  {
    key: "meal",
    title: "Meal",
    options: [
      { value: "breakfast", label: "Breakfast" },
      { value: "lunch", label: "Lunch" },
      { value: "dinner", label: "Dinner" },
      { value: "snack", label: "Snack" },
    ],
  },
  {
    key: "type",
    title: "Type",
    options: [
      { value: "starters", label: "Starters" },
      { value: "mains", label: "Mains" },
      { value: "soups", label: "Soups" },
      { value: "baking-sweet", label: "Baking (sweet)" },
      { value: "baking-savoury", label: "Baking (savoury)" },
      { value: "drinks-juices", label: "Drinks & juices" },
      { value: "desserts-treats", label: "Desserts & treats" },
      { value: "salads", label: "Salads" },
      { value: "sides", label: "Sides" },
      { value: "sauces-dips", label: "Sauces & dips" },
      { value: "snacks-bars", label: "Snacks & bars" },
    ],
  },
  {
    key: "diet",
    title: "Diet",
    options: [
      { value: "vegetarian", label: "Vegetarian" },
      { value: "vegan", label: "Vegan" },
      { value: "gluten-free", label: "Gluten free" },
      { value: "dairy-free", label: "Dairy free" },
      { value: "high-protein", label: "High protein" },
      { value: "low-carb", label: "Low carb" },
      { value: "pescatarian", label: "Pescatarian" },
      { value: "nut-free", label: "Nut free" },
      { value: "egg-free", label: "Egg free" },
    ],
  },
  {
    key: "collections",
    title: "Collections",
    options: [
      { value: "quick-easy", label: "Quick & easy" },
      { value: "entertaining", label: "Entertaining" },
      { value: "nourish", label: "Nourish" },
      { value: "budget-friendly", label: "Budget friendly" },
      { value: "homemade-basics", label: "Homemade basics" },
      { value: "meal-prep", label: "Meal prep" },
      { value: "one-pot", label: "One pot" },
      { value: "air-fryer", label: "Air fryer" },
      { value: "slow-cooker", label: "Slow cooker" },
      { value: "post-workout", label: "Post-workout" },
      { value: "family-favourites", label: "Family favourites" },
    ],
  },
] as const;

export type TagKey = (typeof TAG_GROUPS)[number]["key"];
export type DishTags = Record<TagKey, string[]>;
export const EMPTY_TAGS: DishTags = { meal: [], type: [], diet: [], collections: [] };

export function tagLabel(value: string): string {
  for (const g of TAG_GROUPS) {
    const hit = g.options.find((o) => o.value === value);
    if (hit) return hit.label;
  }
  return value;
}

export function allTagValues(tags: DishTags | undefined | null): string[] {
  if (!tags) return [];
  return [...tags.meal, ...tags.type, ...tags.diet, ...tags.collections];
}

export interface Nutrition100g {
  calories: number;
  proteinG: number;
  carbsG: number;
  fatG: number;
  fiberG?: number;
  sugarG?: number;
  sodiumMg?: number;
  saturatedFatG?: number;
}

export interface DishIngredient {
  id: string;
  name: string;
  foodId: string | null;
  grams: number;
  nutrition100g: Nutrition100g;
}

export interface Macros {
  calories: number;
  proteinG: number;
  carbsG: number;
  fatG: number;
}

/** Calories and macros for a set of ingredients, whole dish. */
export function ingredientTotals(items: { grams: number; nutrition100g: Nutrition100g }[]): Macros {
  const sum = { calories: 0, proteinG: 0, carbsG: 0, fatG: 0 };
  for (const i of items) {
    const f = i.grams / 100;
    sum.calories += i.nutrition100g.calories * f;
    sum.proteinG += i.nutrition100g.proteinG * f;
    sum.carbsG += i.nutrition100g.carbsG * f;
    sum.fatG += i.nutrition100g.fatG * f;
  }
  return sum;
}

export function perServing(total: Macros, servings: number): Macros {
  const s = servings > 0 ? servings : 1;
  return { calories: total.calories / s, proteinG: total.proteinG / s, carbsG: total.carbsG / s, fatG: total.fatG / s };
}

/** What the amounts become when cooking for a different number of servings. */
export function scaledGrams(grams: number, fromServings: number, toServings: number): number {
  if (!(fromServings > 0)) return grams;
  return Math.round((grams * toServings) / fromServings * 10) / 10;
}

export function roundTo(n: number, places = 0): number {
  const f = 10 ** places;
  return Math.round(n * f) / f;
}

/** "250 g" style text for a shopping list line. */
export function ingredientLine(name: string, grams: number): string {
  return `${name} (${roundTo(grams)} g)`;
}

/**
 * An item the AI identified (macros for the portion it described, e.g. "1 cup (240 g)") as a dish ingredient. When the description names grams, the amounts are
 * turned into per-100 g figures; when it does not, the portion counts as 100 g and the member is asked to check the amount.
 */
export function ingredientFromAiItem(item: { name: string; servingDescription: string; calories: number; proteinG: number; carbsG: number; fatG: number; fiberG?: number | null; sugarG?: number | null; sodiumMg?: number | null; saturatedFatG?: number | null }): { name: string; grams: number; nutrition100g: Nutrition100g; amountKnown: boolean } {
  const match = /(\d+(?:[.,]\d+)?)\s*g\b/i.exec(item.servingDescription ?? "");
  const grams = match ? Number(match[1].replace(",", ".")) : 0;
  const known = Number.isFinite(grams) && grams > 0;
  const g = known ? grams : 100;
  const per100 = (v: number) => roundTo((v * 100) / g, 1);
  const n: Nutrition100g = { calories: roundTo((item.calories * 100) / g), proteinG: per100(item.proteinG), carbsG: per100(item.carbsG), fatG: per100(item.fatG) };
  if (typeof item.fiberG === "number") n.fiberG = per100(item.fiberG);
  if (typeof item.sugarG === "number") n.sugarG = per100(item.sugarG);
  if (typeof item.sodiumMg === "number") n.sodiumMg = roundTo((item.sodiumMg * 100) / g);
  if (typeof item.saturatedFatG === "number") n.saturatedFatG = per100(item.saturatedFatG);
  return { name: item.name, grams: g, nutrition100g: n, amountKnown: known };
}

/** Lines of text → steps, dropping empty lines and any "1." style numbering. */
export function parseStepsText(textValue: string): string[] {
  return textValue
    .split(/\r?\n/)
    .map((l) => l.replace(/^\s*\d+[.)]\s*/, "").trim())
    .filter(Boolean);
}
