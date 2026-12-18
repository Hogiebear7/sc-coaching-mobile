import { Ionicons } from "@expo/vector-icons";
import AsyncStorage from "@react-native-async-storage/async-storage";
import { useLocalSearchParams, useRouter } from "expo-router";
import { useEffect, useRef, useState } from "react";
import { ActivityIndicator, Alert, Image, Modal, Pressable, ScrollView, StyleSheet, Text, TextInput, View } from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";

import { Button } from "@/components/ui/Button";
import { Card } from "@/components/ui/Card";
import { KeyboardAwareScroll } from "@/components/ui/KeyboardAwareScroll";
import { Stepper } from "@/components/ui/Stepper";
import { TextField } from "@/components/ui/TextField";
import { Radius, Spacing } from "@/constants/theme";
import { ApiError } from "@/lib/api-client";
import { trackEvent } from "@/lib/analytics";
import { useAuth } from "@/lib/auth-context";
import { DaySoFarCard } from "@/components/nutrition/DaySoFarCard";
import { FoodIcon } from "@/components/nutrition/FoodIcon";
import {
  gramsForServing,
  nutritionForGrams,
  useFoodSearch,
  useReportMissingFood,
  type FoodDomain,
  type FoodRecord,
} from "@/lib/queries/food-catalog";
import { selectionFeedback, tapFeedback } from "@/lib/haptics";
import { hasAccess } from "@/lib/member-access";
import { useAddFoodFavorite, useFoodFavorites, useRemoveFoodFavorite, type FoodFavorite } from "@/lib/queries/food-favorites";
import { pickExtras, type NutrientExtras } from "@/lib/nutrient-extras";
import { MEAL_TYPE_OPTIONS, useCreateFoodEntry, useRecentFoods, type MealType } from "@/lib/queries/nutrition-diary";
import { useMemberAccess } from "@/lib/queries/profile";
import { todayDateString } from "@/lib/workout-formatters";
import { makeLegacyStyles, useLegacyColors } from "@/lib/theme";
import { SnowBox } from "@/components/season/SnowBox";

function defaultMealTypeForNow(): MealType {
  const hour = new Date().getHours();
  if (hour < 11) return "breakfast";
  if (hour < 15) return "lunch";
  if (hour < 21) return "dinner";
  return "snack";
}

const SEARCH_GROUPS: { key: keyof import("@/lib/queries/food-catalog").FoodSearchGroups; label: string }[] = [
  { key: "history", label: "History" },
  { key: "custom", label: "Custom" },
  { key: "common", label: "Common" },
  { key: "branded", label: "Branded" },
];

// A real product photo (Open Food Facts, branded domain only) beats an
// icon whenever we have one; every Common/Custom food, and any Branded
// food OFF has no photo for, falls back to a keyword-matched emoji tile —
// still colour and food-specific, just not a literal photo of the item.
function FoodResultThumb({ food }: { food: FoodRecord }) {
  const styles = useStyles();
  if (food.imageUrl) {
    return <Image source={{ uri: food.imageUrl }} style={styles.resultThumb} resizeMode="cover" />;
  }
  return (
    <View style={styles.resultIconTile}>
      <FoodIcon name={food.name} size={22} />
    </View>
  );
}

function FoodResultRow({ food, onPress }: { food: FoodRecord; onPress: () => void }) {
  const styles = useStyles();
  const Color = useLegacyColors();
  return (
    <Pressable onPress={onPress} style={({ pressed }) => [styles.resultRow, pressed && { opacity: 0.8 }]} accessibilityRole="button" accessibilityLabel={`Add ${food.name}`}>
      <FoodResultThumb food={food} />
      <View style={{ flex: 1 }}>
        <Text style={styles.resultName} numberOfLines={1}>
          {food.brandName ? `${food.brandName} — ${food.name}` : food.name}
        </Text>
        <Text style={styles.resultSub}>
          {Math.round(food.nutrition100g.calories)} kcal / 100g
          {food.domain === "branded" && !food.verified ? " · unverified" : ""}
        </Text>
      </View>
      <Ionicons name="add-circle" size={26} color={Color.textPrimary} />
    </Pressable>
  );
}

const PHOTO_CALLOUT_KEY_PREFIX = "log-food-photo-callout-seen-v1-";

// One-time, dismiss-and-forget — same mechanism as Community's
// discoverability notice (local AsyncStorage seen-flag, no context), just
// without a secondary action since there's no related settings screen to
// send someone to here.
function PhotoCallout({ visible, onDismiss }: { visible: boolean; onDismiss: () => void }) {
  const styles = useStyles();
  return (
    <Modal visible={visible} transparent animationType="fade" statusBarTranslucent onRequestClose={onDismiss}>
      <View style={styles.calloutBackdrop}>
        <SnowBox style={styles.calloutCard}>
          <Text style={styles.calloutBody}>Snap a photo — we&apos;ll work out what&apos;s on the plate.</Text>
          <Button title="Got it" onPress={onDismiss} style={{ marginTop: Spacing.md }} />
        </SnowBox>
      </View>
    </Modal>
  );
}

export default function LogFoodScreen() {
  const styles = useStyles();
  const Color = useLegacyColors();
  const router = useRouter();
  const { user } = useAuth();
  const access = useMemberAccess();
  const canSearch = hasAccess(access, "foodSearch");

  const [photoCalloutVisible, setPhotoCalloutVisible] = useState(false);
  const photoCalloutKey = user ? PHOTO_CALLOUT_KEY_PREFIX + user.id : null;
  useEffect(() => {
    if (!photoCalloutKey) return;
    let cancelled = false;
    AsyncStorage.getItem(photoCalloutKey)
      .then((seen) => {
        if (!cancelled && !seen) setPhotoCalloutVisible(true);
      })
      .catch(() => {});
    return () => {
      cancelled = true;
    };
  }, [photoCalloutKey]);
  function dismissPhotoCallout() {
    setPhotoCalloutVisible(false);
    if (photoCalloutKey) AsyncStorage.setItem(photoCalloutKey, "1").catch(() => {});
  }
  const { date: dateParam, mealType: mealTypeParam, foodJson, query: queryParam } = useLocalSearchParams<{ date?: string; mealType?: string; foodJson?: string; query?: string }>();
  const { data: recentFoods } = useRecentFoods();
  const { data: favorites } = useFoodFavorites();
  const addFavorite = useAddFoodFavorite();
  const removeFavorite = useRemoveFoodFavorite();
  const createEntry = useCreateFoodEntry();
  const reportMissing = useReportMissingFood();
  const [favoritePickerOpen, setFavoritePickerOpen] = useState(false);
  const [favoriteJustSaved, setFavoriteJustSaved] = useState(false);
  // Which shelf (if any) populated the review fields below — drives the
  // "From your favourites" / "From recent" confirmation banner so it's
  // obvious a tap actually did something, not just silently filled fields.
  const [appliedFrom, setAppliedFrom] = useState<"favorite" | "recent" | null>(null);
  const [favoritesBrowserOpen, setFavoritesBrowserOpen] = useState(false);
  const [favoritesSearch, setFavoritesSearch] = useState("");

  const date = dateParam ?? todayDateString();
  const [mealType, setMealType] = useState<MealType>((mealTypeParam as MealType) ?? defaultMealTypeForNow());
  // Browsing favourites is deliberately independent of the Meal tabs above
  // (which govern what gets logged) — a favourite saved under Lunch should
  // still be easy to find and apply while the Meal tabs are set to
  // Breakfast, so this filter only controls what's shown inside the
  // favourites panel, never the other way around. Seeded from the active
  // Meal tab purely as a convenient starting point.
  const [favoritesFilter, setFavoritesFilter] = useState<MealType>(mealType);

  // A Food Ideas chip arrives here as a plain name suggestion (no catalog
  // id/nutrition data to add directly), so it seeds the search box and
  // opens results immediately rather than logging anything on its own.
  const [query, setQuery] = useState(queryParam ?? "");
  const [debouncedQuery, setDebouncedQuery] = useState(queryParam ?? "");
  useEffect(() => {
    const t = setTimeout(() => setDebouncedQuery(query), 300);
    return () => clearTimeout(t);
  }, [query]);
  const trackedSearchRef = useRef(false);
  useEffect(() => {
    if (debouncedQuery.trim() && !trackedSearchRef.current) {
      trackedSearchRef.current = true;
      trackEvent("food_search_started");
    }
    if (!debouncedQuery.trim()) trackedSearchRef.current = false;
  }, [debouncedQuery]);
  const { data: searchGroups, isFetching: isSearching } = useFoodSearch(debouncedQuery);
  const [searchOpen, setSearchOpen] = useState(!!queryParam);

  const [selectedFood, setSelectedFood] = useState<{ food: FoodRecord; domain: FoodDomain } | null>(null);
  const [servingLabel, setServingLabel] = useState<string | null>(null);
  const [quantity, setQuantity] = useState(1);
  // A typed exact-grams override for a SINGLE serving — kept separate from
  // servingLabel/quantity rather than replacing them, since most catalog
  // items only ever have a "100g" serving (Open Food Facts rarely gives a
  // clean real package weight). This is the escape hatch for "I know the
  // real per-unit weight, the catalog doesn't." The quantity stepper still
  // multiplies on top of it — typing 50g then stepping to 1.5x gives 75g —
  // so it's a correction to the base weight, not a one-off total. Empty
  // string means no override. Switching serving chips clears it (a typed
  // weight for "1 slice" is meaningless once the chip says "1 cup"), but
  // the stepper deliberately does not.
  const [gramsOverride, setGramsOverride] = useState("");
  const overrideGramsValue = gramsOverride.trim() ? Number(gramsOverride) : null;
  const overrideGrams = overrideGramsValue !== null && Number.isFinite(overrideGramsValue) && overrideGramsValue > 0 ? overrideGramsValue : null;
  const [foundViaScan, setFoundViaScan] = useState(false);

  const [name, setName] = useState("");
  const [calories, setCalories] = useState("");
  const [proteinG, setProteinG] = useState("");
  const [carbsG, setCarbsG] = useState("");
  const [fatG, setFatG] = useState("");
  // Fibre, sugars, sodium and saturated fat for the food being logged: known from the catalog, a recent or a favourite, absent for a hand-typed food.
  const [extras, setExtras] = useState<NutrientExtras | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [justLogged, setJustLogged] = useState(false);
  // Manual entry (typed name + macros from scratch) is the lowest-frequency
  // path on this screen — search and quick-add cover the common case, so
  // this stays collapsed behind a link rather than always-visible form
  // weight. Not needed once a food is selected: that flow shows the same
  // fields as a review step, not a from-scratch entry.
  const [manualOpen, setManualOpen] = useState(false);

  function cancelManualEntry() {
    setManualOpen(false);
    setName("");
    setCalories("");
    setProteinG("");
    setCarbsG("");
    setFatG("");
    setExtras(null);
    setAppliedFrom(null);
    setFavoriteJustSaved(false);
  }

  function applyRecent(f: NonNullable<typeof recentFoods>[number]) {
    tapFeedback();
    setSelectedFood(null);
    setName(f.name);
    setCalories(String(f.calories));
    setProteinG(String(f.proteinG));
    setCarbsG(String(f.carbsG));
    setFatG(String(f.fatG));
    setExtras(pickExtras(f));
    // Log it back into the meal it was actually eaten as, not whichever
    // meal tab happens to be selected right now (which otherwise defaults
    // by time of day) — a breakfast item tapped from Recents at 9pm should
    // still log as breakfast.
    setMealType(f.mealType);
    setAppliedFrom("recent");
    setFavoriteJustSaved(false);
  }

  function applyFavorite(f: FoodFavorite) {
    tapFeedback();
    setSelectedFood(null);
    setName(f.name);
    setCalories(String(f.calories));
    setProteinG(String(f.proteinG));
    setCarbsG(String(f.carbsG));
    setFatG(String(f.fatG));
    setExtras(pickExtras(f));
    // Same reasoning as applyRecent — restore the meal it was saved under,
    // not whatever's currently selected.
    setMealType(f.mealType);
    setAppliedFrom("favorite");
    setFavoriteJustSaved(false);
    setFavoritesBrowserOpen(false);
    setFavoritesSearch("");
  }

  // The meal bucket a favourite is saved under is just which shelf it shows
  // up on later (see the Meal tabs above, which already govern the whole
  // screen) — deliberately independent of whichever meal is currently
  // selected for logging, so "save this breakfast thing while I'm mid-log
  // of lunch" works without switching tabs first.
  function saveFavorite(targetMealType: MealType) {
    if (!name.trim()) return;
    tapFeedback();
    addFavorite.mutate(
      {
        mealType: targetMealType,
        name: name.trim(),
        calories: parseInt(calories, 10) || 0,
        proteinG: proteinG.trim() ? parseInt(proteinG, 10) : 0,
        carbsG: carbsG.trim() ? parseInt(carbsG, 10) : 0,
        fatG: fatG.trim() ? parseInt(fatG, 10) : 0,
        servingLabel: selectedFood ? servingLabel : null,
        servingGrams: selectedFood ? (overrideGrams ?? gramsForServing(selectedFood.food, servingLabel, 1)) : null,
        ...(extras ?? {}),
      },
      { onSuccess: () => setFavoriteJustSaved(true) }
    );
    setFavoritePickerOpen(false);
  }

  function confirmRemoveFavorite(f: FoodFavorite) {
    Alert.alert("Remove favourite?", `"${f.name}" will be removed from your favourites.`, [
      { text: "Cancel", style: "cancel" },
      { text: "Remove", style: "destructive", onPress: () => removeFavorite.mutate(f.id) },
    ]);
  }

  function selectSearchResult(food: FoodRecord, source: "search" | "scan" = "search") {
    tapFeedback();
    if (source === "search") trackEvent("food_search_result_selected", { domain: food.domain });
    setSelectedFood({ food, domain: food.domain });
    setServingLabel(food.defaultServing.label);
    setQuantity(1);
    setGramsOverride("");
    setFoundViaScan(source === "scan");
    setName(food.brandName ? `${food.brandName} ${food.name}` : food.name);
    setSearchOpen(false);
    setQuery("");
    setAppliedFrom(null);
    setFavoriteJustSaved(false);
  }

  // A food handed back from barcode-scan or custom-food (create/edit) arrives
  // as a JSON param rather than a live search result — apply it the same way,
  // flagged as "scan" so the serving card can confirm the match explicitly
  // (the member didn't just tap a result they were already looking at).
  const consumedFoodJsonRef = useRef<string | null>(null);
  useEffect(() => {
    if (!foodJson || consumedFoodJsonRef.current === foodJson) return;
    consumedFoodJsonRef.current = foodJson;
    try {
      const food = JSON.parse(decodeURIComponent(foodJson)) as FoodRecord;
      selectSearchResult(food, "scan");
    } catch {
      // Malformed param — ignore rather than crash the screen.
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [foodJson]);

  function handleReportMissing() {
    if (reportMissing.isPending || reportMissing.isSuccess) return;
    tapFeedback();
    reportMissing.mutate({ queryText: query.trim() });
  }

  // Recompute the macro fields whenever the selected food, serving, or
  // quantity changes — keeps the preview live as the member adjusts either.
  useEffect(() => {
    if (!selectedFood) return;
    if (!Number.isFinite(quantity) || quantity < 0) return;
    const baseGrams = overrideGrams ?? gramsForServing(selectedFood.food, servingLabel, 1);
    const grams = baseGrams * quantity;
    const nutrition = nutritionForGrams(selectedFood.food.nutrition100g, grams);
    setCalories(String(nutrition.calories));
    setProteinG(String(nutrition.proteinG));
    setCarbsG(String(nutrition.carbsG));
    setFatG(String(nutrition.fatG));
    setExtras(pickExtras(nutrition));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [selectedFood, servingLabel, quantity, overrideGrams]);

  function clearSelection() {
    setExtras(null);
    setSelectedFood(null);
    setServingLabel(null);
    setQuantity(1);
    setGramsOverride("");
    setFoundViaScan(false);
    setAppliedFrom(null);
    setFavoriteJustSaved(false);
  }

  async function handleSave() {
    setError(null);
    if (!name.trim()) {
      setError("Food name is required.");
      return;
    }
    const cals = parseInt(calories, 10);
    if (!Number.isFinite(cals) || cals < 0) {
      setError("Calories must be a non-negative number.");
      return;
    }

    // A typed grams override replaces the per-serving base weight, not the
    // final total — quantity still applies on top of it either way.
    const qty = selectedFood ? quantity : null;

    try {
      await createEntry.mutateAsync({
        date,
        mealType,
        name: name.trim(),
        calories: cals,
        proteinG: proteinG.trim() ? parseInt(proteinG, 10) : 0,
        carbsG: carbsG.trim() ? parseInt(carbsG, 10) : 0,
        fatG: fatG.trim() ? parseInt(fatG, 10) : 0,
        foodId: selectedFood?.food.id ?? null,
        foodDomain: selectedFood?.domain ?? null,
        servingLabel: selectedFood ? servingLabel : null,
        servingGrams: selectedFood ? (overrideGrams ?? gramsForServing(selectedFood.food, servingLabel, 1)) : null,
        quantity: qty,
        ...(extras ?? {}),
      });
      tapFeedback();
      setJustLogged(true);
      setTimeout(() => router.back(), 550);
    } catch (e) {
      setError(e instanceof ApiError ? e.message : "Could not log this food. Please try again.");
    }
  }

  const hasResults = !!searchGroups && SEARCH_GROUPS.some((g) => searchGroups[g.key].length > 0);
  const mealLabel = MEAL_TYPE_OPTIONS.find((o) => o.value === mealType)?.label ?? mealType;

  if (justLogged) {
    return (
      <SafeAreaView style={styles.safe} edges={["top"]}>
        <View style={styles.confirmFill}>
          <View style={styles.confirmIconWrap}>
            <Ionicons name="checkmark" size={30} color={Color.goldForeground} />
          </View>
          <Text style={styles.confirmTitle}>Logged to {mealLabel}</Text>
        </View>
      </SafeAreaView>
    );
  }

  return (
    <SafeAreaView style={styles.safe} edges={["top"]}>
        <View style={styles.header}>
          <Pressable onPress={() => router.back()} hitSlop={12} style={styles.backButton} accessibilityRole="button" accessibilityLabel="Back">
            <Ionicons name="chevron-back" size={26} color={Color.textPrimary} />
          </Pressable>
          <Text style={styles.headerTitle}>Log food</Text>
          <View style={{ width: 36 }} />
        </View>

        <KeyboardAwareScroll contentContainerStyle={styles.scroll}>
          <DaySoFarCard date={date} today={todayDateString()} />
          <Text style={styles.fieldLabel}>Meal</Text>
          <View style={styles.mealRow}>
            {MEAL_TYPE_OPTIONS.map((opt) => (
              <Pressable key={opt.value} onPress={() => { if (mealType !== opt.value) selectionFeedback(); setMealType(opt.value); }} style={[styles.mealChip, mealType === opt.value && styles.mealChipActive]} accessibilityRole="radio" accessibilityState={{ selected: mealType === opt.value }}>
                <Text style={[styles.mealChipText, mealType === opt.value && styles.mealChipTextActive]}>{opt.label}</Text>
              </Pressable>
            ))}
          </View>

          <View style={[styles.customFoodRow, { marginTop: Spacing.sm }]}>
            <Pressable onPress={() => router.push({ pathname: "/meals", params: { date, mealType, tab: "saved" } } as never)} style={styles.quickLink} accessibilityRole="button">
              <Ionicons name="bookmarks-outline" size={13} color={Color.textMuted} />
              <Text style={styles.quickLinkText}>Saved meals</Text>
            </Pressable>
            <Pressable onPress={() => router.push({ pathname: "/meals", params: { date, mealType, tab: "copy" } } as never)} style={styles.quickLink} accessibilityRole="button">
              <Ionicons name="copy-outline" size={13} color={Color.textMuted} />
              <Text style={styles.quickLinkText}>Copy from another day</Text>
            </Pressable>
          </View>

          {canSearch ? (
            <>
              <Text style={[styles.fieldLabel, { marginTop: Spacing.md }]}>Search foods</Text>
              <View style={styles.searchRow}>
                <Ionicons name="search" size={20} color={Color.textMuted} />
                <TextInput
                  value={query}
                  onChangeText={(v) => {
                    setQuery(v);
                    setSearchOpen(true);
                  }}
                  onFocus={() => setSearchOpen(true)}
                  placeholder="Search your foods, common foods, brands…"
                  placeholderTextColor={Color.textFaint}
                  style={styles.searchInput}
                  autoCapitalize="none"
                />
                {isSearching ? <ActivityIndicator size="small" color={Color.textFaint} /> : null}
              </View>

              {/* Alternate logging methods — given real visual weight rather
                  than a quiet fallback row: Describe/Photo/Barcode are each
                  a genuine, high-value way to log (AI-assisted, not a
                  last-resort), so they're styled like the gold-accent
                  affordances used elsewhere for a meaningful action, not
                  muted secondary chrome. Photo carries the app's primary
                  solid-fill treatment (same language as the main CTA below)
                  since it's the single highest-value entry point of the
                  three — Describe/Barcode stay on the secondary
                  gold-tinted-outline look. */}
              <View style={styles.methodsRow}>
                <Pressable
                  onPress={() => router.push({ pathname: "/describe-food", params: { date, mealType } })}
                  style={styles.methodChip}
                >
                  <Ionicons name="sparkles-outline" size={20} color={Color.gold} />
                  <Text style={styles.methodChipText}>Describe</Text>
                </Pressable>
                <Pressable
                  onPress={() => router.push({ pathname: "/label-scan", params: { date, mealType } })}
                  style={[styles.methodChip, styles.methodChipPrimary]}
                >
                  <Ionicons name="camera-outline" size={20} color={Color.goldForeground} />
                  <Text style={[styles.methodChipText, styles.methodChipTextPrimary]}>Photo</Text>
                </Pressable>
                <Pressable
                  onPress={() => router.push({ pathname: "/barcode-scan", params: { date, mealType } })}
                  style={styles.methodChip}
                >
                  <Ionicons name="barcode-outline" size={20} color={Color.gold} />
                  <Text style={styles.methodChipText}>Barcode</Text>
                </Pressable>
              </View>
            </>
          ) : null}

          {canSearch && searchOpen ? (
            <Card style={styles.resultsCard}>
              {!hasResults ? (
                <>
                  <Text style={styles.noResultsText}>
                    {query.trim() ? "No matches. Try Barcode or Photo above, or log it manually below." : "Type to search, or browse your recent history."}
                  </Text>
                  {query.trim() ? (
                    <Pressable onPress={handleReportMissing} style={styles.reportMissingLink}>
                      <Text style={styles.reportMissingLinkText}>{reportMissing.isSuccess ? "Reported — thanks!" : "Let us know this food is missing"}</Text>
                    </Pressable>
                  ) : null}
                </>
              ) : (
                SEARCH_GROUPS.map((group) => {
                  const items = searchGroups?.[group.key] ?? [];
                  if (items.length === 0) return null;
                  return (
                    <View key={group.key} style={styles.resultGroup}>
                      <Text style={styles.resultGroupLabel}>{group.label}</Text>
                      {items.map((food) => (
                        <FoodResultRow key={food.id} food={food} onPress={() => selectSearchResult(food)} />
                      ))}
                    </View>
                  );
                })
              )}
              <Pressable onPress={() => setSearchOpen(false)} style={styles.closeSearchRow}>
                <Text style={styles.closeSearchText}>Close search</Text>
              </Pressable>
            </Card>
          ) : null}

          {selectedFood ? (
            <Card style={styles.servingCard}>
              {foundViaScan ? (
                <View style={styles.foundBanner}>
                  <Ionicons name="checkmark-circle" size={14} color={Color.success} />
                  <Text style={styles.foundBannerText}>Found it — review the serving below</Text>
                </View>
              ) : null}
              <View style={styles.servingHeaderRow}>
                <Text style={styles.servingFoodName} numberOfLines={1}>
                  {selectedFood.food.name}
                </Text>
                <Pressable onPress={clearSelection} hitSlop={8} style={styles.clearSelectionButton}>
                  <Ionicons name="close" size={14} color={Color.textFaint} />
                  <Text style={styles.clearSelectionText}>Change</Text>
                </Pressable>
              </View>
              <Text style={styles.fieldLabel}>Serving</Text>
              <View style={styles.mealRow}>
                {selectedFood.food.servings.map((s) => (
                  <Pressable
                    key={s.label}
                    onPress={() => {
                      setServingLabel(s.label);
                      setGramsOverride("");
                    }}
                    style={[styles.mealChip, servingLabel === s.label && styles.mealChipActive]}
                  >
                    <Text style={[styles.mealChipText, servingLabel === s.label && styles.mealChipTextActive]}>{s.label}</Text>
                  </Pressable>
                ))}
              </View>
              <Stepper
                label="Quantity"
                value={quantity}
                onChange={setQuantity}
                min={0.25}
                max={20}
                step={0.25}
                suffix="× serving"
              />
              {/* Most catalog items only have a "100g" serving on record —
                  this is the way to say "I know the real amount" when that
                  default doesn't match what's actually in front of you.
                  Quantity above still multiplies on top of this. */}
              <TextField
                label="Or enter exact grams per serving"
                value={gramsOverride}
                onChangeText={setGramsOverride}
                placeholder={`${Math.round(gramsForServing(selectedFood.food, servingLabel, 1))}`}
                keyboardType="decimal-pad"
                style={styles.gramsOverrideInput}
              />
              <Text style={styles.gramsTotal}>
                = {Math.round((overrideGrams ?? gramsForServing(selectedFood.food, servingLabel, 1)) * quantity)}g total
              </Text>
            </Card>
          ) : !searchOpen ? (
            <>
              {favorites && favorites.length > 0 ? (
                <View style={{ marginTop: Spacing.md }}>
                  <Pressable onPress={() => setFavoritesBrowserOpen((v) => !v)} style={styles.favoriteToggle}>
                    <Ionicons name="star" size={14} color={Color.gold} />
                    <Text style={styles.favoriteToggleText}>Favourites ({favorites.length})</Text>
                    <Ionicons name={favoritesBrowserOpen ? "chevron-up" : "chevron-down"} size={14} color={Color.gold} />
                  </Pressable>

                  {favoritesBrowserOpen ? (
                    <View style={styles.favoritesPanel}>
                      <View style={styles.mealRow}>
                        {MEAL_TYPE_OPTIONS.map((opt) => (
                          <Pressable
                            key={opt.value}
                            onPress={() => setFavoritesFilter(opt.value)}
                            style={[styles.mealChip, favoritesFilter === opt.value && styles.mealChipActive]}
                          >
                            <Text style={[styles.mealChipText, favoritesFilter === opt.value && styles.mealChipTextActive]}>{opt.label}</Text>
                          </Pressable>
                        ))}
                      </View>

                      <Pressable
                        onPress={() => router.push({ pathname: "/favourites", params: { date } } as never)}
                        style={{ alignSelf: "flex-end", paddingVertical: Spacing.sm }}
                        accessibilityRole="button"
                      >
                        <Text style={styles.favoriteToggleText}>See all</Text>
                      </Pressable>

                      <TextInput
                        value={favoritesSearch}
                        onChangeText={setFavoritesSearch}
                        placeholder="Search favourites…"
                        placeholderTextColor={Color.textFaint}
                        style={[styles.input, { marginTop: Spacing.sm, marginBottom: 0, height: 36 }]}
                        autoCapitalize="none"
                      />

                      {(() => {
                        const matches = favorites.filter(
                          (f) => f.mealType === favoritesFilter && f.name.toLowerCase().includes(favoritesSearch.trim().toLowerCase())
                        );
                        if (matches.length === 0) {
                          return <Text style={styles.noResultsText}>No favourites here yet.</Text>;
                        }
                        return (
                          <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ gap: Spacing.xs, paddingTop: Spacing.sm }}>
                            {matches.map((f) => (
                              // A plain View wrapping two sibling Pressables, not
                              // onLongPress on one Pressable — inside a horizontal
                              // ScrollView, the scroll gesture's own responder
                              // negotiation regularly swallows long-press
                              // recognition entirely (confirmed: held far past the
                              // long-press threshold, nothing fires, then release
                              // registers as a plain tap). A always-visible delete
                              // button sidesteps the flaky gesture and is
                              // discoverable, which onLongPress never was.
                              <View key={f.id} style={styles.recentChip}>
                                <Pressable onPress={() => applyFavorite(f)} hitSlop={4}>
                                  <Ionicons name="star" size={13} color={Color.gold} />
                                  <Text style={styles.recentChipText} numberOfLines={1}>
                                    {f.name}
                                  </Text>
                                  <Text style={styles.recentChipSub} numberOfLines={1}>
                                    {f.calories} kcal
                                  </Text>
                                </Pressable>
                                <Pressable
                                  onPress={() => confirmRemoveFavorite(f)}
                                  hitSlop={8}
                                  style={styles.recentChipDelete}
                                  accessibilityLabel={`Remove ${f.name} from favourites`}
                                >
                                  <Ionicons name="close-circle" size={16} color={Color.textFaint} />
                                </Pressable>
                              </View>
                            ))}
                          </ScrollView>
                        );
                      })()}
                    </View>
                  ) : null}
                </View>
              ) : null}

              {recentFoods && recentFoods.length > 0 ? (
                <>
                  <Text style={[styles.fieldLabel, { marginTop: Spacing.md }]}>Quick add from recent</Text>
                  <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ gap: Spacing.xs, paddingBottom: Spacing.sm }}>
                    {recentFoods.map((f) => (
                      <Pressable key={f.id} onPress={() => applyRecent(f)} style={styles.recentChip}>
                        <View style={styles.recentChipIcon}>
                          <FoodIcon name={f.name} size={22} />
                        </View>
                        <Text style={styles.recentChipText} numberOfLines={1}>
                          {f.name}
                        </Text>
                        <Text style={styles.recentChipSub} numberOfLines={1}>
                          {f.calories} kcal
                        </Text>
                      </Pressable>
                    ))}
                  </ScrollView>
                </>
              ) : null}
            </>
          ) : null}

          {selectedFood || name.trim() || manualOpen ? (
            <>
              {appliedFrom ? (
                <View style={styles.foundBanner}>
                  <Ionicons name={appliedFrom === "favorite" ? "star" : "time"} size={14} color={Color.success} />
                  <Text style={styles.foundBannerText}>
                    {appliedFrom === "favorite" ? "From your favourites — review below" : "From recent — review below"}
                  </Text>
                </View>
              ) : null}
              <Text style={styles.sectionLabel}>Review before logging</Text>
              <Text style={styles.fieldLabel}>Food name</Text>
              <TextInput
                value={name}
                onChangeText={(v) => {
                  setName(v);
                  setAppliedFrom(null);
                  setFavoriteJustSaved(false);
                }}
                placeholder="e.g. Chicken and rice"
                placeholderTextColor={Color.textFaint}
                style={styles.input}
              />

              <View style={styles.gridRow}>
                <View style={styles.numberField}>
                  <Text style={styles.fieldLabel}>Calories</Text>
                  <TextInput value={calories} onChangeText={setCalories} keyboardType="number-pad" placeholder="e.g. 450" placeholderTextColor={Color.textFaint} style={styles.input} />
                </View>
                <View style={styles.numberField}>
                  <Text style={styles.fieldLabel}>Protein (g)</Text>
                  <TextInput value={proteinG} onChangeText={setProteinG} keyboardType="number-pad" placeholder="e.g. 40" placeholderTextColor={Color.textFaint} style={styles.input} />
                </View>
              </View>
              <View style={styles.gridRow}>
                <View style={styles.numberField}>
                  <Text style={styles.fieldLabel}>Carbs (g)</Text>
                  <TextInput value={carbsG} onChangeText={setCarbsG} keyboardType="number-pad" placeholder="e.g. 50" placeholderTextColor={Color.textFaint} style={styles.input} />
                </View>
                <View style={styles.numberField}>
                  <Text style={styles.fieldLabel}>Fat (g)</Text>
                  <TextInput value={fatG} onChangeText={setFatG} keyboardType="number-pad" placeholder="e.g. 12" placeholderTextColor={Color.textFaint} style={styles.input} />
                </View>
              </View>

              {!selectedFood ? (
                <Pressable onPress={cancelManualEntry} style={styles.closeSearchRow}>
                  <Text style={styles.closeSearchText}>Clear and start over</Text>
                </Pressable>
              ) : null}
            </>
          ) : (
            <View style={styles.fallbackSection}>
              <Text style={styles.sectionLabel}>Can&apos;t find your food?</Text>

              <Pressable onPress={() => setManualOpen(true)} style={styles.fallbackLink}>
                <Text style={styles.fallbackLinkText}>Log it manually</Text>
              </Pressable>

              <View style={styles.customFoodRow}>
                <Pressable onPress={() => router.push({ pathname: "/custom-food", params: { date, mealType } })} style={styles.quickLink}>
                  <Ionicons name="add-circle-outline" size={13} color={Color.textMuted} />
                  <Text style={styles.quickLinkText}>Add as a custom food</Text>
                </Pressable>
                <Pressable onPress={() => router.push("/my-foods")} style={styles.quickLink}>
                  <Ionicons name="list-outline" size={13} color={Color.textMuted} />
                  <Text style={styles.quickLinkText}>Manage custom foods</Text>
                </Pressable>
              </View>
            </View>
          )}

          {name.trim() ? (
            <View style={{ marginTop: Spacing.md }}>
              <Pressable
                onPress={() => {
                  setFavoritePickerOpen((v) => !v);
                  setFavoriteJustSaved(false);
                }}
                style={styles.favoriteToggle}
              >
                <Ionicons
                  name={favoriteJustSaved ? "checkmark-circle" : "star-outline"}
                  size={14}
                  color={favoriteJustSaved ? Color.success : Color.gold}
                />
                <Text style={[styles.favoriteToggleText, favoriteJustSaved ? { color: Color.success } : null]}>
                  {favoriteJustSaved ? "Added to favourites" : "Add to favourites"}
                </Text>
              </Pressable>
              {favoritePickerOpen ? (
                <View style={[styles.mealRow, { marginTop: Spacing.sm }]}>
                  {MEAL_TYPE_OPTIONS.map((opt) => (
                    <Pressable key={opt.value} onPress={() => saveFavorite(opt.value)} style={styles.mealChip}>
                      <Text style={styles.mealChipText}>{opt.label}</Text>
                    </Pressable>
                  ))}
                </View>
              ) : null}
            </View>
          ) : null}

          {error ? <Text style={styles.error}>{error}</Text> : null}

          {/* Only when there is something to log: after a photo or barcode the member lands back here, and a lone button read as "not saved yet". */}
          {selectedFood || name.trim() || manualOpen ? <Button title="Log food" onPress={handleSave} loading={createEntry.isPending} style={{ marginTop: Spacing.lg }} /> : null}
        </KeyboardAwareScroll>
      <PhotoCallout visible={photoCalloutVisible} onDismiss={dismissPhotoCallout} />
    </SafeAreaView>
  );
}

const useStyles = makeLegacyStyles((Color) =>
  StyleSheet.create({
    safe: { flex: 1, backgroundColor: Color.bg0 },
    calloutBackdrop: {
      flex: 1,
      backgroundColor: "rgba(4,10,20,0.72)",
      alignItems: "center",
      justifyContent: "center",
      padding: Spacing.xl,
    },
    calloutCard: {
      width: "100%",
      maxWidth: 360,
      borderRadius: Radius.lg,
      backgroundColor: Color.surface1,
      padding: Spacing.lg,
    },
    calloutBody: { fontSize: 14, color: Color.textPrimary, lineHeight: 20 },
    header: { flexDirection: "row", alignItems: "center", justifyContent: "space-between", paddingHorizontal: Spacing.lg, paddingVertical: Spacing.md },
    backButton: { width: 44, height: 44, borderRadius: 22, alignItems: "center", justifyContent: "center", marginLeft: -8 },
    headerTitle: { fontSize: 20, fontWeight: "600", color: Color.textPrimary, flexShrink: 1, textAlign: "center" },
    scroll: { paddingHorizontal: Spacing.lg, paddingBottom: Spacing.xxl },
    fieldLabel: { fontSize: 14, fontWeight: "500", color: Color.textSecondary, marginBottom: 6 },
    mealRow: { flexDirection: "row", flexWrap: "wrap", gap: 8 },
    mealChip: { borderRadius: Radius.pill, backgroundColor: Color.surface1, paddingHorizontal: 16, minHeight: 40, justifyContent: "center" },
    mealChipActive: { backgroundColor: Color.gold },
    mealChipText: { fontSize: 15, fontWeight: "600", color: Color.textSecondary },
    mealChipTextActive: { color: Color.goldForeground },
    searchRow: {
      flexDirection: "row",
      alignItems: "center",
      gap: Spacing.sm,
      paddingHorizontal: 16,
      height: 50,
      borderRadius: Radius.pill,
      backgroundColor: Color.surface2,
    },
    searchInput: { flex: 1, color: Color.textPrimary, fontSize: 16 },
    methodsRow: { flexDirection: "row", gap: 8, marginTop: 12 },
    methodChip: {
      flex: 1,
      flexDirection: "row",
      alignItems: "center",
      justifyContent: "center",
      gap: 6,
      height: 48,
      borderRadius: Radius.pill,
      backgroundColor: Color.surface1,
    },
    methodChipText: { fontSize: 15, fontWeight: "600", color: Color.gold },
    // Photo's primary treatment — same solid-fill language as the main CTA,
    // border kept (Button's own primary variant keeps its border over the
    // fill too) so it doesn't look like a different component, just the
    // primary state of this one.
    methodChipPrimary: { backgroundColor: Color.gold },
    methodChipTextPrimary: { color: Color.goldForeground },
    sectionLabel: { fontSize: 19, fontWeight: "600", color: Color.textPrimary, marginTop: Spacing.lg, marginBottom: Spacing.sm },
    fallbackSection: { marginTop: Spacing.sm },
    fallbackLink: { paddingVertical: 6 },
    fallbackLinkText: { fontSize: 13, fontWeight: "600", color: Color.textMuted },
    favoriteToggle: { flexDirection: "row", alignItems: "center", gap: 6, paddingVertical: 6, alignSelf: "flex-start" },
    favoriteToggleText: { fontSize: 13, fontWeight: "600", color: Color.gold },
    favoritesPanel: {
      marginTop: Spacing.xs,
      padding: Spacing.sm,
      borderRadius: Radius.md,
      borderWidth: 1,
      borderColor: "transparent",
      backgroundColor: Color.surface2,
    },
    customFoodRow: { flexDirection: "row", gap: Spacing.lg, marginTop: Spacing.md },
    quickLink: { flexDirection: "row", alignItems: "center", gap: 4 },
    quickLinkText: { fontSize: 13, fontWeight: "600", color: Color.textFaint },
    resultsCard: { marginTop: Spacing.sm, padding: Spacing.md },
    noResultsText: { fontSize: 14, color: Color.textMuted },
    reportMissingLink: { marginTop: Spacing.sm },
    reportMissingLinkText: { fontSize: 14, fontWeight: "600", color: Color.gold },
    resultGroup: { marginBottom: Spacing.sm },
    resultGroupLabel: { fontSize: 15, fontWeight: "600", color: Color.textSecondary, marginBottom: 4 },
    resultRow: {
      flexDirection: "row",
      alignItems: "center",
      gap: 12,
      minHeight: 60,
      paddingVertical: 8,
      borderTopWidth: 1,
      borderTopColor: Color.borderSubtle,
    },
    resultName: { fontSize: 16, fontWeight: "500", color: Color.textPrimary },
    resultSub: { fontSize: 13, color: Color.textMuted, marginTop: 2 },
    resultThumb: { width: 42, height: 42, borderRadius: Radius.pill, backgroundColor: Color.surface2 },
    resultIconTile: {
      width: 36,
      height: 36,
      borderRadius: Radius.pill,
      backgroundColor: Color.surface2,
      alignItems: "center",
      justifyContent: "center",
    },
    closeSearchRow: { alignItems: "center", marginTop: Spacing.xs, paddingVertical: 6 },
    closeSearchText: { fontSize: 14, color: Color.textFaint },
    servingCard: { padding: Spacing.md, marginTop: Spacing.md, backgroundColor: Color.surface2 },
    foundBanner: { flexDirection: "row", alignItems: "center", gap: 6, marginBottom: Spacing.sm },
    foundBannerText: { fontSize: 14, fontWeight: "600", color: Color.success },
    servingHeaderRow: { flexDirection: "row", justifyContent: "space-between", alignItems: "center", marginBottom: Spacing.sm },
    servingFoodName: { fontSize: 14, fontWeight: "700", color: Color.textPrimary, flex: 1 },
    clearSelectionButton: { flexDirection: "row", alignItems: "center", gap: 2, paddingVertical: 2, paddingLeft: Spacing.sm },
    clearSelectionText: { fontSize: 14, fontWeight: "600", color: Color.textFaint },
    gramsOverrideInput: { height: 40, fontSize: 14 },
    gramsTotal: { fontSize: 14, color: Color.textMuted, textAlign: "right", marginTop: -Spacing.sm },
    recentChip: {
      position: "relative",
      width: 112,
      borderRadius: Radius.md,
      borderWidth: 1,
      borderColor: "transparent",
      backgroundColor: Color.surface2,
      paddingHorizontal: Spacing.sm,
      paddingVertical: Spacing.sm,
    },
    recentChipIcon: { alignItems: "flex-start", marginBottom: 4 },
    recentChipText: { fontSize: 14, fontWeight: "600", color: Color.textPrimary },
    recentChipSub: { fontSize: 12, color: Color.textMuted, marginTop: 2 },
    recentChipDelete: { position: "absolute", top: 2, right: 2, padding: 2 },
    input: {
      height: 44,
      borderRadius: Radius.md,
      borderWidth: 1,
      borderColor: "transparent",
      backgroundColor: Color.surface2,
      paddingHorizontal: Spacing.sm,
      fontSize: 14,
      color: Color.textPrimary,
      marginBottom: Spacing.md,
    },
    gridRow: { flexDirection: "row", gap: Spacing.sm },
    numberField: { flex: 1 },
    error: { fontSize: 14, color: Color.danger, marginTop: Spacing.sm },
    confirmFill: { flex: 1, alignItems: "center", justifyContent: "center" },
    confirmIconWrap: { width: 56, height: 56, borderRadius: 28, backgroundColor: Color.gold, alignItems: "center", justifyContent: "center" },
    confirmTitle: { fontSize: 17, fontWeight: "700", color: Color.textPrimary, marginTop: Spacing.md },
  })
);
