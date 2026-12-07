import { launchCameraAsync, launchImageLibraryAsync } from "expo-image-picker";
import { manipulateAsync, SaveFormat } from "expo-image-manipulator";
import { useLocalSearchParams, useRouter } from "expo-router";
import { useEffect, useMemo, useState } from "react";
import { Alert, Pressable, StyleSheet, Text, TextInput, View } from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";

import { ChipRow, ScreenHeader, SectionLabel } from "@/components/dishes/parts";
import { Button } from "@/components/ui/Button";
import { KeyboardAwareScroll } from "@/components/ui/KeyboardAwareScroll";
import { Stepper } from "@/components/ui/Stepper";
import { TextField } from "@/components/ui/TextField";
import { Radius, Spacing } from "@/constants/theme";
import { EMPTY_TAGS, TAG_GROUPS, ingredientFromAiItem, ingredientTotals, parseStepsText, perServing, roundTo, type DishTags, type Nutrition100g } from "@/lib/dishes";
import { useDishes, useSaveDish, type SaveMode } from "@/lib/queries/dishes";
import { hasAccess } from "@/lib/member-access";
import { useMemberAccess } from "@/lib/queries/profile";
import { useDescribeFoodText, useFoodSearch, usePhotoFoodScan, type FoodRecord, type IdentifiedFoodItem } from "@/lib/queries/food-catalog";
import { makeLegacyStyles, useLegacyColors } from "@/lib/theme";

// Build a dish from foods in the catalogue (search) or by typing the numbers yourself, so it works with no AI at all. Editing an existing dish asks what the
// change is for: update it (your new default, one undo kept), save it as a variant (original stays), or just use it for today (nothing is saved).

interface Row {
  key: string;
  name: string;
  foodId: string | null;
  grams: string;
  nutrition100g: Nutrition100g;
}

const num = (s: string): number => {
  const n = Number(s.replace(",", "."));
  return Number.isFinite(n) ? n : 0;
};

function fromFood(food: FoodRecord): Nutrition100g {
  const n = food.nutrition100g;
  const out: Nutrition100g = { calories: n.calories, proteinG: n.proteinG, carbsG: n.carbsG, fatG: n.fatG };
  if (n.fiberG !== null) out.fiberG = n.fiberG;
  if (n.sugarG !== null) out.sugarG = n.sugarG;
  if (n.sodiumMg !== null) out.sodiumMg = n.sodiumMg;
  if (n.saturatedFatG !== null) out.saturatedFatG = n.saturatedFatG;
  return out;
}

export default function DishEditScreen() {
  const styles = useStyles();
  const Color = useLegacyColors();
  const router = useRouter();
  const { id } = useLocalSearchParams<{ id?: string }>();
  const { data: dishes } = useDishes();
  const existing = dishes?.find((d) => d.id === id);
  const save = useSaveDish();
  const access = useMemberAccess();
  const canAi = hasAccess(access, "nutritionMoreTools");
  const describe = useDescribeFoodText();
  const photoScan = usePhotoFoodScan();
  const [aiText, setAiText] = useState("");
  const [aiNote, setAiNote] = useState<string | null>(null);

  const [loaded, setLoaded] = useState(false);
  const [name, setName] = useState("");
  const [servings, setServings] = useState(1);
  const [minutes, setMinutes] = useState("");
  const [notes, setNotes] = useState("");
  const [stepsText, setStepsText] = useState("");
  const [tags, setTags] = useState<DishTags>(EMPTY_TAGS);
  const [rows, setRows] = useState<Row[]>([]);

  const [query, setQuery] = useState("");
  const [debounced, setDebounced] = useState("");
  const [handName, setHandName] = useState("");
  const [handCal, setHandCal] = useState("");
  const [handP, setHandP] = useState("");
  const [handC, setHandC] = useState("");
  const [handF, setHandF] = useState("");
  const [handGrams, setHandGrams] = useState("");
  const [showHand, setShowHand] = useState(false);

  useEffect(() => {
    const t = setTimeout(() => setDebounced(query.trim()), 350);
    return () => clearTimeout(t);
  }, [query]);
  const { data: results } = useFoodSearch(debounced.length >= 2 ? debounced : "\u0000");

  useEffect(() => {
    if (!existing || loaded) return;
    // eslint-disable-next-line react-hooks/set-state-in-effect -- one-time fill of the form from the saved dish once it has loaded
    setLoaded(true);
    setName(existing.name);
    setServings(existing.servings);
    setMinutes(existing.totalMinutes ? String(existing.totalMinutes) : "");
    setNotes(existing.notes ?? "");
    setStepsText(existing.steps.join("\n"));
    setTags(existing.tags);
    setRows(existing.ingredients.map((i) => ({ key: i.id, name: i.name, foodId: i.foodId, grams: String(i.grams), nutrition100g: i.nutrition100g })));
  }, [existing, loaded]);

  const totals = useMemo(() => ingredientTotals(rows.map((r) => ({ grams: num(r.grams), nutrition100g: r.nutrition100g }))), [rows]);
  const each = perServing(totals, servings);

  const foodHits = useMemo(() => {
    if (!results || debounced.length < 2) return [];
    return [...results.history, ...results.custom, ...results.common, ...results.branded].slice(0, 8);
  }, [results, debounced]);

  function addFood(food: FoodRecord) {
    setRows((r) => [...r, { key: `${food.id}-${Date.now()}`, name: food.brandName ? `${food.brandName} ${food.name}` : food.name, foodId: food.id, grams: String(food.defaultServing.grams || 100), nutrition100g: fromFood(food) }]);
    setQuery("");
  }

  function addAiItems(items: IdentifiedFoodItem[]) {
    if (items.length === 0) {
      setAiNote("Nothing could be picked out. Try describing it differently, or add the foods yourself below.");
      return;
    }
    const mapped = items.map(ingredientFromAiItem);
    setRows((r) => [...r, ...mapped.map((m, n) => ({ key: `ai-${Date.now()}-${n}`, name: m.name, foodId: null, grams: String(m.grams), nutrition100g: m.nutrition100g }))]);
    const unsure = mapped.filter((m) => !m.amountKnown).length;
    setAiNote(
      `Added ${mapped.length} ingredient${mapped.length === 1 ? "" : "s"} as an estimate. ${unsure > 0 ? "Check the amounts in grams, we could not tell some of them. " : ""}Estimates can be wrong, so look them over before you save.`
    );
  }

  function runDescribe() {
    const t = aiText.trim();
    if (!t) return;
    setAiNote(null);
    describe.mutate({ descriptionText: t }, { onSuccess: (res) => { addAiItems(res.items); setAiText(""); }, onError: (e) => setAiNote(e instanceof Error ? e.message : "That did not work. Try again.") });
  }

  async function runPhoto(source: "camera" | "library") {
    setAiNote(null);
    try {
      const result = source === "camera" ? await launchCameraAsync({ quality: 0.9, mediaTypes: ["images"], exif: false }) : await launchImageLibraryAsync({ quality: 0.9, mediaTypes: ["images"], exif: false });
      if (result.canceled || !result.assets?.[0]) return;
      const resized = await manipulateAsync(result.assets[0].uri, [{ resize: { width: 1280 } }], { compress: 0.85, format: SaveFormat.JPEG, base64: true });
      if (!resized.base64) throw new Error("Could not read the photo.");
      photoScan.mutate(`data:image/jpeg;base64,${resized.base64}`, { onSuccess: (res) => addAiItems(res.items), onError: (e) => setAiNote(e instanceof Error ? e.message : "That did not work. Try again.") });
    } catch (e) {
      setAiNote(e instanceof Error ? e.message : "Could not open the photo.");
    }
  }

  function addByHand() {
    const g = num(handGrams);
    if (!handName.trim() || g <= 0) {
      Alert.alert("Add the food", "Give it a name and an amount in grams. The numbers below are per 100 g, as on the packet.");
      return;
    }
    setRows((r) => [...r, { key: `hand-${Date.now()}`, name: handName.trim(), foodId: null, grams: String(g), nutrition100g: { calories: num(handCal), proteinG: num(handP), carbsG: num(handC), fatG: num(handF) } }]);
    setHandName("");
    setHandCal("");
    setHandP("");
    setHandC("");
    setHandF("");
    setHandGrams("");
    setShowHand(false);
  }

  function body(mode?: SaveMode) {
    return {
      ...(existing ? { id: existing.id, mode } : {}),
      name: name.trim(),
      servings,
      ingredients: rows.map((r) => ({ name: r.name, foodId: r.foodId, grams: num(r.grams), nutrition100g: r.nutrition100g })),
      notes: notes.trim(),
      steps: parseStepsText(stepsText),
      totalMinutes: minutes.trim() ? Math.round(num(minutes)) : null,
      tags,
    };
  }

  function validate(): boolean {
    if (!name.trim()) {
      Alert.alert("Name your dish", "Give it a name so you can find it later.");
      return false;
    }
    if (rows.length === 0 || rows.some((r) => num(r.grams) <= 0)) {
      Alert.alert("Check the ingredients", "Add at least one ingredient, each with an amount in grams.");
      return false;
    }
    return true;
  }

  function submit(mode?: SaveMode) {
    if (!validate()) return;
    save.mutate(body(mode), {
      onSuccess: (res) => router.replace({ pathname: "/recipe-view", params: { kind: "dish", id: res.data.id } } as never),
      onError: (e) => Alert.alert("Couldn't save", e instanceof Error ? e.message : "Try again."),
    });
  }

  function justToday() {
    if (!validate()) return;
    // Nothing is saved: the recipe screen shows these amounts for logging only.
    router.replace({
      pathname: "/recipe-view",
      params: { kind: "draft", draft: JSON.stringify({ name: name.trim(), servings, ingredients: body().ingredients }) },
    } as never);
  }

  return (
    <SafeAreaView style={styles.safe} edges={["top"]}>
      <ScreenHeader title={existing ? "Edit dish" : "New dish"} />
      <KeyboardAwareScroll contentContainerStyle={styles.body}>
        <TextField label="Dish name" value={name} onChangeText={setName} placeholder="e.g. Chicken and rice bowl" />
        <Stepper label="Servings it makes" value={servings} onChange={setServings} min={0.25} max={100} step={0.25} />

        {canAi ? (
          <View style={styles.hand}>
            <SectionLabel>Fill it in with AI</SectionLabel>
            <TextField label="Describe the dish" value={aiText} onChangeText={setAiText} placeholder="e.g. 200 g chicken, a cup of rice and broccoli" multiline />
            <Button title="Work it out" variant="secondary" onPress={runDescribe} loading={describe.isPending} />
            <View style={{ flexDirection: "row", gap: Spacing.sm }}>
              <Button title="Take a photo" variant="secondary" onPress={() => runPhoto("camera")} loading={photoScan.isPending} style={{ flex: 1 }} />
              <Button title="Choose photo" variant="secondary" onPress={() => runPhoto("library")} loading={photoScan.isPending} style={{ flex: 1 }} />
            </View>
            {aiNote ? <Text style={styles.muted}>{aiNote}</Text> : null}
          </View>
        ) : null}

        <SectionLabel>Ingredients</SectionLabel>
        {rows.map((r) => (
          <View key={r.key} style={styles.rowCard}>
            <View style={{ flex: 1 }}>
              <Text style={styles.rowName} numberOfLines={2}>{r.name}</Text>
              <Text style={styles.muted}>{roundTo((r.nutrition100g.calories * num(r.grams)) / 100)} kcal</Text>
            </View>
            <TextInput
              value={r.grams}
              onChangeText={(v) => setRows((all) => all.map((x) => (x.key === r.key ? { ...x, grams: v } : x)))}
              keyboardType="decimal-pad"
              style={styles.gramsInput}
              accessibilityLabel={`Grams of ${r.name}`}
            />
            <Text style={styles.muted}>g</Text>
            <Pressable onPress={() => setRows((all) => all.filter((x) => x.key !== r.key))} hitSlop={8} accessibilityLabel={`Remove ${r.name}`}>
              <Text style={styles.remove}>Remove</Text>
            </Pressable>
          </View>
        ))}

        <TextField label="Search foods to add" value={query} onChangeText={setQuery} placeholder="Type a food, e.g. oats" />
        {foodHits.map((f) => (
          <Pressable key={f.id} onPress={() => addFood(f)} style={styles.hit} accessibilityRole="button">
            <Text style={styles.rowName} numberOfLines={1}>{f.brandName ? `${f.brandName} ${f.name}` : f.name}</Text>
            <Text style={styles.muted}>{Math.round(f.nutrition100g.calories)} kcal per 100 g</Text>
          </Pressable>
        ))}
        <Pressable onPress={() => setShowHand((v) => !v)} accessibilityRole="button">
          <Text style={styles.link}>{showHand ? "Hide" : "Can't find it? Type the numbers yourself"}</Text>
        </Pressable>
        {showHand ? (
          <View style={styles.hand}>
            <TextField label="Food name" value={handName} onChangeText={setHandName} />
            <TextField label="Amount used (g)" value={handGrams} onChangeText={setHandGrams} keyboardType="decimal-pad" />
            <Text style={styles.muted}>Nutrition per 100 g, as on the packet</Text>
            <TextField label="Calories" value={handCal} onChangeText={setHandCal} keyboardType="decimal-pad" />
            <TextField label="Protein (g)" value={handP} onChangeText={setHandP} keyboardType="decimal-pad" />
            <TextField label="Carbs (g)" value={handC} onChangeText={setHandC} keyboardType="decimal-pad" />
            <TextField label="Fat (g)" value={handF} onChangeText={setHandF} keyboardType="decimal-pad" />
            <Button title="Add to dish" variant="secondary" onPress={addByHand} />
          </View>
        ) : null}

        {rows.length > 0 ? (
          <View style={styles.totals}>
            <Text style={styles.rowName}>
              Per serving: {roundTo(each.calories)} kcal · P {roundTo(each.proteinG)} · C {roundTo(each.carbsG)} · F {roundTo(each.fatG)}
            </Text>
            <Text style={styles.muted}>Whole dish: {roundTo(totals.calories)} kcal</Text>
          </View>
        ) : null}

        <SectionLabel>Method (one step per line, optional)</SectionLabel>
        <TextInput value={stepsText} onChangeText={setStepsText} multiline style={styles.multi} placeholder="Mix the oats and milk…" placeholderTextColor={Color.textFaint} />
        <TextField label="Total time in minutes (optional)" value={minutes} onChangeText={setMinutes} keyboardType="number-pad" />
        <TextField label="Notes (optional)" value={notes} onChangeText={setNotes} multiline />

        {TAG_GROUPS.map((g) => (
          <View key={g.key}>
            <SectionLabel>{g.title}</SectionLabel>
            <ChipRow options={g.options} selected={tags[g.key]} onChange={(next) => setTags((t) => ({ ...t, [g.key]: next }))} />
          </View>
        ))}
        <Text style={styles.muted}>Dishes of 30 minutes or less are added to Quick & easy automatically.</Text>

        <View style={styles.actions}>
          {existing ? (
            <>
              <Button title="Update my dish" onPress={() => submit("update")} loading={save.isPending} />
              <Text style={styles.muted}>Your new version becomes the default. You can undo it once.</Text>
              <Button title="Save as a variant" variant="secondary" onPress={() => submit("variant")} loading={save.isPending} />
              <Text style={styles.muted}>Keeps your original as it is and saves this next to it.</Text>
              <Button title="Just for today" variant="secondary" onPress={justToday} />
              <Text style={styles.muted}>Use these amounts to log now, without saving anything.</Text>
            </>
          ) : (
            <Button title="Save dish" onPress={() => submit()} loading={save.isPending} />
          )}
        </View>
      </KeyboardAwareScroll>
    </SafeAreaView>
  );
}

const useStyles = makeLegacyStyles((Color) =>
  StyleSheet.create({
    safe: { flex: 1, backgroundColor: Color.bg0 },
    body: { paddingHorizontal: Spacing.lg, paddingBottom: 80, gap: Spacing.sm },
    muted: { fontSize: 13, color: Color.textMuted, lineHeight: 18 },
    link: { fontSize: 14, color: Color.gold, fontWeight: "600", paddingVertical: 6 },
    rowCard: { flexDirection: "row", alignItems: "center", gap: 8, backgroundColor: Color.surface1, borderRadius: Radius.md, padding: Spacing.md },
    rowName: { fontSize: 14, fontWeight: "600", color: Color.textPrimary },
    gramsInput: { width: 64, textAlign: "right", color: Color.textPrimary, backgroundColor: Color.surface2, borderRadius: Radius.sm, paddingHorizontal: 8, paddingVertical: 6, fontSize: 15 },
    remove: { fontSize: 12, color: Color.textFaint },
    hit: { backgroundColor: Color.surface1, borderRadius: Radius.md, padding: Spacing.md, gap: 2 },
    hand: { gap: Spacing.sm, backgroundColor: Color.surface1, borderRadius: Radius.md, padding: Spacing.md },
    totals: { backgroundColor: Color.surface1, borderRadius: Radius.md, padding: Spacing.md, gap: 4, marginTop: Spacing.sm },
    multi: { minHeight: 110, textAlignVertical: "top", backgroundColor: Color.surface1, color: Color.textPrimary, borderRadius: Radius.md, padding: Spacing.md, fontSize: 15 },
    actions: { gap: Spacing.sm, marginTop: Spacing.xl },
  })
);
