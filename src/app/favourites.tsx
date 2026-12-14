import { Ionicons } from "@expo/vector-icons";
import { useLocalSearchParams, useRouter } from "expo-router";
import { useState } from "react";
import { ActivityIndicator, Alert, Pressable, ScrollView, StyleSheet, Text, View } from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";

import { ScreenHeader, SectionLabel } from "@/components/dishes/parts";
import { TextField } from "@/components/ui/TextField";
import { Radius, Spacing } from "@/constants/theme";
import { successFeedback, warningFeedback } from "@/lib/haptics";
import { pickExtras } from "@/lib/nutrient-extras";
import { useFoodFavorites, useRemoveFoodFavorite, type FoodFavorite } from "@/lib/queries/food-favorites";
import { MEAL_TYPE_OPTIONS, useCreateFoodEntry } from "@/lib/queries/nutrition-diary";
import { makeLegacyStyles, useLegacyColors } from "@/lib/theme";
import { todayDateString } from "@/lib/workout-formatters";

// Every favourite, grouped by the meal it was saved under. The + logs it to that meal on the day you came from.
export default function FavouritesScreen() {
  const styles = useStyles();
  const Color = useLegacyColors();
  const router = useRouter();
  const { date: dateParam } = useLocalSearchParams<{ date?: string }>();
  const date = dateParam ?? todayDateString();
  const { data: favorites, isLoading } = useFoodFavorites();
  const remove = useRemoveFoodFavorite();
  const create = useCreateFoodEntry();
  const [search, setSearch] = useState("");
  const [added, setAdded] = useState<string | null>(null);
  const query = search.trim().toLowerCase();
  const matches = (favorites ?? []).filter((f) => f.name.toLowerCase().includes(query));

  function log(f: FoodFavorite) {
    successFeedback();
    create.mutate(
      {
        date,
        mealType: f.mealType,
        name: f.name,
        calories: f.calories,
        proteinG: f.proteinG,
        carbsG: f.carbsG,
        fatG: f.fatG,
        servingLabel: f.servingLabel,
        servingGrams: f.servingGrams,
        ...(pickExtras(f) ?? {}),
      },
      { onSuccess: () => setAdded(f.id), onError: () => Alert.alert("Couldn't add that", "Try again.") }
    );
  }

  function confirmRemove(f: FoodFavorite) {
    warningFeedback();
    Alert.alert("Remove favourite?", `"${f.name}" will be removed from your favourites.`, [
      { text: "Cancel", style: "cancel" },
      { text: "Remove", style: "destructive", onPress: () => remove.mutate(f.id) },
    ]);
  }

  return (
    <SafeAreaView style={styles.safe} edges={["top"]}>
      <ScreenHeader title="Favourites" />
      <ScrollView contentContainerStyle={styles.body} keyboardShouldPersistTaps="handled">
        {isLoading ? <ActivityIndicator color={Color.gold} /> : null}
        {(favorites?.length ?? 0) > 6 ? <TextField label="Search" value={search} onChangeText={setSearch} autoCapitalize="none" /> : null}
        {favorites && favorites.length === 0 ? <Text style={styles.muted}>No favourites yet. Save one from the star when adding a food.</Text> : null}
        {MEAL_TYPE_OPTIONS.map((meal) => {
          const list = matches.filter((f) => f.mealType === meal.value);
          if (list.length === 0) return null;
          return (
            <View key={meal.value} style={styles.group}>
              <SectionLabel>{meal.label}</SectionLabel>
              {list.map((f) => (
                <View key={f.id} style={styles.card}>
                  <Pressable
                    style={{ flex: 1 }}
                    onPress={() => router.push({ pathname: "/edit-favourite", params: { id: f.id, date } } as never)}
                    accessibilityRole="button"
                    accessibilityLabel={`Edit ${f.name}`}
                  >
                    <Text style={styles.cardTitle}>{f.name}</Text>
                    <Text style={styles.muted}>
                      {added === f.id ? "Added to your diary" : `${f.calories} kcal · P ${f.proteinG} · C ${f.carbsG} · F ${f.fatG}`}
                    </Text>
                  </Pressable>
                  <Pressable onPress={() => confirmRemove(f)} style={styles.icon} accessibilityRole="button" accessibilityLabel={`Remove ${f.name} from favourites`}>
                    <Ionicons name="trash-outline" size={18} color={Color.textFaint} />
                  </Pressable>
                  <Pressable onPress={() => log(f)} disabled={create.isPending} style={styles.icon} accessibilityRole="button" accessibilityLabel={`Add ${f.name} to ${meal.label}`}>
                    <Ionicons name={added === f.id ? "checkmark-circle" : "add-circle"} size={28} color={Color.gold} />
                  </Pressable>
                </View>
              ))}
            </View>
          );
        })}
      </ScrollView>
    </SafeAreaView>
  );
}

const useStyles = makeLegacyStyles((Color) =>
  StyleSheet.create({
    safe: { flex: 1, backgroundColor: Color.bg0 },
    body: { paddingHorizontal: Spacing.lg, paddingBottom: Spacing.xxl, gap: Spacing.sm },
    group: { gap: Spacing.sm },
    card: { flexDirection: "row", alignItems: "center", gap: Spacing.xs, backgroundColor: Color.surface1, borderRadius: Radius.md, padding: Spacing.md },
    cardTitle: { fontSize: 16, fontWeight: "700", color: Color.textPrimary },
    muted: { fontSize: 13, color: Color.textMuted, lineHeight: 18 },
    icon: { width: 44, height: 44, alignItems: "center", justifyContent: "center" },
  })
);
