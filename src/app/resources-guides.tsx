import { Ionicons } from "@expo/vector-icons";
import { useQuery } from "@tanstack/react-query";
import { useRouter } from "expo-router";
import * as WebBrowser from "expo-web-browser";
import { useMemo, useState } from "react";
import { ActivityIndicator, Pressable, ScrollView, StyleSheet, Text, TextInput, View } from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";

import { Button } from "@/components/ui/Button";
import { Card } from "@/components/ui/Card";
import { API_BASE_URL } from "@/constants/config";
import { Spacing } from "@/constants/theme";
import { useCycleData } from "@/lib/queries/cycle";
import { usePregnancyData } from "@/lib/queries/pregnancy";
import { useProfile } from "@/lib/queries/profile";
import { fetchGuides } from "@/lib/queries/resources";
import { filterGuides, guideTopics, guideUrl, lifeStageGroups, type Guide } from "@/lib/resources-format";
import { makeLegacyStyles, useAppTheme, useLegacyColors } from "@/lib/theme";
import { CAN_SELL_DIGITAL_PLAN, DIGITAL_PLAN_ROUTE, notInPlanCopy } from "@/lib/upsell-config";

// The guides hub: search, then topic tiles (trimmed gold in dark mode, blue in light), then the list for the chosen topic. Owner decision 2026-12-17.
const TOPIC_ICONS: Record<string, keyof typeof Ionicons.glyphMap> = {
  Training: "barbell-outline",
  Nutrition: "nutrition-outline",
  Recovery: "bed-outline",
  Mindset: "bulb-outline",
  "Women's health": "heart-outline",
};

function TopicTile({ topic, count, trim, onPress }: { topic: string; count: number; trim: string; onPress: (topic: string) => void }) {
  const styles = useStyles();
  const Color = useLegacyColors();
  return (
    <Pressable onPress={() => onPress(topic)} accessibilityRole="button" accessibilityLabel={`${topic}, ${count} ${count === 1 ? "guide" : "guides"}`} style={[styles.tile, { borderColor: trim }]}>
      <View style={[styles.tileIcon, { backgroundColor: Color.surface2 }]}>
        <Ionicons name={TOPIC_ICONS[topic] ?? "book-outline"} size={20} color={trim} />
      </View>
      <Text style={styles.tileTitle} numberOfLines={2}>
        {topic}
      </Text>
      <Text style={styles.tileCount}>
        {count} {count === 1 ? "guide" : "guides"}
      </Text>
    </Pressable>
  );
}

export default function ResourcesGuidesScreen() {
  const styles = useStyles();
  const Color = useLegacyColors();
  const router = useRouter();
  const { scheme } = useAppTheme();
  const trim = scheme === "light" ? Color.accentData : Color.brand;
  const [topic, setTopic] = useState<string | null>(null);
  const [search, setSearch] = useState("");

  const guidesQuery = useQuery({ queryKey: ["resources", "guides"], queryFn: fetchGuides, staleTime: 10 * 60_000 });
  const guidesData = guidesQuery.data?.guides;
  const guides = useMemo(() => guidesData ?? [], [guidesData]);
  const guidesLocked = guidesQuery.data?.locked ?? false;
  const topics = useMemo(() => guideTopics(guides), [guides]);
  const visible = useMemo(() => filterGuides(guides, topic, search), [guides, topic, search]);
  const showTiles = topic === null && search.trim() === "";
  // Guides picked for the member's stage of life, from settings they already control. Nothing new is stored. Reads are skipped when cycle features are not available to them.
  const { data: profile } = useProfile();
  const stageEligible = profile?.cycleTrackingEligible ?? false;
  const { data: cycleData } = useCycleData(stageEligible);
  const { data: pregnancyData } = usePregnancyData(stageEligible);
  const trimester = pregnancyData?.estimate.trimester ?? null;
  const stageGroups = useMemo(
    () =>
      lifeStageGroups(
        {
          pregnant: pregnancyData?.isPregnant === true && trimester !== "postpartum",
          postpartum: trimester === "postpartum",
          menopause: cycleData?.menopauseSupportEnabled === true,
          cycle: cycleData?.enabled === true,
        },
        guides,
      ),
    [pregnancyData?.isPregnant, trimester, cycleData?.menopauseSupportEnabled, cycleData?.enabled, guides],
  );
  const openGuide = async (g: Guide) => {
    if (guidesLocked) return;
    const url = guideUrl(API_BASE_URL, g.path);
    if (url) await WebBrowser.openBrowserAsync(url);
  };

  return (
    <SafeAreaView style={styles.safe} edges={["top"]}>
      <View style={styles.header}>
        <Pressable onPress={() => router.back()} hitSlop={12} style={styles.backButton} accessibilityRole="button" accessibilityLabel="Back">
          <Ionicons name="chevron-back" size={26} color={Color.textPrimary} />
        </Pressable>
        <Text style={styles.headerTitle}>S&amp;C guides</Text>
        <View style={{ width: 36 }} />
      </View>

      <ScrollView contentContainerStyle={styles.scroll}>
        <Text style={styles.intro}>{guidesLocked ? notInPlanCopy("Short, practical guides from our coaches") : "Short, practical guides from our coaches. Tap one to read it."}</Text>
        {guidesLocked && CAN_SELL_DIGITAL_PLAN ? <Button title="See the App Subscription" onPress={() => router.push(DIGITAL_PLAN_ROUTE as never)} variant="secondary" /> : null}
        {guidesQuery.isPending ? <ActivityIndicator style={{ marginTop: Spacing.lg }} color={Color.textMuted} /> : null}
        {guidesQuery.isError ? <Text style={styles.errorText}>Could not load the guides. Pull back and try again.</Text> : null}
        {guides.length > 0 ? (
          <View style={styles.searchWrap}>
            <Ionicons name="search-outline" size={18} color={Color.textFaint} />
            <TextInput value={search} onChangeText={setSearch} placeholder="Search the guides" placeholderTextColor={Color.textFaint} style={styles.searchInput} returnKeyType="search" autoCorrect={false} accessibilityLabel="Search the guides" />
            {search.length > 0 ? (
              <Pressable onPress={() => setSearch("")} hitSlop={10} accessibilityRole="button" accessibilityLabel="Clear search">
                <Ionicons name="close-circle" size={18} color={Color.textFaint} />
              </Pressable>
            ) : null}
          </View>
        ) : null}
        {showTiles && stageGroups.map((group) => (
          <View key={group.key} style={styles.stageBlock}>
            <View style={styles.stageHeader}>
              <Ionicons name="sparkles-outline" size={16} color={trim} />
              <Text style={[styles.stageTitle, { color: trim }]}>{group.title}</Text>
            </View>
            {group.guides.map((g) => (
              <Pressable key={g.id} onPress={() => openGuide(g)} disabled={guidesLocked} accessibilityRole="button" accessibilityState={{ disabled: guidesLocked }} accessibilityLabel={`${group.title}: ${g.title}${guidesLocked ? ". Not in your current plan." : ""}`} style={[styles.stageRow, { borderColor: Color.borderDefault }, guidesLocked ? { opacity: 0.6 } : undefined]}>
                <Text style={styles.stageRowTitle} numberOfLines={2}>
                  {g.title}
                </Text>
                <Ionicons name={guidesLocked ? "lock-closed-outline" : "chevron-forward"} size={18} color={Color.textFaint} />
              </Pressable>
            ))}
          </View>
        ))}
        {showTiles && stageEligible && guides.length > 0 && stageGroups.length === 0 ? (
          <Pressable onPress={() => router.push("/cycle-tracking" as never)} accessibilityRole="button" accessibilityLabel="Set up pregnancy, menopause or cycle tracking to see guides picked for you" style={[styles.stageHint, { borderColor: Color.borderDefault }]}>
            <Ionicons name="sparkles-outline" size={16} color={trim} />
            <Text style={styles.stageHintText}>Using pregnancy, menopause or cycle tracking in the app? Turn it on and guides picked for you will show here.</Text>
          </Pressable>
        ) : null}
        {showTiles ? (
          <View style={styles.tileGrid}>
            {topics.map((t) => (
              <TopicTile key={t.topic} topic={t.topic} count={t.count} trim={trim} onPress={setTopic} />
            ))}
          </View>
        ) : (
          <View style={styles.filterRow}>
            <Pressable onPress={() => { setTopic(null); setSearch(""); }} style={[styles.backChip, { borderColor: trim }]} accessibilityRole="button" accessibilityLabel="Back to all topics">
              <Ionicons name="chevron-back" size={14} color={trim} />
              <Text style={[styles.backChipText, { color: trim }]}>All topics</Text>
            </Pressable>
            <Text style={styles.filterLabel} numberOfLines={1}>
              {topic ? `${topic} (${visible.length})` : `${visible.length} ${visible.length === 1 ? "result" : "results"}`}
            </Text>
          </View>
        )}
        {!showTiles && guides.length > 0 && visible.length === 0 ? <Text style={styles.intro}>No guides match that search. Try a different word, or go back to all topics.</Text> : null}
        {!showTiles ? (
          <>
        {visible.map((g) => (
            <Pressable key={g.id} onPress={() => openGuide(g)} disabled={guidesLocked} accessibilityRole="button" accessibilityState={{ disabled: guidesLocked }} accessibilityLabel={`${g.title}. ${g.topic}. ${g.summary}${guidesLocked ? ". Not in your current plan." : ""}`} style={guidesLocked ? { opacity: 0.6 } : undefined}>
              <Card style={styles.card}>
                <View style={styles.top}>
                  <Text style={styles.title} numberOfLines={3}>
                    {g.title}
                  </Text>
                  <Ionicons name={guidesLocked ? "lock-closed-outline" : "document-text-outline"} size={20} color={Color.textFaint} />
                </View>
                <Text style={styles.meta}>{g.summary}</Text>
                <Text style={styles.topic}>{g.topic}</Text>
              </Card>
            </Pressable>
          ))}
          </>
        ) : null}
      </ScrollView>
    </SafeAreaView>
  );
}

const useStyles = makeLegacyStyles((Color) =>
  StyleSheet.create({
    safe: { flex: 1, backgroundColor: Color.bg0 },
    stageBlock: { gap: Spacing.sm },
    stageHeader: { flexDirection: "row", alignItems: "center", gap: 6 },
    stageTitle: { fontSize: 15, fontWeight: "700" },
    stageRow: { flexDirection: "row", alignItems: "center", gap: Spacing.sm, paddingVertical: Spacing.sm, paddingHorizontal: Spacing.md, borderWidth: 1, borderRadius: 12, backgroundColor: Color.surface1, minHeight: 48 },
    stageRowTitle: { flex: 1, fontSize: 15, color: Color.textPrimary },
    stageHint: { flexDirection: "row", alignItems: "center", gap: Spacing.sm, padding: Spacing.md, borderWidth: 1, borderRadius: 12 },
    stageHintText: { flex: 1, fontSize: 13, color: Color.textMuted, lineHeight: 18 },
    header: { flexDirection: "row", alignItems: "center", justifyContent: "space-between", paddingHorizontal: Spacing.lg, paddingVertical: Spacing.md },
    backButton: { width: 44, height: 44, borderRadius: 22, alignItems: "center", justifyContent: "center", marginLeft: -8 },
    headerTitle: { fontSize: 20, fontWeight: "600", color: Color.textPrimary, flexShrink: 1, textAlign: "center" },
    scroll: { padding: Spacing.lg, paddingBottom: Spacing.xxl, gap: Spacing.md },
    intro: { fontSize: 14, lineHeight: 20, color: Color.textMuted },
    errorText: { fontSize: 14, color: Color.danger, lineHeight: 20 },
    card: { padding: Spacing.md, gap: 4 },
    top: { flexDirection: "row", alignItems: "flex-start", gap: Spacing.sm },
    title: { flex: 1, fontSize: 15, fontWeight: "600", color: Color.textPrimary, lineHeight: 21 },
    meta: { fontSize: 13, color: Color.textMuted, lineHeight: 18 },
    topic: { fontSize: 12, fontWeight: "600", color: Color.gold },
    searchWrap: { flexDirection: "row", alignItems: "center", gap: Spacing.sm, borderWidth: 1, borderColor: Color.borderDefault, borderRadius: 12, paddingHorizontal: Spacing.md, minHeight: 44, backgroundColor: Color.surface1 },
    searchInput: { flex: 1, fontSize: 15, color: Color.textPrimary, paddingVertical: 10 },
    tileGrid: { flexDirection: "row", flexWrap: "wrap", gap: Spacing.md },
    tile: { width: "47.5%", flexGrow: 1, borderWidth: 1, borderRadius: 16, padding: Spacing.md, gap: 4, backgroundColor: Color.surface1 },
    tileIcon: { width: 36, height: 36, borderRadius: 10, alignItems: "center", justifyContent: "center", marginBottom: Spacing.xs },
    tileTitle: { fontSize: 16, fontWeight: "600", color: Color.textPrimary },
    tileCount: { fontSize: 13, color: Color.textMuted },
    filterRow: { flexDirection: "row", alignItems: "center", gap: Spacing.md },
    backChip: { flexDirection: "row", alignItems: "center", gap: 2, borderWidth: 1, borderRadius: 999, paddingVertical: 6, paddingHorizontal: Spacing.md },
    backChipText: { fontSize: 13, fontWeight: "600" },
    filterLabel: { flex: 1, fontSize: 14, fontWeight: "600", color: Color.textPrimary },
  })
);
