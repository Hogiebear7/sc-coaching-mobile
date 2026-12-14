import { useLocalSearchParams, useRouter } from "expo-router";
import { useState } from "react";
import { ActivityIndicator, Alert, ScrollView, StyleSheet, Text, View } from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";

import { ScreenHeader, SectionLabel } from "@/components/dishes/parts";
import { Button } from "@/components/ui/Button";
import { Radius, Spacing } from "@/constants/theme";
import { successFeedback, tapFeedback, warningFeedback } from "@/lib/haptics";
import { useMealGuide } from "@/lib/queries/meal-suggest";
import { useDeleteRecipe, useRecipes, useUpdateRecipe, type Recipe } from "@/lib/queries/recipes";
import { useAddShoppingListItems } from "@/lib/queries/shopping-list";
import { makeLegacyStyles, useLegacyColors } from "@/lib/theme";

// One saved recipe: how long it takes, what goes in it, how to make it and any notes.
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
  const addItems = useAddShoppingListItems();
  const remove = useDeleteRecipe();
  const update = useUpdateRecipe();
  const guide = useMealGuide();
  const [added, setAdded] = useState(false);
  const prep = recipe.prepMinutes;
  const cook = recipe.cookMinutes;
  const n = recipe.nutrition;

  async function makeSteps() {
    tapFeedback();
    try {
      const made = await guide.mutateAsync({
        title: recipe.title,
        description: recipe.notes ?? "",
        ingredients: recipe.ingredients.map((i) => i.displayText),
        addition: null,
      });
      await update.mutateAsync({ id: recipe.id, steps: made.steps, prepMinutes: made.prepMinutes, cookMinutes: made.cookMinutes });
    } catch (e) {
      Alert.alert("Couldn't write the steps", e instanceof Error ? e.message : "Try again.");
    }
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
      {prep != null && cook != null ? (
        <Text style={styles.strong}>
          About {prep + cook} min · prep {prep}, cook {cook}
        </Text>
      ) : null}
      {n ? (
        <Text style={styles.muted}>
          About {n.calories} kcal · P {n.proteinG} · C {n.carbsG} · F {n.fatG}
        </Text>
      ) : null}

      <SectionLabel>Ingredients</SectionLabel>
      <View style={styles.card}>
        {recipe.ingredients.map((i, idx) => (
          <Text key={idx} style={styles.line}>
            {i.displayText}
          </Text>
        ))}
      </View>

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
        <Button title="Show me how to make it" onPress={makeSteps} loading={guide.isPending || update.isPending} />
      )}

      {recipe.notes ? (
        <>
          <SectionLabel>Notes</SectionLabel>
          <Text style={styles.muted}>{recipe.notes}</Text>
        </>
      ) : null}

      <Button
        title={added ? "Added to your shopping list" : "Add ingredients to shopping list"}
        variant="secondary"
        disabled={added}
        loading={addItems.isPending}
        onPress={() => {
          successFeedback();
          addItems.mutate(
            recipe.ingredients.map((i) => ({ ...i, sourceRecipeId: recipe.id })),
            { onSuccess: () => setAdded(true) }
          );
        }}
      />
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
    card: { backgroundColor: Color.surface1, borderRadius: Radius.md, padding: Spacing.md, gap: Spacing.sm },
    line: { fontSize: 15, color: Color.textSecondary, lineHeight: 21 },
  })
);
