import { Ionicons } from "@expo/vector-icons";
import { useRouter } from "expo-router";
import { useState } from "react";
import { Pressable, StyleSheet, Text, View } from "react-native";

import { FoodIcon } from "@/components/nutrition/FoodIcon";
import { Card } from "@/components/ui/Card";
import { ProgressBar } from "@/components/ui/ProgressBar";
import { Spacing } from "@/constants/theme";
import { MEAL_TYPE_OPTIONS, useMyNutritionTarget, useNutritionDiary } from "@/lib/queries/nutrition-diary";
import { makeLegacyStyles, useAppTheme, useLegacyColors } from "@/lib/theme";

const SHORT_LIST = 3;

/** The day's running totals and what has been logged, newest first, so a member can see that a food really was added. */
export function DaySoFarCard({ date, today }: { date: string; today: string }) {
  const styles = useStyles();
  const Color = useLegacyColors();
  const { colors, data: dc } = useAppTheme();
  const router = useRouter();
  const { data: diary } = useNutritionDiary(date);
  const { data: target } = useMyNutritionTarget(date);
  const [showAll, setShowAll] = useState(false);
  if (!diary) return null;

  const goal = target && target.mode !== "disabled" ? target : null;
  const calories = diary.totals.calories;
  const left = goal?.calories != null ? goal.calories - calories : null;
  const entries = [...diary.entries].sort((a, b) => b.createdAt.localeCompare(a.createdAt));
  const shown = showAll ? entries : entries.slice(0, SHORT_LIST);
  const macros = [
    { label: "Protein", eaten: diary.totals.proteinG, of: goal?.proteinG ?? null, color: dc.protein },
    { label: "Carbs", eaten: diary.totals.carbsG, of: goal?.carbsG ?? null, color: dc.carbs },
    { label: "Fat", eaten: diary.totals.fatG, of: goal?.fatG ?? null, color: dc.fat },
  ];

  return (
    <Card style={styles.card}>
      <Text style={styles.heading}>{date === today ? "Today so far" : `Logged on ${date.split("-").reverse().join("/")}`}</Text>
      <Text style={styles.calories}>
        {calories.toLocaleString()}
        <Text style={styles.unit}>{goal?.calories != null ? ` / ${goal.calories.toLocaleString()} kcal` : " kcal"}</Text>
      </Text>
      {left !== null ? <Text style={styles.sub}>{left >= 0 ? `${left.toLocaleString()} kcal remaining` : `${Math.abs(left).toLocaleString()} kcal over`}</Text> : null}
      {goal?.calories ? <ProgressBar pct={(calories / goal.calories) * 100} color={colors.areas.nutrition ?? colors.accent} /> : null}
      <View style={styles.macros}>
        {macros.map((m) => (
          <View key={m.label} style={styles.macro} accessible accessibilityLabel={`${m.label} ${Math.round(m.eaten)}${m.of != null ? ` of ${m.of}` : ""} grams`}>
            <View style={styles.macroHead}>
              <View style={[styles.dot, { backgroundColor: m.color }]} />
              <Text style={styles.sub}>{m.label}</Text>
            </View>
            <Text style={styles.macroValue} numberOfLines={1} adjustsFontSizeToFit>
              {Math.round(m.eaten)}
              {m.of != null ? ` / ${m.of}` : ""} g
            </Text>
          </View>
        ))}
      </View>
      {entries.length === 0 ? <Text style={styles.sub}>Nothing logged yet.</Text> : null}
      {shown.map((e) => (
        <Pressable
          key={e.id}
          onPress={() => router.push({ pathname: "/edit-entry", params: { id: e.id, date } } as never)}
          style={[styles.row, { borderTopColor: Color.borderDefault }]}
          accessibilityRole="button"
          accessibilityLabel={`${e.name}, ${e.calories} kcal. Edit`}
        >
          <FoodIcon name={e.name} size={22} />
          <View style={{ flex: 1 }}>
            <Text style={styles.name} numberOfLines={1}>{e.name}</Text>
            <Text style={styles.sub}>{MEAL_TYPE_OPTIONS.find((o) => o.value === e.mealType)?.label}</Text>
          </View>
          <Text style={styles.name}>{e.calories} kcal</Text>
        </Pressable>
      ))}
      {entries.length > SHORT_LIST ? (
        <Pressable onPress={() => setShowAll((v) => !v)} style={styles.more} accessibilityRole="button">
          <Text style={[styles.sub, { color: Color.textPrimary, fontWeight: "600" }]}>{showAll ? "Show fewer" : `Show all ${entries.length}`}</Text>
          <Ionicons name={showAll ? "chevron-up" : "chevron-down"} size={14} color={Color.textPrimary} />
        </Pressable>
      ) : null}
    </Card>
  );
}

const useStyles = makeLegacyStyles((Color) =>
  StyleSheet.create({
    card: { padding: Spacing.md, gap: 6, marginBottom: Spacing.md },
    heading: { fontSize: 14, fontWeight: "600", color: Color.textSecondary },
    calories: { fontSize: 26, fontWeight: "700", color: Color.textPrimary },
    unit: { fontSize: 15, fontWeight: "500", color: Color.textMuted },
    sub: { fontSize: 13, color: Color.textMuted },
    macros: { flexDirection: "row", gap: Spacing.sm, marginTop: 4, marginBottom: 4 },
    macro: { flex: 1 },
    macroHead: { flexDirection: "row", alignItems: "center", gap: 5 },
    dot: { width: 8, height: 8, borderRadius: 4 },
    macroValue: { fontSize: 15, fontWeight: "600", color: Color.textPrimary },
    row: { flexDirection: "row", alignItems: "center", gap: Spacing.sm, borderTopWidth: StyleSheet.hairlineWidth, paddingVertical: 8, minHeight: 48 },
    name: { fontSize: 14, fontWeight: "500", color: Color.textPrimary },
    more: { flexDirection: "row", alignItems: "center", justifyContent: "center", gap: 4, minHeight: 36 },
  })
);
