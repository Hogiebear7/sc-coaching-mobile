import { useRouter } from "expo-router";
import { useMemo, useState } from "react";
import { ActivityIndicator, Pressable, ScrollView, StyleSheet, Text, TextInput } from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";

import { ChipRow, ScreenHeader, TagPills } from "@/components/dishes/parts";
import { Button } from "@/components/ui/Button";
import { EmptyState } from "@/components/ui/EmptyState";
import { Radius, Spacing } from "@/constants/theme";
import { TAG_GROUPS, allTagValues, roundTo, tagLabel } from "@/lib/dishes";
import { useDishes } from "@/lib/queries/dishes";
import { makeLegacyStyles, useLegacyColors } from "@/lib/theme";

// My dishes: everything you have built, private to you. Free for everyone (build by hand); sharing and AI helpers sit on the other screens.
export default function MyDishesScreen() {
  const styles = useStyles();
  const Color = useLegacyColors();
  const router = useRouter();
  const { data: dishes, isLoading, error } = useDishes();
  const [q, setQ] = useState("");
  const [meal, setMeal] = useState<string[]>([]);

  const shown = useMemo(() => {
    const needle = q.trim().toLowerCase();
    return (dishes ?? [])
      .filter((d) => !needle || d.name.toLowerCase().includes(needle))
      .filter((d) => meal.length === 0 || d.tags.meal.includes(meal[0]));
  }, [dishes, q, meal]);

  return (
    <SafeAreaView style={styles.safe} edges={["top"]}>
      <ScreenHeader title="My dishes" />
      <ScrollView contentContainerStyle={styles.body}>
        <Button title="Build a new dish" onPress={() => router.push("/dish-edit" as never)} />
        <Pressable onPress={() => router.push("/shared-recipes" as never)} style={styles.linkRow} accessibilityRole="button">
          <Text style={styles.linkText}>Browse recipes shared by members</Text>
        </Pressable>

        {isLoading ? <ActivityIndicator color={Color.gold} style={{ marginTop: Spacing.xl }} /> : null}
        {error ? <Text style={styles.muted}>We could not load your dishes. Go back and try again.</Text> : null}

        {(dishes?.length ?? 0) > 0 ? (
          <>
            <TextInput value={q} onChangeText={setQ} placeholder="Search your dishes" placeholderTextColor={Color.textFaint} style={styles.search} />
            <ChipRow options={TAG_GROUPS[0].options} selected={meal} onChange={setMeal} single />
          </>
        ) : null}

        {dishes && dishes.length === 0 ? (
          <EmptyState icon="restaurant-outline" title="No dishes yet" body="Build a dish from foods you eat, then log it in one tap. You can keep it private or share it later." />
        ) : null}

        {shown.map((d) => (
          <Pressable key={d.id} onPress={() => router.push({ pathname: "/recipe-view", params: { kind: "dish", id: d.id } } as never)} style={styles.card} accessibilityRole="button">
            <Text style={styles.cardTitle}>{d.name}</Text>
            <Text style={styles.muted}>
              {roundTo(d.perServing.calories)} kcal per serving · P {roundTo(d.perServing.proteinG)} · C {roundTo(d.perServing.carbsG)} · F {roundTo(d.perServing.fatG)}
              {d.variantOfId ? " · variant" : ""}
            </Text>
            <TagPills values={allTagValues(d.tags).map(tagLabel)} />
          </Pressable>
        ))}
      </ScrollView>
    </SafeAreaView>
  );
}

const useStyles = makeLegacyStyles((Color) =>
  StyleSheet.create({
    safe: { flex: 1, backgroundColor: Color.bg0 },
    body: { paddingHorizontal: Spacing.lg, paddingBottom: Spacing.xxl, gap: Spacing.md },
    linkRow: { paddingVertical: 6 },
    linkText: { color: Color.gold, fontSize: 14, fontWeight: "600" },
    muted: { fontSize: 13, color: Color.textMuted, lineHeight: 18 },
    search: { backgroundColor: Color.surface1, color: Color.textPrimary, borderRadius: Radius.md, paddingHorizontal: 14, paddingVertical: 10, fontSize: 15 },
    card: { backgroundColor: Color.surface1, borderRadius: Radius.md, padding: Spacing.md, gap: 6 },
    cardTitle: { fontSize: 16, fontWeight: "700", color: Color.textPrimary },
  })
);
