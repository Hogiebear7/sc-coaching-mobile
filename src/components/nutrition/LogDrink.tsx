import { useState } from "react";
import { Alert, StyleSheet, Text, View } from "react-native";

import { Button } from "@/components/ui/Button";
import { Card } from "@/components/ui/Card";
import { Segmented } from "@/components/ui/Segmented";
import { Spacing } from "@/constants/theme";
import { waterEquivalentMl } from "@/lib/drink-types";
import { successFeedback } from "@/lib/haptics";
import { useCreateFoodEntry, useLogWater } from "@/lib/queries/nutrition-diary";
import { makeLegacyStyles } from "@/lib/theme";
import { todayDateString } from "@/lib/workout-formatters";

const AMOUNTS = [0.25, 0.5, 0.75, 1] as const;
const AMOUNT_LABEL: Record<number, string> = { 0.25: "¼", 0.5: "½", 0.75: "¾", 1: "All" };

// Puts what was drunk into today's diary (calories and carbs) and today's fluids.
export function LogDrink({ sportLabel, bottleMl, calories, carbsG }: { sportLabel: string; bottleMl: number; calories: number; carbsG: number }) {
  const styles = useStyles();
  const log = useCreateFoodEntry();
  const water = useLogWater();
  const [amount, setAmount] = useState<number>(1);
  const [logged, setLogged] = useState<string | null>(null);

  const kcal = Math.round(calories * amount);
  const carbs = Math.round(carbsG * amount);
  const ml = Math.round(bottleMl * amount);
  const fluid = waterEquivalentMl(ml, "sports");
  // Changing anything makes it a different drink, which can be logged again.
  const key = `${sportLabel}|${bottleMl}|${amount}|${calories}`;
  const done = logged === key;

  async function logIt() {
    successFeedback();
    const date = todayDateString();
    try {
      await log.mutateAsync({ date, mealType: "snack", name: `Sports drink (${sportLabel}, ${ml} ml)`, calories: kcal, proteinG: 0, carbsG: carbs, fatG: 0 });
    } catch (e) {
      Alert.alert("Couldn't log it", e instanceof Error ? e.message : "Try again.");
      return;
    }
    setLogged(key);
    try {
      await water.mutateAsync({ date, deltaMl: fluid });
    } catch {
      Alert.alert("Fluids not updated", "The drink is in your diary, but your fluids didn't update. Add them on the Nutrition tab.");
    }
  }

  return (
    <Card style={styles.card}>
      <Text style={styles.title}>Had it? Add it to today</Text>
      <Segmented options={AMOUNTS} value={amount as (typeof AMOUNTS)[number]} onChange={setAmount} format={(v) => AMOUNT_LABEL[v]} />
      <View>
        <Text style={styles.muted}>
          Adds {kcal} kcal and {carbs} g carbs to your diary, and {fluid} ml to your fluids.
        </Text>
      </View>
      <Button title={done ? "Added to today" : "Log this drink"} onPress={logIt} loading={log.isPending || water.isPending} disabled={done} />
    </Card>
  );
}

const useStyles = makeLegacyStyles((Color) =>
  StyleSheet.create({
    card: { padding: Spacing.md, gap: Spacing.sm, marginTop: Spacing.lg, marginBottom: Spacing.md },
    title: { fontSize: 16, fontWeight: "700", color: Color.textPrimary },
    muted: { fontSize: 13, color: Color.textMuted, lineHeight: 18 },
  })
);
