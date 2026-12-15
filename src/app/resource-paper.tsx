import { Ionicons } from "@expo/vector-icons";
import { useMutation, useQuery } from "@tanstack/react-query";
import { useLocalSearchParams, useRouter } from "expo-router";
import { ActivityIndicator, Linking, Pressable, ScrollView, StyleSheet, Text, View } from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";

import { AiSummaryCard } from "@/components/resources/AiSummaryCard";
import { Button } from "@/components/ui/Button";
import { Spacing } from "@/constants/theme";
import { hasAccess } from "@/lib/member-access";
import { useMemberAccess } from "@/lib/queries/profile";
import { fetchPaper, summarisePaper } from "@/lib/queries/resources";
import { journalLine } from "@/lib/resources-format";
import { makeLegacyStyles, useLegacyColors } from "@/lib/theme";
import { CAN_SELL_DIGITAL_PLAN, DIGITAL_PLAN_ROUTE, notInPlanCopy } from "@/lib/upsell-config";

export default function ResourcePaperScreen() {
  const styles = useStyles();
  const Color = useLegacyColors();
  const router = useRouter();
  const { id } = useLocalSearchParams<{ id?: string }>();
  const access = useMemberAccess();
  const canSummarise = hasAccess(access, "paperSummaries");

  const paper = useQuery({ queryKey: ["resource-paper", id], queryFn: () => fetchPaper(id as string), enabled: !!id, staleTime: 10 * 60 * 1000 });
  const summary = useMutation({ mutationFn: () => summarisePaper(id as string) });

  const p = paper.data;

  return (
    <SafeAreaView style={styles.safe} edges={["top"]}>
      <View style={styles.header}>
        <Pressable onPress={() => router.back()} hitSlop={12} style={styles.backButton} accessibilityRole="button" accessibilityLabel="Back">
          <Ionicons name="chevron-back" size={26} color={Color.textPrimary} />
        </Pressable>
        <Text style={styles.headerTitle}>Paper</Text>
        <View style={{ width: 36 }} />
      </View>

      {paper.isLoading ? (
        <View style={styles.centerWrap}>
          <ActivityIndicator color={Color.textMuted} />
        </View>
      ) : paper.isError || !p ? (
        <View style={styles.centerWrap}>
          <Text style={styles.errorText}>{paper.error instanceof Error ? paper.error.message : "This paper could not be opened."}</Text>
          <Button title="Try again" onPress={() => paper.refetch()} variant="secondary" style={{ marginTop: Spacing.md }} />
        </View>
      ) : (
        <ScrollView contentContainerStyle={styles.scroll}>
          <Text style={styles.title}>{p.title}</Text>
          {p.authors ? <Text style={styles.meta}>{p.authors}</Text> : null}
          {journalLine(p) ? <Text style={styles.meta}>{journalLine(p)}</Text> : null}
          {p.openAccess ? <Text style={styles.openAccess}>Free to read in full</Text> : null}

          {canSummarise ? (
            <Button title={summary.data ? "Summary below" : "Explain this paper in plain English"} onPress={() => summary.mutate()} loading={summary.isPending} disabled={!p.abstract || !!summary.data} />
          ) : (
            <>
              <Text style={styles.meta}>{notInPlanCopy("Plain-English summaries")}</Text>
              {CAN_SELL_DIGITAL_PLAN ? <Button title="See the App Subscription" onPress={() => router.push(DIGITAL_PLAN_ROUTE as never)} variant="secondary" /> : null}
            </>
          )}
          {summary.isError ? <Text style={styles.errorText}>{summary.error instanceof Error ? summary.error.message : "That summary could not be written."}</Text> : null}
          {summary.data ? <AiSummaryCard title="PLAIN-ENGLISH SUMMARY" text={summary.data} /> : null}

          <Text style={styles.sectionLabel}>Abstract</Text>
          <Text style={styles.abstract}>{p.abstract ?? "This paper has no abstract on PubMed. Open it to read it."}</Text>

          <Button title="Open the full paper" onPress={() => Linking.openURL(p.url).catch(() => {})} variant="secondary" />
          <Text style={styles.source}>Source: Europe PMC / PubMed. Results are research findings, not personal advice.</Text>
        </ScrollView>
      )}
    </SafeAreaView>
  );
}

const useStyles = makeLegacyStyles((Color) =>
  StyleSheet.create({
    safe: { flex: 1, backgroundColor: Color.bg0 },
    header: { flexDirection: "row", alignItems: "center", justifyContent: "space-between", paddingHorizontal: Spacing.lg, paddingVertical: Spacing.md },
    backButton: { width: 44, height: 44, borderRadius: 22, alignItems: "center", justifyContent: "center", marginLeft: -8 },
    headerTitle: { fontSize: 20, fontWeight: "600", color: Color.textPrimary, flexShrink: 1, textAlign: "center" },
    centerWrap: { flex: 1, alignItems: "center", justifyContent: "center", padding: Spacing.xl },
    errorText: { fontSize: 14, color: Color.danger, textAlign: "center", lineHeight: 20 },
    scroll: { padding: Spacing.lg, paddingBottom: Spacing.xxl, gap: Spacing.md },
    title: { fontSize: 20, fontWeight: "700", color: Color.textPrimary, lineHeight: 27 },
    meta: { fontSize: 14, color: Color.textMuted, lineHeight: 20 },
    openAccess: { fontSize: 13, fontWeight: "600", color: Color.success },
    sectionLabel: { fontSize: 19, fontWeight: "600", color: Color.textPrimary, marginTop: Spacing.md },
    abstract: { fontSize: 15, lineHeight: 23, color: Color.textPrimary },
    source: { fontSize: 12, color: Color.textMuted, lineHeight: 17 },
  })
);
