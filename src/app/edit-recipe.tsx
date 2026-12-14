import { Ionicons } from "@expo/vector-icons";
import { useLocalSearchParams, useRouter } from "expo-router";
import { useState } from "react";
import { ActivityIndicator, Pressable, StyleSheet, Text, TextInput, View } from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";

import { ScreenHeader, SectionLabel } from "@/components/dishes/parts";
import { Button } from "@/components/ui/Button";
import { KeyboardAwareScroll } from "@/components/ui/KeyboardAwareScroll";
import { TextField } from "@/components/ui/TextField";
import { Radius, Spacing } from "@/constants/theme";
import { parseIngredientText } from "@/lib/ingredient-text";
import { useRecipes, useUpdateRecipe, type Recipe } from "@/lib/queries/recipes";
import { makeLegacyStyles, useLegacyColors } from "@/lib/theme";

const MAX_STEPS = 20;
const MACROS = [
  { key: "calories", label: "Calories" },
  { key: "proteinG", label: "Protein (g)" },
  { key: "carbsG", label: "Carbs (g)" },
  { key: "fatG", label: "Fat (g)" },
] as const;

// Make a saved recipe your own: name, ingredients, steps, times, macros and notes.
export default function EditRecipeScreen() {
  const styles = useStyles();
  const Color = useLegacyColors();
  const { id } = useLocalSearchParams<{ id: string }>();
  const { data: recipes, isLoading } = useRecipes();
  const recipe = recipes?.find((r) => r.id === id);

  return (
    <SafeAreaView style={styles.safe} edges={["top"]}>
      <ScreenHeader title="Edit recipe" />
      {recipe ? <EditForm recipe={recipe} /> : isLoading ? <ActivityIndicator color={Color.gold} /> : <Text style={styles.muted}>That recipe isn&apos;t saved any more.</Text>}
    </SafeAreaView>
  );
}

/** "" is "not set", anything else must be a whole number of zero or more; NaN marks a bad entry. */
function readNumber(text: string): number | null {
  if (!text.trim()) return null;
  const value = Number(text.trim().replace(",", "."));
  return Number.isFinite(value) && value >= 0 ? Math.round(value) : NaN;
}

function EditForm({ recipe }: { recipe: Recipe }) {
  const styles = useStyles();
  const Color = useLegacyColors();
  const router = useRouter();
  const update = useUpdateRecipe();
  const [title, setTitle] = useState(recipe.title);
  const [ingredients, setIngredients] = useState(recipe.ingredients.map((i) => i.displayText).join("\n"));
  const [steps, setSteps] = useState<string[]>(recipe.steps?.length ? recipe.steps : [""]);
  const [prep, setPrep] = useState(recipe.prepMinutes?.toString() ?? "");
  const [cook, setCook] = useState(recipe.cookMinutes?.toString() ?? "");
  const [macros, setMacros] = useState(() => Object.fromEntries(MACROS.map(({ key }) => [key, recipe.nutrition?.[key]?.toString() ?? ""])));
  const [notes, setNotes] = useState(recipe.notes ?? "");
  const [error, setError] = useState<string | null>(null);

  function save() {
    setError(null);
    const lines = ingredients.split("\n").map((l) => l.trim()).filter(Boolean);
    if (!title.trim()) return setError("Give the recipe a name.");
    if (lines.length === 0) return setError("Add at least one ingredient.");
    const times = [readNumber(prep), readNumber(cook)];
    const values = MACROS.map(({ key }) => readNumber(macros[key]));
    if ([...times, ...values].some((v) => Number.isNaN(v))) return setError("Times and macros must be zero or more.");
    const filled = values.filter((v) => v !== null).length;
    if (filled > 0 && filled < MACROS.length) return setError("Fill in all four of calories, protein, carbs and fat, or leave them all empty.");
    update.mutate(
      {
        id: recipe.id,
        title: title.trim(),
        ingredients: lines.map(parseIngredientText),
        steps: steps.map((s) => s.trim()).filter(Boolean),
        prepMinutes: times[0],
        cookMinutes: times[1],
        notes: notes.trim(),
        ...(filled ? { nutrition: { calories: values[0]!, proteinG: values[1]!, carbsG: values[2]!, fatG: values[3]! } } : {}),
      },
      { onSuccess: () => router.back(), onError: (e) => setError(e instanceof Error ? e.message : "Couldn't save that. Try again.") }
    );
  }

  return (
    <KeyboardAwareScroll contentContainerStyle={styles.body} keyboardShouldPersistTaps="handled">
      <TextField label="Name" value={title} onChangeText={setTitle} />
      <View style={styles.grid}>
        <View style={styles.cell}>
          <TextField label="Prep time (min)" value={prep} onChangeText={setPrep} keyboardType="number-pad" />
        </View>
        <View style={styles.cell}>
          <TextField label="Cooking time (min)" value={cook} onChangeText={setCook} keyboardType="number-pad" />
        </View>
      </View>

      <SectionLabel>Ingredients, one per line</SectionLabel>
      <TextInput value={ingredients} onChangeText={setIngredients} multiline style={styles.input} placeholderTextColor={Color.textFaint} accessibilityLabel="Ingredients" />

      <SectionLabel>Steps</SectionLabel>
      {steps.map((step, idx) => (
        <View key={idx} style={styles.stepRow}>
          <Text style={styles.stepNumber}>{idx + 1}.</Text>
          <TextInput
            value={step}
            onChangeText={(text) => setSteps((all) => all.map((s, i) => (i === idx ? text : s)))}
            multiline
            maxLength={400}
            placeholder="What happens in this step?"
            placeholderTextColor={Color.textFaint}
            style={[styles.input, { flex: 1 }]}
            accessibilityLabel={`Step ${idx + 1}`}
          />
          <Pressable onPress={() => setSteps((all) => all.filter((_, i) => i !== idx))} style={styles.icon} accessibilityRole="button" accessibilityLabel={`Remove step ${idx + 1}`}>
            <Ionicons name="close" size={20} color={Color.textFaint} />
          </Pressable>
        </View>
      ))}
      {steps.length < MAX_STEPS ? <Button title="Add a step" variant="secondary" onPress={() => setSteps((all) => [...all, ""])} /> : null}

      <SectionLabel>For one serving</SectionLabel>
      <View style={styles.grid}>
        {MACROS.map(({ key, label }) => (
          <View key={key} style={styles.cell}>
            <TextField label={label} value={macros[key]} onChangeText={(text) => setMacros((m) => ({ ...m, [key]: text }))} keyboardType="number-pad" />
          </View>
        ))}
      </View>

      <SectionLabel>Notes</SectionLabel>
      <TextInput value={notes} onChangeText={setNotes} multiline maxLength={500} style={styles.input} accessibilityLabel="Notes" />

      {error ? <Text style={styles.error}>{error}</Text> : null}
      <Button title="Save recipe" onPress={save} loading={update.isPending} />
    </KeyboardAwareScroll>
  );
}

const useStyles = makeLegacyStyles((Color) =>
  StyleSheet.create({
    safe: { flex: 1, backgroundColor: Color.bg0 },
    body: { paddingHorizontal: Spacing.lg, paddingBottom: Spacing.xxl, gap: Spacing.sm },
    grid: { flexDirection: "row", flexWrap: "wrap", justifyContent: "space-between" },
    cell: { width: "48%" },
    input: {
      backgroundColor: Color.surface2,
      borderRadius: Radius.md,
      paddingHorizontal: Spacing.md,
      paddingVertical: Spacing.sm,
      minHeight: 48,
      fontSize: 15,
      color: Color.textPrimary,
      textAlignVertical: "top",
    },
    stepRow: { flexDirection: "row", alignItems: "flex-start", gap: Spacing.xs },
    stepNumber: { fontSize: 15, color: Color.textMuted, paddingTop: Spacing.sm, width: 24 },
    icon: { width: 44, height: 44, alignItems: "center", justifyContent: "center" },
    muted: { fontSize: 14, color: Color.textMuted, textAlign: "center", padding: Spacing.lg },
    error: { fontSize: 13, color: Color.danger },
  })
);
