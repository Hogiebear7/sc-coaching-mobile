import { Text } from "react-native";
import { SvgXml } from "react-native-svg";

import { FOOD_ART } from "@/lib/food-art";
import { visualForFood } from "@/lib/food-icons";

/** A food's picture at the given size: our own drawing where no emoji fits, otherwise the emoji. */
export function FoodIcon({ name, size }: { name: string; size: number }) {
  const v = visualForFood(name);
  if ("art" in v) return <SvgXml xml={FOOD_ART[v.art]} width={size} height={size} />;
  return <Text style={{ fontSize: size * 0.82, lineHeight: size * 1.1 }}>{v.emoji}</Text>;
}
