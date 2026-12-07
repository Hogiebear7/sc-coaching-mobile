import { launchCameraAsync, launchImageLibraryAsync } from "expo-image-picker";
import { manipulateAsync, SaveFormat } from "expo-image-manipulator";
import { useLocalSearchParams, useRouter } from "expo-router";
import { useMemo, useState } from "react";
import { ActivityIndicator, Alert, ScrollView, StyleSheet, Text, View } from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";

import { RecipePhoto } from "@/components/dishes/RecipePhoto";
import { ChipRow, ScreenHeader, SectionLabel, TagPills } from "@/components/dishes/parts";
import { Button } from "@/components/ui/Button";
import { Stepper } from "@/components/ui/Stepper";
import { Radius, Spacing } from "@/constants/theme";
import { localDayKey } from "@/lib/day-key";
import { allTagValues, ingredientLine, ingredientTotals, perServing, roundTo, scaledGrams, tagLabel, type DishIngredient, type DishTags, EMPTY_TAGS, type Nutrition100g } from "@/lib/dishes";
import { hasAccess } from "@/lib/member-access";
import {
  useAddSharedListItems,
  useDeleteDish,
  useDishes,
  useReportRecipe,
  useRestoreDish,
  useSaveSharedRecipe,
  useSetDishPhoto,
  useSharedLists,
  useSharedRecipes,
  useShareDish,
  useUnshareRecipe,
} from "@/lib/queries/dishes";
import { MEAL_TYPE_OPTIONS, useCreateFoodEntry, type MealType } from "@/lib/queries/nutrition-diary";
import { useMemberAccess } from "@/lib/queries/profile";
import { useAddShoppingListItems } from "@/lib/queries/shopping-list";
import { makeLegacyStyles } from "@/lib/theme";

// One recipe screen for all three things you can open: a dish of your own (kind=dish), a recipe another member shared (kind=shared), and a
// "just for today" version of an edit that was never saved (kind=draft). The serving scaler changes the amounts and what you log, never the saved dish.

interface View_ {
  title: string;
  servings: number;
  ingredients: { id: string; name: string; grams: number; nutrition100g: Nutrition100g }[];
  steps: string[];
  totalMinutes: number | null;
  notes: string | null;
  tags: DishTags;
}

export default function RecipeViewScreen() {
  const styles = useStyles();
  const router = useRouter();
  const params = useLocalSearchParams<{ kind: string; id?: string; draft?: string }>();
  const kind = params.kind;
  const access = useMemberAccess();
  const canShare = hasAccess(access, "communityGroups");
  const { data: dishes, isLoading: dishesLoading } = useDishes();
  const { data: shared, isLoading: sharedLoading } = useSharedRecipes();
  const { data: lists } = useSharedLists();

  const dish = kind === "dish" ? dishes?.find((d) => d.id === params.id) : undefined;
  const recipe = kind === "shared" ? shared?.find((r) => r.id === params.id) : undefined;

  const view: View_ | null = useMemo(() => {
    if (kind === "draft" && params.draft) {
      try {
        const d = JSON.parse(params.draft) as { name: string; servings: number; ingredients: { name: string; grams: number; nutrition100g: Nutrition100g }[] };
        return { title: d.name, servings: d.servings, ingredients: d.ingredients.map((i, n) => ({ id: String(n), ...i })), steps: [], totalMinutes: null, notes: null, tags: EMPTY_TAGS };
      } catch {
        return null;
      }
    }
    if (dish) return { title: dish.name, servings: dish.servings, ingredients: dish.ingredients, steps: dish.steps, totalMinutes: dish.totalMinutes, notes: dish.notes, tags: dish.tags };
    if (recipe) return { title: recipe.title, servings: recipe.servings, ingredients: recipe.ingredients, steps: recipe.steps, totalMinutes: recipe.totalMinutes, notes: recipe.notes, tags: recipe.tags };
    return null;
  }, [kind, params.draft, dish, recipe]);

  const [cooking, setCooking] = useState<number | null>(null); // servings being cooked; null = as written
  const [eaten, setEaten] = useState(1); // servings I am logging
  const [meal, setMeal] = useState<MealType>("lunch");
  const [targetList, setTargetList] = useState<string[]>([]); // [] = my own list

  const logEntry = useCreateFoodEntry();
  const addPersonal = useAddShoppingListItems();
  const saveShared = useSaveSharedRecipe();
  const report = useReportRecipe();
  const share = useShareDish();
  const unshare = useUnshareRecipe();
  const restore = useRestoreDish();
  const del = useDeleteDish();
  const setPhoto = useSetDishPhoto();
  const addToShared = useAddSharedListItems(targetList[0] ?? "");

  if (!view) {
    return (
      <SafeAreaView style={styles.safe} edges={["top"]}>
        <ScreenHeader title="Recipe" />
        {dishesLoading || sharedLoading ? <ActivityIndicator style={{ marginTop: Spacing.xl }} /> : <Text style={[styles.muted, styles.pad]}>We could not find this recipe. It may have been removed.</Text>}
      </SafeAreaView>
    );
  }

  const cookFor = cooking ?? view.servings;
  const items: DishIngredient[] = view.ingredients.map((i) => ({ id: i.id, name: i.name, foodId: null, grams: scaledGrams(i.grams, view.servings, cookFor), nutrition100g: i.nutrition100g }));
  const whole = ingredientTotals(view.ingredients);
  const each = perServing(whole, view.servings);

  function logIt() {
    logEntry.mutate(
      {
        date: localDayKey(),
        mealType: meal,
        name: eaten === 1 ? view!.title : `${view!.title} × ${eaten}`,
        calories: Math.round(each.calories * eaten),
        proteinG: roundTo(each.proteinG * eaten, 1),
        carbsG: roundTo(each.carbsG * eaten, 1),
        fatG: roundTo(each.fatG * eaten, 1),
      },
      {
        onSuccess: () => Alert.alert("Logged", `${view!.title} added to ${meal}.`),
        onError: (e) => Alert.alert("Couldn't log it", e instanceof Error ? e.message : "Try again."),
      }
    );
  }

  function addAll() {
    const lines = items.map((i) => ingredientLine(i.name, i.grams));
    const done = () => Alert.alert("Added", "All the ingredients are on your shopping list.");
    const fail = (e: unknown) => Alert.alert("Couldn't add", e instanceof Error ? e.message : "Try again.");
    if (targetList[0]) addToShared.mutate(lines, { onSuccess: done, onError: fail });
    else addPersonal.mutate(lines.map((displayText) => ({ displayText })), { onSuccess: done, onError: fail });
  }

  async function pickPhoto(source: "camera" | "library") {
    if (!dish) return;
    try {
      const result = source === "camera" ? await launchCameraAsync({ quality: 0.9, mediaTypes: ["images"], exif: false }) : await launchImageLibraryAsync({ quality: 0.9, mediaTypes: ["images"], exif: false });
      if (result.canceled || !result.assets?.[0]) return;
      // Resized and compressed so the picture is small enough to store and quick to load.
      const resized = await manipulateAsync(result.assets[0].uri, [{ resize: { width: 1024 } }], { compress: 0.7, format: SaveFormat.JPEG, base64: true });
      if (!resized.base64) throw new Error("Could not read the photo.");
      setPhoto.mutate({ id: dish.id, image: `data:image/jpeg;base64,${resized.base64}` }, { onError: (e) => Alert.alert("Couldn't add the photo", e instanceof Error ? e.message : "Try again.") });
    } catch (e) {
      Alert.alert("Couldn't add the photo", e instanceof Error ? e.message : "Try again.");
    }
  }

  function photoChoices() {
    Alert.alert("Recipe photo", "Use a photo you took yourself.", [
      { text: "Take a photo", onPress: () => pickPhoto("camera") },
      { text: "Choose from my photos", onPress: () => pickPhoto("library") },
      ...(dish?.hasPhoto ? [{ text: "Remove photo", style: "destructive" as const, onPress: () => dish && setPhoto.mutate({ id: dish.id, image: null }) }] : []),
      { text: "Cancel", style: "cancel" as const },
    ]);
  }

  function confirmDelete() {
    if (!dish) return;
    Alert.alert("Delete this dish?", "Recipes you already shared stay shared until you unshare them.", [
      { text: "Cancel", style: "cancel" },
      { text: "Delete", style: "destructive", onPress: () => del.mutate(dish.id, { onSuccess: () => router.back() }) },
    ]);
  }

  function shareIt() {
    if (!dish) return;
    share.mutate({ dishId: dish.id }, { onSuccess: (r) => Alert.alert("Shared", r.message), onError: (e) => Alert.alert("Couldn't share", e instanceof Error ? e.message : "Try again.") });
  }

  function reportIt() {
    if (!recipe) return;
    Alert.alert("Report this recipe?", "We will take a look. Reports go to the team, not to the member.", [
      { text: "Cancel", style: "cancel" },
      { text: "Report", style: "destructive", onPress: () => report.mutate({ id: recipe.id }, { onSuccess: (r) => Alert.alert("Thanks", r.message) }) },
    ]);
  }

  return (
    <SafeAreaView style={styles.safe} edges={["top"]}>
      <ScreenHeader title="Recipe" />
      <ScrollView contentContainerStyle={styles.body}>
        {dish?.hasPhoto ? <RecipePhoto kind="dish" id={dish.id} version={dish.updatedAt} /> : null}
        {recipe?.hasPhoto ? <RecipePhoto kind="shared" id={recipe.id} version={recipe.createdAt} /> : null}
        <Text style={styles.h1}>{view.title}</Text>
        {recipe ? (
          <Text style={styles.muted}>
            By {recipe.authorName}
            {recipe.groupName ? ` · in ${recipe.groupName}` : ""}
          </Text>
        ) : null}
        <Text style={styles.muted}>
          {view.totalMinutes ? `${view.totalMinutes} min · ` : ""}
          {roundTo(each.calories)} kcal per serving · P {roundTo(each.proteinG)} · C {roundTo(each.carbsG)} · F {roundTo(each.fatG)}
        </Text>
        <TagPills values={allTagValues(view.tags).map(tagLabel)} />

        <SectionLabel>Ingredients</SectionLabel>
        <Stepper label="Cooking for (servings)" value={cookFor} onChange={setCooking} min={0.25} max={100} step={0.25} />
        {items.map((i) => (
          <View key={i.id} style={styles.line}>
            <Text style={styles.lineName}>{i.name}</Text>
            <Text style={styles.muted}>{roundTo(i.grams)} g</Text>
          </View>
        ))}
        <Button title="Add all to shopping list" variant="secondary" onPress={addAll} loading={addPersonal.isPending || addToShared.isPending} />
        {lists && lists.length > 0 ? (
          <>
            <Text style={styles.muted}>Add to:</Text>
            <ChipRow options={[{ value: "", label: "My list" }, ...lists.map((l) => ({ value: l.id, label: l.name }))].filter((o) => o.value)} selected={targetList} onChange={setTargetList} single />
            <Text style={styles.muted}>{targetList[0] ? "Going to the shared list you picked." : "Going to your own list. Pick a shared list to send it there instead."}</Text>
          </>
        ) : null}

        {view.steps.length > 0 ? (
          <>
            <SectionLabel>Method</SectionLabel>
            {view.steps.map((s, n) => (
              <View key={n} style={styles.step}>
                <Text style={styles.stepNo}>{n + 1}</Text>
                <Text style={styles.stepText}>{s}</Text>
              </View>
            ))}
          </>
        ) : null}
        {view.notes ? <Text style={[styles.muted, { marginTop: Spacing.md }]}>{view.notes}</Text> : null}

        <SectionLabel>Log this</SectionLabel>
        <ChipRow options={MEAL_TYPE_OPTIONS} selected={[meal]} onChange={(v) => v[0] && setMeal(v[v.length - 1] as MealType)} single={false} />
        <Stepper label="Servings eaten" value={eaten} onChange={setEaten} min={0.25} max={20} step={0.25} />
        <Text style={styles.muted}>{roundTo(each.calories * eaten)} kcal</Text>
        <Button title="Log this" onPress={logIt} loading={logEntry.isPending} />

        <View style={styles.actions}>
          {dish ? (
            <>
              <Button title={dish.hasPhoto ? "Change photo" : "Add a photo"} variant="secondary" onPress={photoChoices} loading={setPhoto.isPending} />
              <Button title="Edit" variant="secondary" onPress={() => router.push({ pathname: "/dish-edit", params: { id: dish.id } } as never)} />
              {dish.hasPrevious ? <Button title="Undo my last update" variant="secondary" onPress={() => restore.mutate(dish.id)} loading={restore.isPending} /> : null}
              {canShare ? <Button title="Share with my community" variant="secondary" onPress={shareIt} loading={share.isPending} /> : <Text style={styles.muted}>Sharing recipes is part of the App plan.</Text>}
              <Button title="Delete dish" variant="secondary" onPress={confirmDelete} />
            </>
          ) : null}
          {recipe ? (
            <>
              <Button title="Save to my dishes" onPress={() => saveShared.mutate(recipe.id, { onSuccess: (r) => Alert.alert("Saved", r.message), onError: (e) => Alert.alert("Couldn't save", e instanceof Error ? e.message : "Try again.") })} loading={saveShared.isPending} />
              {recipe.mine ? (
                <Button title="Stop sharing" variant="secondary" onPress={() => unshare.mutate(recipe.id, { onSuccess: () => router.back() })} />
              ) : (
                <Button title="Report this recipe" variant="secondary" onPress={reportIt} />
              )}
            </>
          ) : null}
        </View>

        {recipe ? (
          <Text style={[styles.muted, { marginTop: Spacing.lg }]}>
            Made by a member. Nutrition is not checked. Only share recipes and photos you made yourself; do not copy a published recipe or pictures by other people.
          </Text>
        ) : null}
      </ScrollView>
    </SafeAreaView>
  );
}

const useStyles = makeLegacyStyles((Color) =>
  StyleSheet.create({
    safe: { flex: 1, backgroundColor: Color.bg0 },
    pad: { padding: Spacing.lg },
    body: { paddingHorizontal: Spacing.lg, paddingBottom: 80, gap: Spacing.sm },
    h1: { fontSize: 26, fontWeight: "700", color: Color.textPrimary },
    muted: { fontSize: 13, color: Color.textMuted, lineHeight: 18 },
    line: { flexDirection: "row", justifyContent: "space-between", paddingVertical: 8, borderBottomWidth: 1, borderBottomColor: Color.borderSubtle },
    lineName: { flex: 1, fontSize: 15, color: Color.textPrimary },
    step: { flexDirection: "row", gap: 12, backgroundColor: Color.surface1, borderRadius: Radius.md, padding: Spacing.md },
    stepNo: { fontSize: 15, fontWeight: "700", color: Color.gold, width: 18 },
    stepText: { flex: 1, fontSize: 15, color: Color.textPrimary, lineHeight: 21 },
    actions: { gap: Spacing.sm, marginTop: Spacing.xl },
  })
);
