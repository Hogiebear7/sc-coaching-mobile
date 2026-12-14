import { useLocalSearchParams, useRouter } from "expo-router";
import { useState } from "react";
import { StyleSheet, Text, View } from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";

import { ScreenHeader } from "@/components/dishes/parts";
import { Button } from "@/components/ui/Button";
import { KeyboardAwareScroll } from "@/components/ui/KeyboardAwareScroll";
import { TextField } from "@/components/ui/TextField";
import { Radius, Spacing } from "@/constants/theme";
import { successFeedback } from "@/lib/haptics";
import { MEAL_TYPE_OPTIONS, useNutritionDiary } from "@/lib/queries/nutrition-diary";
import { useSaveMeal } from "@/lib/queries/saved-meals";
import { makeLegacyStyles } from "@/lib/theme";
import { todayDateString } from "@/lib/workout-formatters";

// Name a meal from the diary and keep it.
export default function SaveMealScreen() {
  const styles = useStyles();
  const router = useRouter();
  const params = useLocalSearchParams<{ date?: string; mealType?: string }>();
  const { data: diary } = useNutritionDiary(params.date ?? todayDateString());
  const entries = (diary?.entries ?? []).filter((e) => e.mealType === params.mealType);
  const label = MEAL_TYPE_OPTIONS.find((o) => o.value === params.mealType)?.label ?? "Meal";
  const save = useSaveMeal();
  const [name, setName] = useState("");
  const [error, setError] = useState<string | null>(null);

  function submit() {
    setError(null);
    successFeedback();
    save.mutate(
      { name: name.trim() || `My ${label.toLowerCase()}`, entryIds: entries.map((e) => e.id) },
      { onSuccess: () => router.back(), onError: (e) => setError(e instanceof Error ? e.message : "Couldn't save that. Try again.") }
    );
  }

  return (
    <SafeAreaView style={styles.safe} edges={["top"]}>
      <ScreenHeader title="Save this meal" />
      <KeyboardAwareScroll contentContainerStyle={styles.body} keyboardShouldPersistTaps="handled">
        <TextField label="Name" value={name} onChangeText={setName} placeholder={`My ${label.toLowerCase()}`} />
        <View style={styles.card}>
          {entries.map((e) => (
            <Text key={e.id} style={styles.muted}>
              {e.name} · {e.calories} kcal
            </Text>
          ))}
        </View>
        {error ? <Text style={styles.error}>{error}</Text> : null}
        <Button title="Save meal" onPress={submit} loading={save.isPending} disabled={entries.length === 0} />
      </KeyboardAwareScroll>
    </SafeAreaView>
  );
}

const useStyles = makeLegacyStyles((Color) =>
  StyleSheet.create({
    safe: { flex: 1, backgroundColor: Color.bg0 },
    body: { paddingHorizontal: Spacing.lg, paddingBottom: Spacing.xxl, gap: Spacing.sm },
    card: { backgroundColor: Color.surface1, borderRadius: Radius.md, padding: Spacing.md, gap: 4 },
    muted: { fontSize: 14, color: Color.textMuted },
    error: { fontSize: 13, color: Color.danger },
  })
);
