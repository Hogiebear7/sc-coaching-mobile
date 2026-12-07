import { useRouter } from "expo-router";
import { useEffect, useState } from "react";
import { ActivityIndicator, Pressable, ScrollView, StyleSheet, Text, TextInput } from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";

import { ScreenHeader, TagPills } from "@/components/dishes/parts";
import { EmptyState } from "@/components/ui/EmptyState";
import { OptionPicker } from "@/components/ui/OptionPicker";
import { Radius, Spacing } from "@/constants/theme";
import { TAG_GROUPS, allTagValues, roundTo, tagLabel } from "@/lib/dishes";
import { useSharedRecipes } from "@/lib/queries/dishes";
import { makeLegacyStyles, useLegacyColors } from "@/lib/theme";

const ANY = "__any";

// Recipes other members have shared with your community or a group you are in. Anyone can browse and save a copy; posting needs the App plan.
export default function SharedRecipesScreen() {
  const styles = useStyles();
  const Color = useLegacyColors();
  const router = useRouter();
  const [q, setQ] = useState("");
  const [debounced, setDebounced] = useState("");
  const [filters, setFilters] = useState<Record<string, string[]>>({ meal: [], type: [], diet: [], collections: [] });
  useEffect(() => {
    const t = setTimeout(() => setDebounced(q.trim()), 350);
    return () => clearTimeout(t);
  }, [q]);

  const { data, isLoading, error } = useSharedRecipes({
    q: debounced,
    meal: filters.meal[0],
    type: filters.type[0],
    diet: filters.diet[0],
    collection: filters.collections[0],
  });

  return (
    <SafeAreaView style={styles.safe} edges={["top"]}>
      <ScreenHeader title="Shared recipes" />
      <ScrollView contentContainerStyle={styles.body} keyboardShouldPersistTaps="handled">
        <TextInput value={q} onChangeText={setQ} placeholder="Search recipes or ingredients" placeholderTextColor={Color.textFaint} style={styles.search} />
        {TAG_GROUPS.map((g) => (
          <OptionPicker<string>
            key={g.key}
            label={g.title}
            title={g.title}
            options={[{ value: ANY, label: "Any" }, ...g.options]}
            value={filters[g.key][0] ?? ANY}
            onChange={(v) => setFilters((f) => ({ ...f, [g.key]: v === ANY ? [] : [v] }))}
          />
        ))}

        {isLoading ? <ActivityIndicator color={Color.gold} style={{ marginTop: Spacing.xl }} /> : null}
        {error ? <Text style={styles.muted}>We could not load recipes. Try again in a moment.</Text> : null}
        {data && data.length === 0 ? <EmptyState icon="book-outline" title="Nothing here yet" body="When members share recipes with your community they appear here. Build a dish and share the first one." /> : null}

        {(data ?? []).map((r) => (
          <Pressable key={r.id} onPress={() => router.push({ pathname: "/recipe-view", params: { kind: "shared", id: r.id } } as never)} style={styles.card} accessibilityRole="button">
            <Text style={styles.cardTitle}>{r.title}</Text>
            <Text style={styles.muted}>
              By {r.authorName}
              {r.groupName ? ` · ${r.groupName}` : ""} · {roundTo(r.perServing.calories)} kcal per serving
              {r.totalMinutes ? ` · ${r.totalMinutes} min` : ""}
            </Text>
            <TagPills values={allTagValues(r.tags).map(tagLabel)} />
          </Pressable>
        ))}
        <Text style={styles.muted}>Made by members. Nutrition is not checked.</Text>
      </ScrollView>
    </SafeAreaView>
  );
}

const useStyles = makeLegacyStyles((Color) =>
  StyleSheet.create({
    safe: { flex: 1, backgroundColor: Color.bg0 },
    body: { paddingHorizontal: Spacing.lg, paddingBottom: Spacing.xxl, gap: Spacing.sm },
    muted: { fontSize: 13, color: Color.textMuted, lineHeight: 18 },
    search: { backgroundColor: Color.surface1, color: Color.textPrimary, borderRadius: Radius.md, paddingHorizontal: 14, paddingVertical: 10, fontSize: 15 },
    card: { backgroundColor: Color.surface1, borderRadius: Radius.md, padding: Spacing.md, gap: 6 },
    cardTitle: { fontSize: 16, fontWeight: "700", color: Color.textPrimary },
  })
);
