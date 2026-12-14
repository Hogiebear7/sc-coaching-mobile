import { Ionicons } from "@expo/vector-icons";
import { useLocalSearchParams, useRouter } from "expo-router";
import { useState } from "react";
import { ActivityIndicator, Alert, Pressable, ScrollView, StyleSheet, Text, View } from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";

import { ChipRow, ScreenHeader, SectionLabel } from "@/components/dishes/parts";
import { Button } from "@/components/ui/Button";
import { Radius, Spacing } from "@/constants/theme";
import { successFeedback, tapFeedback, warningFeedback } from "@/lib/haptics";
import { pickExtras } from "@/lib/nutrient-extras";
import { MEAL_TYPE_OPTIONS, useCreateFoodEntry, useNutritionDiary, type FoodEntry, type MealType } from "@/lib/queries/nutrition-diary";
import { useDeleteSavedMeal, useLogSavedMeal, useSavedMeals, type SavedMeal } from "@/lib/queries/saved-meals";
import { makeLegacyStyles, useLegacyColors } from "@/lib/theme";
import { todayDateString } from "@/lib/workout-formatters";

type Tab = "saved" | "copy";

function shiftDay(iso: string, days: number): string {
  const [y, m, d] = iso.split("-").map(Number);
  return new Date(Date.UTC(y, m - 1, d + days)).toISOString().slice(0, 10);
}

function dayName(iso: string): string {
  if (iso === todayDateString()) return "Today";
  if (iso === shiftDay(todayDateString(), -1)) return "Yesterday";
  return new Date(`${iso}T12:00:00`).toLocaleDateString(undefined, { weekday: "long", day: "numeric", month: "short" });
}

const total = (items: { calories: number }[]) => items.reduce((sum, i) => sum + i.calories, 0);

// Put a whole meal into the diary: one you saved, or one you ate on another day.
export default function MealsScreen() {
  const styles = useStyles();
  const params = useLocalSearchParams<{ date?: string; mealType?: string; tab?: string }>();
  const date = params.date ?? todayDateString();
  const [meal, setMeal] = useState<MealType>((params.mealType as MealType) ?? "breakfast");
  const [tab, setTab] = useState<Tab>(params.tab === "copy" ? "copy" : "saved");

  return (
    <SafeAreaView style={styles.safe} edges={["top"]}>
      <ScreenHeader title="Add a meal" />
      <ScrollView contentContainerStyle={styles.body}>
        <ChipRow
          single
          options={[
            { value: "saved", label: "Saved meals" },
            { value: "copy", label: "Copy a day" },
          ]}
          selected={[tab]}
          onChange={(next) => next[0] && setTab(next[0] as Tab)}
        />
        <SectionLabel>{`Add to (${dayName(date)})`}</SectionLabel>
        <ChipRow single options={MEAL_TYPE_OPTIONS} selected={[meal]} onChange={(next) => next[0] && setMeal(next[0] as MealType)} />
        {tab === "saved" ? <SavedTab date={date} meal={meal} /> : <CopyTab date={date} meal={meal} />}
      </ScrollView>
    </SafeAreaView>
  );
}

function SavedTab({ date, meal }: { date: string; meal: MealType }) {
  const styles = useStyles();
  const Color = useLegacyColors();
  const router = useRouter();
  const { data: meals, isLoading, isError } = useSavedMeals();
  const log = useLogSavedMeal();
  const remove = useDeleteSavedMeal();

  function add(m: SavedMeal) {
    successFeedback();
    log.mutate(
      { id: m.id, date, mealType: meal },
      { onSuccess: () => router.back(), onError: (e) => Alert.alert("Couldn't add that", e instanceof Error ? e.message : "Try again.") }
    );
  }

  function confirmRemove(m: SavedMeal) {
    warningFeedback();
    Alert.alert("Delete saved meal?", `"${m.name}" will be deleted. Your diary is not changed.`, [
      { text: "Cancel", style: "cancel" },
      { text: "Delete", style: "destructive", onPress: () => remove.mutate(m.id) },
    ]);
  }

  if (isLoading) return <ActivityIndicator color={Color.gold} />;
  if (isError) return <Text style={styles.muted}>Couldn&apos;t load your saved meals.</Text>;
  if (!meals?.length) {
    return <Text style={styles.muted}>No saved meals yet. Open a meal in your diary and tap &quot;Save this meal&quot;.</Text>;
  }
  return (
    <>
      {meals.map((m) => (
        <View key={m.id} style={styles.card}>
          <View style={styles.cardRow}>
            <View style={{ flex: 1 }}>
              <Text style={styles.cardTitle}>{m.name}</Text>
              <Text style={styles.muted}>
                {total(m.items)} kcal · {m.items.map((i) => i.name).join(", ")}
              </Text>
            </View>
            <Pressable onPress={() => confirmRemove(m)} style={styles.icon} accessibilityRole="button" accessibilityLabel={`Delete ${m.name}`}>
              <Ionicons name="trash-outline" size={18} color={Color.textFaint} />
            </Pressable>
            <Pressable onPress={() => add(m)} disabled={log.isPending} style={styles.icon} accessibilityRole="button" accessibilityLabel={`Add ${m.name}`}>
              <Ionicons name="add-circle" size={28} color={Color.gold} />
            </Pressable>
          </View>
        </View>
      ))}
    </>
  );
}

function CopyTab({ date, meal }: { date: string; meal: MealType }) {
  const styles = useStyles();
  const Color = useLegacyColors();
  const router = useRouter();
  const [from, setFrom] = useState(() => shiftDay(date, -1));
  const { data: diary, isLoading } = useNutritionDiary(from);
  const create = useCreateFoodEntry();
  const [copying, setCopying] = useState<MealType | null>(null);
  const today = todayDateString();

  async function copy(source: MealType, entries: FoodEntry[]) {
    successFeedback();
    setCopying(source);
    let added = 0;
    try {
      for (const e of entries) {
        const { id: _id, userId: _userId, date: _date, mealType: _meal, createdAt: _at, micros, ...food } = e;
        await create.mutateAsync({ ...food, ...(pickExtras(e) ?? {}), ...(micros ? { micros } : {}), date, mealType: meal });
        added += 1;
      }
      router.back();
    } catch {
      Alert.alert("Couldn't copy it all", `${added} of ${entries.length} were added. Check your diary before trying again.`);
    } finally {
      setCopying(null);
    }
  }

  const groups = MEAL_TYPE_OPTIONS.map((opt) => ({ ...opt, entries: (diary?.entries ?? []).filter((e) => e.mealType === opt.value) })).filter((g) => g.entries.length > 0);

  return (
    <>
      <View style={styles.dayRow}>
        <Pressable onPress={() => { tapFeedback(); setFrom(shiftDay(from, -1)); }} style={styles.icon} accessibilityRole="button" accessibilityLabel="Day before">
          <Ionicons name="chevron-back" size={22} color={Color.textPrimary} />
        </Pressable>
        <Text style={styles.day}>{dayName(from)}</Text>
        <Pressable
          onPress={() => { tapFeedback(); setFrom(shiftDay(from, 1)); }}
          disabled={from >= today}
          style={[styles.icon, from >= today && { opacity: 0.3 }]}
          accessibilityRole="button"
          accessibilityLabel="Day after"
        >
          <Ionicons name="chevron-forward" size={22} color={Color.textPrimary} />
        </Pressable>
      </View>
      {isLoading ? <ActivityIndicator color={Color.gold} /> : null}
      {!isLoading && groups.length === 0 ? <Text style={styles.muted}>Nothing logged that day.</Text> : null}
      {groups.map((g) => (
        <View key={g.value} style={styles.card}>
          <Text style={styles.cardTitle}>
            {g.label} · {total(g.entries)} kcal
          </Text>
          {g.entries.map((e) => (
            <Text key={e.id} style={styles.muted}>
              {e.name} · {e.calories} kcal
            </Text>
          ))}
          <Button title={`Copy this ${g.label.toLowerCase()}`} variant="secondary" loading={copying === g.value} disabled={copying !== null} onPress={() => copy(g.value, g.entries)} />
        </View>
      ))}
    </>
  );
}

const useStyles = makeLegacyStyles((Color) =>
  StyleSheet.create({
    safe: { flex: 1, backgroundColor: Color.bg0 },
    body: { paddingHorizontal: Spacing.lg, paddingBottom: Spacing.xxl, gap: Spacing.sm },
    card: { backgroundColor: Color.surface1, borderRadius: Radius.md, padding: Spacing.md, gap: 4 },
    cardRow: { flexDirection: "row", alignItems: "center", gap: Spacing.xs },
    cardTitle: { fontSize: 16, fontWeight: "700", color: Color.textPrimary },
    muted: { fontSize: 13, color: Color.textMuted, lineHeight: 18 },
    icon: { width: 44, height: 44, alignItems: "center", justifyContent: "center" },
    dayRow: { flexDirection: "row", alignItems: "center", justifyContent: "space-between" },
    day: { fontSize: 16, fontWeight: "700", color: Color.textPrimary },
  })
);
