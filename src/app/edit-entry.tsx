import { useLocalSearchParams, useRouter } from "expo-router";
import { useState } from "react";
import { ActivityIndicator, StyleSheet, Text, View } from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";

import { ChipRow, ScreenHeader, SectionLabel } from "@/components/dishes/parts";
import { Button } from "@/components/ui/Button";
import { KeyboardAwareScroll } from "@/components/ui/KeyboardAwareScroll";
import { Stepper } from "@/components/ui/Stepper";
import { TextField } from "@/components/ui/TextField";
import { Spacing } from "@/constants/theme";
import { MEAL_TYPE_OPTIONS, useNutritionDiary, useUpdateFoodEntry, type FoodEntry, type MealType } from "@/lib/queries/nutrition-diary";
import { makeLegacyStyles, useLegacyColors } from "@/lib/theme";
import { todayDateString } from "@/lib/workout-formatters";

const NUMBERS = [
  { key: "calories", label: "Calories" },
  { key: "proteinG", label: "Protein (g)" },
  { key: "carbsG", label: "Carbs (g)" },
  { key: "fatG", label: "Fat (g)" },
] as const;
type NumberKey = (typeof NUMBERS)[number]["key"];

// Change something already in the diary: how much, which meal, its name or its numbers.
export default function EditEntryScreen() {
  const styles = useStyles();
  const Color = useLegacyColors();
  const { id, date: dateParam } = useLocalSearchParams<{ id: string; date?: string }>();
  const date = dateParam ?? todayDateString();
  const { data: diary, isLoading } = useNutritionDiary(date);
  const entry = diary?.entries.find((e) => e.id === id);

  return (
    <SafeAreaView style={styles.safe} edges={["top"]}>
      <ScreenHeader title="Edit food" />
      {entry ? (
        <EditForm entry={entry} date={date} />
      ) : isLoading ? (
        <ActivityIndicator color={Color.gold} />
      ) : (
        <Text style={styles.muted}>That food is no longer in your diary.</Text>
      )}
    </SafeAreaView>
  );
}

function EditForm({ entry, date }: { entry: FoodEntry; date: string }) {
  const styles = useStyles();
  const router = useRouter();
  const update = useUpdateFoodEntry();
  const servings = entry.quantity && entry.quantity > 0 ? entry.quantity : null;
  const [amount, setAmount] = useState(servings ?? 1);
  const [meal, setMeal] = useState<MealType>(entry.mealType);
  const [name, setName] = useState(entry.name);
  // Numbers the member has typed themselves. Everything else follows the amount.
  const [typed, setTyped] = useState<Partial<Record<NumberKey, string>>>({});
  const [error, setError] = useState<string | null>(null);
  const scale = amount / (servings ?? 1);

  function save() {
    setError(null);
    const numbers: Partial<Record<NumberKey, number>> = {};
    for (const { key } of NUMBERS) {
      const text = typed[key]?.trim();
      if (!text) continue;
      const value = Number(text.replace(",", "."));
      if (!Number.isFinite(value) || value < 0) {
        setError("Numbers must be zero or more.");
        return;
      }
      numbers[key] = Math.round(value);
    }
    update.mutate(
      {
        id: entry.id,
        date,
        ...(meal !== entry.mealType ? { mealType: meal } : {}),
        ...(name.trim() && name.trim() !== entry.name ? { name: name.trim() } : {}),
        ...(scale !== 1 ? { scale } : {}),
        ...numbers,
      },
      { onSuccess: () => router.back(), onError: (e) => setError(e instanceof Error ? e.message : "Couldn't save that. Try again.") }
    );
  }

  return (
    <KeyboardAwareScroll contentContainerStyle={styles.body} keyboardShouldPersistTaps="handled">
      <Stepper
        label={servings ? "Servings" : "Amount"}
        caption={servings ? (entry.servingLabel ?? undefined) : "1 is what you logged. 0.5 is half, 2 is double."}
        value={amount}
        onChange={(v) => {
          setAmount(v);
          setTyped({});
        }}
        min={0.25}
        max={(servings ?? 1) * 20}
        step={0.25}
      />
      <SectionLabel>Meal</SectionLabel>
      <ChipRow single options={MEAL_TYPE_OPTIONS} selected={[meal]} onChange={(next) => next[0] && setMeal(next[0] as MealType)} />
      <TextField label="Name" value={name} onChangeText={setName} />
      <View style={styles.grid}>
        {NUMBERS.map(({ key, label }) => (
          <View key={key} style={styles.cell}>
            <TextField
              label={label}
              value={typed[key] ?? String(Math.round(entry[key] * scale))}
              onChangeText={(text) => setTyped((t) => ({ ...t, [key]: text }))}
              keyboardType="decimal-pad"
            />
          </View>
        ))}
      </View>
      {error ? <Text style={styles.error}>{error}</Text> : null}
      <Button title="Save" onPress={save} loading={update.isPending} />
    </KeyboardAwareScroll>
  );
}

const useStyles = makeLegacyStyles((Color) =>
  StyleSheet.create({
    safe: { flex: 1, backgroundColor: Color.bg0 },
    body: { paddingHorizontal: Spacing.lg, paddingBottom: Spacing.xxl, gap: Spacing.sm },
    grid: { flexDirection: "row", flexWrap: "wrap", justifyContent: "space-between" },
    cell: { width: "48%" },
    muted: { fontSize: 14, color: Color.textMuted, textAlign: "center", padding: Spacing.lg },
    error: { fontSize: 13, color: Color.danger },
  })
);
