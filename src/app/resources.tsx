import { Ionicons } from "@expo/vector-icons";
import { useMutation, useQuery } from "@tanstack/react-query";
import { useRouter } from "expo-router";
import * as WebBrowser from "expo-web-browser";
import { useState } from "react";
import { ActivityIndicator, Keyboard, Pressable, ScrollView, StyleSheet, Text, TextInput, View } from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";

import { AiSummaryCard } from "@/components/resources/AiSummaryCard";
import { Button } from "@/components/ui/Button";
import { Card } from "@/components/ui/Card";
import { API_BASE_URL } from "@/constants/config";
import { Spacing } from "@/constants/theme";
import { hasAccess } from "@/lib/member-access";
import { useMemberAccess } from "@/lib/queries/profile";
import { fetchGuides, overviewOfTopic, searchPapers, type Overview } from "@/lib/queries/resources";
import { canSearch, guideUrl, journalLine, shortAuthors, type Guide, type PaperCard } from "@/lib/resources-format";
import { makeLegacyStyles, useLegacyColors } from "@/lib/theme";
import { CAN_SELL_DIGITAL_PLAN, DIGITAL_PLAN_ROUTE, notInPlanCopy } from "@/lib/upsell-config";

const EXAMPLES = ["benefits of creatine", "protein intake and muscle growth", "sleep and recovery in athletes", "stretching and injury risk"];

function errorText(e: unknown): string {
  return e instanceof Error ? e.message : "Something went wrong. Try again.";
}

export default function ResourcesScreen() {
  const styles = useStyles();
  const Color = useLegacyColors();
  const router = useRouter();
  const access = useMemberAccess();
  const canSummarise = hasAccess(access, "paperSummaries");

  const [query, setQuery] = useState("");
  const [searched, setSearched] = useState<string | null>(null);
  const [overview, setOverview] = useState<Overview | null>(null);

  const guidesQuery = useQuery({ queryKey: ["resources", "guides"], queryFn: fetchGuides, staleTime: 10 * 60_000 });
  const guides = guidesQuery.data?.guides ?? [];
  const guidesLocked = guidesQuery.data?.locked ?? false;
  const openGuide = async (g: Guide) => {
    if (guidesLocked) return;
    const url = guideUrl(API_BASE_URL, g.path);
    if (url) await WebBrowser.openBrowserAsync(url);
  };

  const search = useMutation({ mutationFn: (q: string) => searchPapers(q) });
  const summarise = useMutation({ mutationFn: (q: string) => overviewOfTopic(q) });

  const run = (q: string) => {
    if (!canSearch(q)) return;
    Keyboard.dismiss();
    setSearched(q.trim());
    setOverview(null);
    summarise.reset();
    search.mutate(q);
  };

  const openPaper = (id: string) => router.push({ pathname: "/resource-paper", params: { id } });

  const papers = search.data ?? [];

  return (
    <SafeAreaView style={styles.safe} edges={["top"]}>
      <View style={styles.header}>
        <Pressable onPress={() => router.back()} hitSlop={12} style={styles.backButton} accessibilityRole="button" accessibilityLabel="Back">
          <Ionicons name="chevron-back" size={26} color={Color.textPrimary} />
        </Pressable>
        <Text style={styles.headerTitle}>Resources</Text>
        <View style={{ width: 36 }} />
      </View>

      <ScrollView contentContainerStyle={styles.scroll} keyboardShouldPersistTaps="handled">
        {guides.length > 0 ? (
          <>
            <Text style={styles.sectionLabelFirst}>S&amp;C guides</Text>
            <Text style={styles.intro}>{guidesLocked ? notInPlanCopy("Short, practical guides from our coaches") : "Short, practical guides from our coaches. Tap one to read it."}</Text>
            {guidesLocked && CAN_SELL_DIGITAL_PLAN ? <Button title="See the App Subscription" onPress={() => router.push(DIGITAL_PLAN_ROUTE as never)} variant="secondary" /> : null}
            {guides.map((g) => (
              <Pressable key={g.id} onPress={() => openGuide(g)} disabled={guidesLocked} accessibilityRole="button" accessibilityState={{ disabled: guidesLocked }} accessibilityLabel={`${g.title}. ${g.topic}. ${g.summary}${guidesLocked ? ". Not in your current plan." : ""}`} style={guidesLocked ? { opacity: 0.6 } : undefined}>
                <Card style={styles.paperCard}>
                  <View style={styles.paperTop}>
                    <Text style={styles.paperTitle} numberOfLines={3}>
                      {g.title}
                    </Text>
                    <Ionicons name={guidesLocked ? "lock-closed-outline" : "document-text-outline"} size={20} color={Color.textFaint} />
                  </View>
                  <Text style={styles.paperMeta}>{g.summary}</Text>
                  <Text style={styles.guideTopic}>{g.topic}</Text>
                </Card>
              </Pressable>
            ))}
            <Text style={styles.sectionLabel}>Research papers</Text>
          </>
        ) : null}

        <Text style={styles.intro}>Search real research on training, nutrition and recovery. Results come from PubMed, a free public library of scientific papers.</Text>

        <View style={styles.searchRow}>
          <TextInput
            value={query}
            onChangeText={setQuery}
            placeholder="e.g. benefits of creatine"
            placeholderTextColor={Color.textFaint}
            style={styles.input}
            returnKeyType="search"
            onSubmitEditing={() => run(query)}
            autoCorrect={false}
            maxLength={200}
            accessibilityLabel="Search research papers"
          />
        </View>
        <Button title="Search papers" onPress={() => run(query)} disabled={!canSearch(query)} loading={search.isPending} />

        {searched === null ? (
          <View style={styles.examples}>
            <Text style={styles.examplesLabel}>Try one of these</Text>
            {EXAMPLES.map((ex) => (
              <Pressable
                key={ex}
                style={styles.exampleChip}
                onPress={() => {
                  setQuery(ex);
                  run(ex);
                }}
                accessibilityRole="button"
              >
                <Ionicons name="search-outline" size={16} color={Color.textMuted} />
                <Text style={styles.exampleText}>{ex}</Text>
              </Pressable>
            ))}
          </View>
        ) : null}

        {search.isError ? <Text style={styles.errorText}>{errorText(search.error)}</Text> : null}

        {searched !== null && search.isSuccess ? (
          papers.length === 0 ? (
            <Text style={styles.empty}>No papers found for &ldquo;{searched}&rdquo;. Try fewer or different words.</Text>
          ) : (
            <>
              <Card style={styles.overviewCard}>
                <Text style={styles.overviewTitle}>Want the big picture?</Text>
                <Text style={styles.overviewSub}>
                  {canSummarise
                    ? "AI reads the abstracts of the best papers on this (reviews first) and sums up the benefits, risks and what is uncertain. Every point says which paper it came from."
                    : notInPlanCopy("A combined summary of the best papers on this topic")}
                </Text>
                {canSummarise ? (
                  <Button title="Summarise the top papers together" onPress={() => summarise.mutate(searched, { onSuccess: setOverview })} loading={summarise.isPending} variant="secondary" />
                ) : CAN_SELL_DIGITAL_PLAN ? (
                  <Button title="See the App Subscription" onPress={() => router.push(DIGITAL_PLAN_ROUTE as never)} variant="secondary" />
                ) : null}
                {summarise.isPending ? <Text style={styles.waiting}>Reading the papers. This can take up to a minute.</Text> : null}
                {summarise.isError ? <Text style={styles.errorText}>{errorText(summarise.error)}</Text> : null}
              </Card>

              {overview ? (
                <>
                  <AiSummaryCard title="OVERVIEW OF THE TOP PAPERS" text={overview.summary} />
                  <Text style={styles.sectionLabel}>Papers used in the overview</Text>
                  {overview.sources.map((s) => (
                    <PaperRow key={s.id} paper={s} badge={`[${s.number}]`} onPress={() => openPaper(s.id)} />
                  ))}
                </>
              ) : null}

              <Text style={styles.sectionLabel}>Search results</Text>
              {papers.map((p) => (
                <PaperRow key={p.id} paper={p} onPress={() => openPaper(p.id)} />
              ))}
            </>
          )
        ) : null}

        {search.isPending ? <ActivityIndicator style={{ marginTop: Spacing.lg }} color={Color.textMuted} /> : null}
      </ScrollView>
    </SafeAreaView>
  );
}

function PaperRow({ paper, badge, onPress }: { paper: PaperCard; badge?: string; onPress: () => void }) {
  const styles = useStyles();
  const Color = useLegacyColors();
  const meta = [shortAuthors(paper.authors), journalLine(paper)].filter(Boolean).join(" · ");
  return (
    <Pressable onPress={onPress} accessibilityRole="button" accessibilityLabel={`${paper.title}. ${meta}`}>
      <Card style={styles.paperCard}>
        <View style={styles.paperTop}>
          {badge ? <Text style={styles.badge}>{badge}</Text> : null}
          <Text style={styles.paperTitle} numberOfLines={4}>
            {paper.title}
          </Text>
          <Ionicons name="chevron-forward" size={18} color={Color.textFaint} />
        </View>
        {meta ? (
          <Text style={styles.paperMeta} numberOfLines={2}>
            {meta}
          </Text>
        ) : null}
        {paper.openAccess ? <Text style={styles.openAccess}>Free to read in full</Text> : null}
      </Card>
    </Pressable>
  );
}

const useStyles = makeLegacyStyles((Color) =>
  StyleSheet.create({
    safe: { flex: 1, backgroundColor: Color.bg0 },
    header: { flexDirection: "row", alignItems: "center", justifyContent: "space-between", paddingHorizontal: Spacing.lg, paddingVertical: Spacing.md },
    backButton: { width: 44, height: 44, borderRadius: 22, alignItems: "center", justifyContent: "center", marginLeft: -8 },
    headerTitle: { fontSize: 20, fontWeight: "600", color: Color.textPrimary, flexShrink: 1, textAlign: "center" },
    scroll: { padding: Spacing.lg, paddingBottom: Spacing.xxl, gap: Spacing.md },
    intro: { fontSize: 14, lineHeight: 20, color: Color.textMuted },
    searchRow: { flexDirection: "row" },
    input: { flex: 1, minHeight: 48, borderRadius: 12, borderWidth: 1, borderColor: Color.borderSubtle, paddingHorizontal: Spacing.md, fontSize: 16, color: Color.textPrimary, backgroundColor: Color.surface1 },
    examples: { gap: Spacing.sm, marginTop: Spacing.md },
    examplesLabel: { fontSize: 13, fontWeight: "600", color: Color.textMuted },
    exampleChip: { flexDirection: "row", alignItems: "center", gap: Spacing.sm, minHeight: 44, paddingHorizontal: Spacing.md, borderRadius: 12, borderWidth: 1, borderColor: Color.borderSubtle },
    exampleText: { fontSize: 15, color: Color.textPrimary, flexShrink: 1 },
    errorText: { fontSize: 14, color: Color.danger, lineHeight: 20 },
    empty: { fontSize: 14, color: Color.textMuted, textAlign: "center", marginTop: Spacing.lg },
    overviewCard: { padding: Spacing.lg, gap: Spacing.sm },
    overviewTitle: { fontSize: 17, fontWeight: "600", color: Color.textPrimary },
    overviewSub: { fontSize: 14, lineHeight: 20, color: Color.textMuted },
    waiting: { fontSize: 13, color: Color.textMuted },
    sectionLabelFirst: { fontSize: 19, fontWeight: "600", color: Color.textPrimary },
    guideTopic: { fontSize: 12, fontWeight: "600", color: Color.gold },
    sectionLabel: { fontSize: 19, fontWeight: "600", color: Color.textPrimary, marginTop: Spacing.md },
    paperCard: { padding: Spacing.md, gap: 4 },
    paperTop: { flexDirection: "row", alignItems: "flex-start", gap: Spacing.sm },
    badge: { fontSize: 13, fontWeight: "700", color: Color.gold, marginTop: 1 },
    paperTitle: { flex: 1, fontSize: 15, fontWeight: "600", color: Color.textPrimary, lineHeight: 21 },
    paperMeta: { fontSize: 13, color: Color.textMuted, lineHeight: 18 },
    openAccess: { fontSize: 12, fontWeight: "600", color: Color.success },
  })
);
