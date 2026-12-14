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
import { successFeedback, tapFeedback } from "@/lib/haptics";
import { parseIngredientText } from "@/lib/ingredient-text";
import { hasAccess } from "@/lib/member-access";
import { pickExtras } from "@/lib/nutrient-extras";
import { useFoodFavorites, useUpdateFoodFavorite, type FoodFavorite } from "@/lib/queries/food-favorites";
import { useMealGuide } from "@/lib/queries/meal-suggest";
import { MEAL_TYPE_OPTIONS, useCreateFoodEntry, type MealType } from "@/lib/queries/nutrition-diary";
import { useMemberAccess } from "@/lib/queries/profile";
import { useCreateRecipe, useRecipes } from "@/lib/queries/recipes";
import { makeLegacyStyles, useLegacyColors } from "@/lib/theme";
import { todayDateString } from "@/lib/workout-formatters";

const NUMBERS = [
  { key: "calories", label: "Calories" },
  { key: "proteinG", label: "Protein (g)" },
  { key: "carbsG", label: "Carbs (g)" },
  { key: "fatG", label: "Fat (g)" },
] as const;
type NumberKey = (typeof NUMBERS)[number]["key"];

// Change a favourite before adding it: just for this time, or saved to the favourite for good.
export default function EditFavouriteScreen() {
  const styles = useStyles();
  const Color = useLegacyColors();
  const { id, date } = useLocalSearchParams<{ id: string; date?: string }>();
  const { data: favorites, isLoading } = useFoodFavorites();
  const favorite = favorites?.find((f) => f.id === id);

  return (
    <SafeAreaView style={styles.safe} edges={["top"]}>
      <ScreenHeader title="Favourite" />
      {favorite ? (
        <EditForm favorite={favorite} date={date ?? todayDateString()} />
      ) : isLoading ? (
        <ActivityIndicator color={Color.gold} />
      ) : (
        <Text style={styles.muted}>That favourite has been removed.</Text>
      )}
    </SafeAreaView>
  );
}

function EditForm({ favorite, date }: { favorite: FoodFavorite; date: string }) {
  const styles = useStyles();
  const router = useRouter();
  const create = useCreateFoodEntry();
  const update = useUpdateFoodFavorite();
  const [amount, setAmount] = useState(1);
  const [meal, setMeal] = useState<MealType>(favorite.mealType);
  const [name, setName] = useState(favorite.name);
  // Numbers the member has typed themselves. Everything else follows the amount.
  const [typed, setTyped] = useState<Partial<Record<NumberKey, string>>>({});
  const [error, setError] = useState<string | null>(null);
  const access = useMemberAccess();
  const { data: recipes } = useRecipes();
  const mealGuide = useMealGuide();
  const createRecipe = useCreateRecipe();

  async function showHow() {
    tapFeedback();
    setError(null);
    const open = (id: string) => router.push({ pathname: "/saved-recipe", params: { id } } as never);
    const existing = recipes?.find((r) => r.title.toLowerCase() === favorite.name.toLowerCase());
    if (existing) return open(existing.id);
    try {
      const made = await mealGuide.mutateAsync({ title: favorite.name, description: "", ingredients: [], addition: null });
      const created = await createRecipe.mutateAsync({
        title: favorite.name,
        ingredients: (made.ingredients.length ? made.ingredients : [favorite.name]).map(parseIngredientText),
        source: "meal-suggest",
        steps: made.steps,
        prepMinutes: made.prepMinutes,
        cookMinutes: made.cookMinutes,
        nutrition: { calories: favorite.calories, proteinG: favorite.proteinG, carbsG: favorite.carbsG, fatG: favorite.fatG },
      });
      open(created.data.id);
    } catch (e) {
      setError(e instanceof Error ? e.message : "Couldn't write the steps. Try again.");
    }
  }

  function typedNumbers(): Partial<Record<NumberKey, number>> | null {
    const numbers: Partial<Record<NumberKey, number>> = {};
    for (const { key } of NUMBERS) {
      const text = typed[key]?.trim();
      if (!text) continue;
      const value = Number(text.replace(",", "."));
      if (!Number.isFinite(value) || value < 0) {
        setError("Numbers must be zero or more.");
        return null;
      }
      numbers[key] = Math.round(value);
    }
    return numbers;
  }

  const done = { onSuccess: () => router.back(), onError: (e: unknown) => setError(e instanceof Error ? e.message : "Couldn't save that. Try again.") };

  function addOnce() {
    setError(null);
    const numbers = typedNumbers();
    if (!numbers) return;
    successFeedback();
    const scaled = Object.fromEntries(Object.entries(pickExtras(favorite) ?? {}).map(([k, v]) => [k, Math.round(Number(v) * amount * 10) / 10]));
    create.mutate(
      {
        date,
        mealType: meal,
        name: name.trim() || favorite.name,
        calories: numbers.calories ?? Math.round(favorite.calories * amount),
        proteinG: numbers.proteinG ?? Math.round(favorite.proteinG * amount),
        carbsG: numbers.carbsG ?? Math.round(favorite.carbsG * amount),
        fatG: numbers.fatG ?? Math.round(favorite.fatG * amount),
        servingLabel: favorite.servingLabel,
        servingGrams: favorite.servingGrams == null ? null : favorite.servingGrams * amount,
        ...scaled,
      },
      done
    );
  }

  function saveFavourite() {
    setError(null);
    const numbers = typedNumbers();
    if (!numbers) return;
    update.mutate(
      {
        id: favorite.id,
        ...(meal !== favorite.mealType ? { mealType: meal } : {}),
        ...(name.trim() && name.trim() !== favorite.name ? { name: name.trim() } : {}),
        ...(amount !== 1 ? { scale: amount } : {}),
        ...numbers,
      },
      done
    );
  }

  return (
    <KeyboardAwareScroll contentContainerStyle={styles.body} keyboardShouldPersistTaps="handled">
      <Stepper
        label="Amount"
        caption="1 is the saved amount. 0.5 is half, 2 is double."
        value={amount}
        onChange={(v) => {
          setAmount(v);
          setTyped({});
        }}
        min={0.25}
        max={20}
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
              value={typed[key] ?? String(Math.round(favorite[key] * amount))}
              onChangeText={(text) => setTyped((t) => ({ ...t, [key]: text }))}
              keyboardType="decimal-pad"
            />
          </View>
        ))}
      </View>
      {error ? <Text style={styles.error}>{error}</Text> : null}
      <Button title="Add to diary, just this time" onPress={addOnce} loading={create.isPending} disabled={update.isPending} />
      <Button title="Save to favourite for good" variant="secondary" onPress={saveFavourite} loading={update.isPending} disabled={create.isPending} />
      {hasAccess(access, "nutritionMoreTools") ? (
        <Button title="Show me how to make it" variant="secondary" onPress={showHow} loading={mealGuide.isPending || createRecipe.isPending} />
      ) : null}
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
