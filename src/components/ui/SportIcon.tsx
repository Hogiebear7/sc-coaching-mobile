import { SvgXml } from "react-native-svg";

import type { SportId } from "@/lib/nutrition-calc";
import { SPORT_ART } from "@/lib/sport-art";

// The drawn sport pictures. Emoji were used before, but there is no hurley or sliotar emoji (it showed a lacrosse stick).
export function SportIcon({ sport, size = 32 }: { sport: SportId; size?: number }) {
  return <SvgXml xml={SPORT_ART[sport]} width={size} height={size} />;
}
