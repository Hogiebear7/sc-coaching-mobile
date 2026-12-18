import { describe, expect, it } from "vitest";

import { FOOD_ART } from "@/lib/food-art";
import { visualForFood } from "@/lib/food-icons";

const pic = (name: string) => {
  const v = visualForFood(name);
  return "art" in v ? v.art : v.emoji;
};

describe("food pictures", () => {
  it.each([
    ["Hummus", "hummus"],
    ["Almond butter", "almondButter"],
    ["Peanut Butter", "peanutButter"],
    ["Butter", "🧈"],
    ["Almonds", "almonds"],
    ["Greek Yogurt, Plain Nonfat", "yogurt"],
    ["Strawberry yoghurt", "yogurt"],
    ["Whey Protein Powder", "proteinPowder"],
    ["Oat Milk, Unsweetened", "plantMilk"],
    ["Milk, Whole", "🥛"],
    ["Olive Oil", "oil"],
    ["Boiled Egg", "🥚"],
    ["Eggplant", "🍆"],
    ["Pineapple", "🍍"],
    ["Pancakes, Plain", "🥞"],
    ["Rice Cakes, Plain", "🍘"],
    ["Chocolate chip cookie", "🍪"],
    ["Beef Sirloin Steak, Cooked", "🥩"],
    ["Butternut squash", "🎃"],
    ["Apple juice", "🧃"],
    ["Orange Juice", "🧃"],
    ["Sausage, Pork, Cooked", "🌭"],
    ["Split Peas, Cooked", "peas"],
    ["Chickpeas, Cooked", "🫘"],
    ["Potato Chips", "🍟"],
    ["Tofu, Firm", "tofu"],
  ])("%s", (name, expected) => expect(pic(name)).toBe(expected));

  it("has a drawing for every drawn key, each a complete SVG", () => {
    for (const xml of Object.values(FOOD_ART)) expect(xml).toMatch(/^<svg .*<\/svg>$/);
  });
});
