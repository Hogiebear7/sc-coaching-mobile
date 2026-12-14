import { Ionicons } from "@expo/vector-icons";
import { useLocalSearchParams, useRouter } from "expo-router";
import { useState } from "react";
import { ActivityIndicator, Pressable, StyleSheet, Text, TextInput, View } from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";

import { ChipRow, ScreenHeader, SectionLabel } from "@/components/dishes/parts";
import { Button } from "@/components/ui/Button";
import { KeyboardAwareScroll } from "@/components/ui/KeyboardAwareScroll";
import { TextField } from "@/components/ui/TextField";
import { Radius, Spacing } from "@/constants/theme";
import { successFeedback } from "@/lib/haptics";
import { parseIngredientText } from "@/lib/ingredient-text";
import { useMealGuide } from "@/lib/queries/meal-suggest";
import { MEAL_TYPE_OPTIONS, useCreateFoodEntry, type MealType } from "@/lib/queries/nutrition-diary";
import { useRecipes, useUpdateRecipe, type Recipe } from "@/lib/queries/recipes";
import { makeLegacyStyles, useLegacyColors } from "@/lib/theme";
import { todayDateString } from "@/lib/workout-formatters";

const MAX_STEPS = 20;
const MACROS = [
  { key: "calories", label: "Calories" },
  { key: "proteinG", label: "Protein (g)" },
  { key: "carbsG", label: "Carbs (g)" },
  { key: "fatG", label: "Fat (g)" },
] as const;

// Make a saved recipe your own: name, ingredients, steps, times, macros and notes. Save it for good, or just log today's version.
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
  const guide = useMealGuide();
  const log = useCreateFoodEntry();
  const [meal, setMeal] = useState<MealType>(() => {
    const hour = new Date().getHours();
    return hour < 11 ? "breakfast" : hour < 15 ? "lunch" : hour < 21 ? "dinner" : "snack";
  });

  const asLines = (text: string) => text.split("\n").map((l) => l.trim()).filter(Boolean);
  const ingredientsChanged = asLines(ingredients).join("\n") !== recipe.ingredients.map((i) => i.displayText.trim()).join("\n");
  // Numbers the member typed themselves are always kept; otherwise changed ingredients mean a new estimate.
  const macrosTyped = MACROS.some(({ key }) => macros[key] !== (recipe.nutrition?.[key]?.toString() ?? ""));
  const willEstimate = ingredientsChanged && !macrosTyped;

  // The steps as they were before a rewrite, so it can be undone, and the macros estimate that came with it.
  const [before, setBefore] = useState<{ steps: string[]; prep: string; cook: string } | null>(null);
  const [rewritten, setRewritten] = useState<{ ingredients: string; nutrition: NonNullable<Recipe["nutrition"]> } | null>(null);

  // New steps and times written for the ingredients as they are now. Nothing is saved until the member saves.
  async function rewriteSteps() {
    setError(null);
    const lines = asLines(ingredients);
    if (!title.trim() || lines.length === 0) return setError("Add a name and at least one ingredient first.");
    try {
      const made = await guide.mutateAsync({ title: title.trim(), description: notes.trim(), ingredients: lines, addition: null });
      setBefore((b) => b ?? { steps, prep, cook });
      setSteps(made.steps.slice(0, MAX_STEPS));
      if (made.prepMinutes != null) setPrep(String(made.prepMinutes));
      if (made.cookMinutes != null) setCook(String(made.cookMinutes));
      setRewritten(made.nutrition ? { ingredients: lines.join("\n"), nutrition: made.nutrition } : null);
    } catch (e) {
      setError(e instanceof Error ? e.message : "Couldn't rewrite the steps. Try again.");
    }
  }

  function undoRewrite() {
    if (!before) return;
    setSteps(before.steps);
    setPrep(before.prep);
    setCook(before.cook);
    setBefore(null);
  }

  /** Everything checked and read, with the macros re-estimated when needed. Null (with a message shown) when something is wrong. */
  async function prepare(needMacros: boolean) {
    setError(null);
    const lines = asLines(ingredients);
    const stop = (message: string) => {
      setError(message);
      return null;
    };
    if (!title.trim()) return stop("Give the recipe a name.");
    if (lines.length === 0) return stop("Add at least one ingredient.");
    const times = [readNumber(prep), readNumber(cook)];
    const values = MACROS.map(({ key }) => readNumber(macros[key]));
    if ([...times, ...values].some((v) => Number.isNaN(v))) return stop("Times and macros must be zero or more.");
    const filled = values.filter((v) => v !== null).length;
    if (filled > 0 && filled < MACROS.length) return stop("Fill in all four of calories, protein, carbs and fat, or leave them all empty.");

    let nutrition = filled ? { calories: values[0]!, proteinG: values[1]!, carbsG: values[2]!, fatG: values[3]! } : null;
    if ((willEstimate || (needMacros && !nutrition)) && rewritten?.ingredients === lines.join("\n")) {
      nutrition = rewritten.nutrition; // already estimated with the rewrite, so no second AI request
    } else if (willEstimate || (needMacros && !nutrition)) {
      try {
        const made = await guide.mutateAsync({ title: title.trim(), description: notes.trim(), ingredients: lines, addition: null });
        if (!made.nutrition) return stop("Couldn't estimate the macros. Type them in below instead.");
        nutrition = made.nutrition;
      } catch (e) {
        return stop(e instanceof Error ? e.message : "Couldn't estimate the macros. Type them in below instead.");
      }
    }
    return { lines, times, nutrition };
  }

  const fail = (e: unknown) => setError(e instanceof Error ? e.message : "Couldn't save that. Try again.");

  async function save() {
    const ready = await prepare(false);
    if (!ready) return;
    update.mutate(
      {
        id: recipe.id,
        title: title.trim(),
        ingredients: ready.lines.map(parseIngredientText),
        steps: steps.map((s) => s.trim()).filter(Boolean),
        prepMinutes: ready.times[0],
        cookMinutes: ready.times[1],
        notes: notes.trim(),
        ...(ready.nutrition ? { nutrition: ready.nutrition } : {}),
      },
      { onSuccess: () => router.back(), onError: fail }
    );
  }

  // Today's version goes in the diary; the saved recipe is left exactly as it was.
  async function logOnly() {
    const ready = await prepare(true);
    if (!ready?.nutrition) return;
    successFeedback();
    log.mutate({ date: todayDateString(), mealType: meal, name: title.trim(), ...ready.nutrition }, { onSuccess: () => router.back(), onError: fail });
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
      <Button title="Rewrite steps with my ingredients" variant="secondary" onPress={rewriteSteps} loading={guide.isPending} disabled={update.isPending || log.isPending} />
      {error ? <Text style={styles.error}>{error}</Text> : null}
      {before ? (
        <>
          <Text style={styles.hint}>New steps and times are in. Check them, then save. Nothing has been saved yet.</Text>
          <Button title="Undo: bring my steps back" variant="secondary" onPress={undoRewrite} />
        </>
      ) : null}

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

      {willEstimate ? <Text style={styles.hint}>You changed the ingredients, so calories and macros will be estimated again when you save or log.</Text> : null}
      {error ? <Text style={styles.error}>{error}</Text> : null}
      <Button title="Save recipe for good" onPress={save} loading={update.isPending || guide.isPending} disabled={log.isPending} />
      <SectionLabel>Or, without changing the saved recipe</SectionLabel>
      <ChipRow single options={MEAL_TYPE_OPTIONS} selected={[meal]} onChange={(next) => next[0] && setMeal(next[0] as MealType)} />
      <Button title="Just for today: log it" variant="secondary" onPress={logOnly} loading={log.isPending || guide.isPending} disabled={update.isPending} />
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
    hint: { fontSize: 13, color: Color.textMuted, lineHeight: 18 },
  })
);
