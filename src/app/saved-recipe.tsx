import { useLocalSearchParams, useRouter } from "expo-router";
import { useState } from "react";
import { ActivityIndicator, Alert, ScrollView, StyleSheet, Text, View } from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";

import { ChipRow, ScreenHeader, SectionLabel } from "@/components/dishes/parts";
import { AddToLists } from "@/components/nutrition/AddToLists";
import { Button } from "@/components/ui/Button";
import { Radius, Spacing } from "@/constants/theme";
import { successFeedback, tapFeedback, warningFeedback } from "@/lib/haptics";
import { useAddFoodFavorite, useFoodFavorites } from "@/lib/queries/food-favorites";
import { useMealGuide } from "@/lib/queries/meal-suggest";
import { MEAL_TYPE_OPTIONS, useCreateFoodEntry, type MealType } from "@/lib/queries/nutrition-diary";
import { useDeleteRecipe, useRecipes, useUpdateRecipe, type Recipe } from "@/lib/queries/recipes";
import { makeLegacyStyles, useLegacyColors } from "@/lib/theme";
import { todayDateString } from "@/lib/workout-formatters";

function mealForNow(): MealType {
  const hour = new Date().getHours();
  return hour < 11 ? "breakfast" : hour < 15 ? "lunch" : hour < 21 ? "dinner" : "snack";
}

// One saved recipe: time and macros, log it or keep it as a favourite, what goes in it, how to make it and any notes.
export default function SavedRecipeScreen() {
  const styles = useStyles();
  const Color = useLegacyColors();
  const { id } = useLocalSearchParams<{ id: string }>();
  const { data: recipes, isLoading } = useRecipes();
  const recipe = recipes?.find((r) => r.id === id);

  return (
    <SafeAreaView style={styles.safe} edges={["top"]}>
      <ScreenHeader title="Recipe" />
      {recipe ? (
        <RecipeBody recipe={recipe} />
      ) : isLoading ? (
        <ActivityIndicator color={Color.gold} />
      ) : (
        <Text style={[styles.muted, { textAlign: "center" }]}>That recipe isn&apos;t saved any more.</Text>
      )}
    </SafeAreaView>
  );
}

function RecipeBody({ recipe }: { recipe: Recipe }) {
  const styles = useStyles();
  const router = useRouter();
  const remove = useDeleteRecipe();
  const update = useUpdateRecipe();
  const guide = useMealGuide();
  const log = useCreateFoodEntry();
  const addFavorite = useAddFoodFavorite();
  const { data: favorites } = useFoodFavorites();
  const [meal, setMeal] = useState<MealType>(mealForNow);
  const [logged, setLogged] = useState(false);
  const prep = recipe.prepMinutes;
  const cook = recipe.cookMinutes;
  const n = recipe.nutrition;
  const isFavorite = !!favorites?.some((f) => f.name === recipe.title);
  const working = guide.isPending || update.isPending;

  // Fills in whatever this recipe is missing (steps, times, macros) without replacing anything it already has.
  async function fillIn() {
    tapFeedback();
    try {
      const made = await guide.mutateAsync({
        title: recipe.title,
        description: recipe.notes ?? "",
        ingredients: recipe.ingredients.map((i) => i.displayText),
        addition: null,
      });
      await update.mutateAsync({
        id: recipe.id,
        ...(recipe.steps?.length ? {} : { steps: made.steps }),
        ...(recipe.prepMinutes == null && made.prepMinutes != null ? { prepMinutes: made.prepMinutes } : {}),
        ...(recipe.cookMinutes == null && made.cookMinutes != null ? { cookMinutes: made.cookMinutes } : {}),
        ...(!recipe.nutrition && made.nutrition ? { nutrition: made.nutrition } : {}),
      });
    } catch (e) {
      Alert.alert("Couldn't work that out", e instanceof Error ? e.message : "Try again.");
    }
  }

  const fail = (title: string) => (e: unknown) => Alert.alert(title, e instanceof Error ? e.message : "Try again.");

  function logToday() {
    if (!n) return;
    successFeedback();
    log.mutate({ date: todayDateString(), mealType: meal, name: recipe.title, ...n }, { onSuccess: () => setLogged(true), onError: fail("Couldn't log it") });
  }

  function favourite() {
    if (!n) return;
    successFeedback();
    addFavorite.mutate({ mealType: meal, name: recipe.title, ...n, servingLabel: "1 serving" }, { onError: fail("Couldn't add it") });
  }

  function confirmDelete() {
    warningFeedback();
    Alert.alert("Delete recipe?", `"${recipe.title}" will be deleted.`, [
      { text: "Cancel", style: "cancel" },
      { text: "Delete", style: "destructive", onPress: () => remove.mutate(recipe.id, { onSuccess: () => router.back() }) },
    ]);
  }

  return (
    <ScrollView contentContainerStyle={styles.body}>
      <Text style={styles.title}>{recipe.title}</Text>
      {prep != null || cook != null ? (
        <Text style={styles.strong}>
          About {(prep ?? 0) + (cook ?? 0)} min · prep {prep ?? 0}, cook {cook ?? 0}
        </Text>
      ) : null}

      {n ? (
        <>
          <View style={styles.macroRow}>
            {[
              [String(n.calories), "kcal"],
              [`${n.proteinG}g`, "protein"],
              [`${n.carbsG}g`, "carbs"],
              [`${n.fatG}g`, "fat"],
            ].map(([value, label]) => (
              <View key={label}>
                <Text style={styles.macroValue}>{value}</Text>
                <Text style={styles.muted}>{label}</Text>
              </View>
            ))}
          </View>
          <ChipRow single options={MEAL_TYPE_OPTIONS} selected={[meal]} onChange={(next) => next[0] && setMeal(next[0] as MealType)} />
          <Button title={logged ? "Logged for today" : "Log it for today"} onPress={logToday} loading={log.isPending} disabled={logged} />
          <Button
            title={isFavorite ? "In your favourites" : "Add to favourites"}
            variant="secondary"
            onPress={favourite}
            loading={addFavorite.isPending}
            disabled={isFavorite}
          />
        </>
      ) : (
        <Button title="Work out calories and macros" variant="secondary" onPress={fillIn} loading={working} />
      )}

      <SectionLabel>Ingredients</SectionLabel>
      <View style={styles.card}>
        {recipe.ingredients.map((i, idx) => (
          <Text key={idx} style={styles.line}>
            {i.displayText}
          </Text>
        ))}
      </View>
      <AddToLists items={recipe.ingredients.map((i) => ({ ...i, sourceRecipeId: recipe.id }))} />

      <SectionLabel>How to make it</SectionLabel>
      {recipe.steps?.length ? (
        <View style={styles.card}>
          {recipe.steps.map((step, idx) => (
            <Text key={idx} style={styles.line}>
              {idx + 1}. {step}
            </Text>
          ))}
        </View>
      ) : (
        <Button title="Show me how to make it" onPress={fillIn} loading={working} />
      )}

      {recipe.notes ? (
        <>
          <SectionLabel>Notes</SectionLabel>
          <Text style={styles.muted}>{recipe.notes}</Text>
        </>
      ) : null}

      <Button title="Edit recipe" variant="secondary" onPress={() => router.push({ pathname: "/edit-recipe", params: { id: recipe.id } } as never)} />
      <Button title="Delete recipe" variant="secondary" onPress={confirmDelete} loading={remove.isPending} />
    </ScrollView>
  );
}

const useStyles = makeLegacyStyles((Color) =>
  StyleSheet.create({
    safe: { flex: 1, backgroundColor: Color.bg0 },
    body: { paddingHorizontal: Spacing.lg, paddingBottom: Spacing.xxl, gap: Spacing.sm },
    title: { fontSize: 20, fontWeight: "700", color: Color.textPrimary },
    strong: { fontSize: 15, fontWeight: "600", color: Color.textPrimary },
    muted: { fontSize: 14, color: Color.textMuted, lineHeight: 20 },
    macroRow: { flexDirection: "row", gap: Spacing.lg },
    macroValue: { fontSize: 18, fontWeight: "700", color: Color.textPrimary },
    card: { backgroundColor: Color.surface1, borderRadius: Radius.md, padding: Spacing.md, gap: Spacing.sm },
    line: { fontSize: 15, color: Color.textSecondary, lineHeight: 21 },
  })
);
