import { Ionicons } from "@expo/vector-icons";
import { useQuery } from "@tanstack/react-query";
import { useRouter } from "expo-router";
import * as WebBrowser from "expo-web-browser";
import { ActivityIndicator, Pressable, ScrollView, StyleSheet, Text, View } from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";

import { Button } from "@/components/ui/Button";
import { Card } from "@/components/ui/Card";
import { API_BASE_URL } from "@/constants/config";
import { Spacing } from "@/constants/theme";
import { fetchGuides } from "@/lib/queries/resources";
import { guideUrl, type Guide } from "@/lib/resources-format";
import { makeLegacyStyles, useLegacyColors } from "@/lib/theme";
import { CAN_SELL_DIGITAL_PLAN, DIGITAL_PLAN_ROUTE, notInPlanCopy } from "@/lib/upsell-config";

export default function ResourcesGuidesScreen() {
  const styles = useStyles();
  const Color = useLegacyColors();
  const router = useRouter();

  const guidesQuery = useQuery({ queryKey: ["resources", "guides"], queryFn: fetchGuides, staleTime: 10 * 60_000 });
  const guides = guidesQuery.data?.guides ?? [];
  const guidesLocked = guidesQuery.data?.locked ?? false;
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
        {guides.map((g) => (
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
      </ScrollView>
    </SafeAreaView>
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
    errorText: { fontSize: 14, color: Color.danger, lineHeight: 20 },
    card: { padding: Spacing.md, gap: 4 },
    top: { flexDirection: "row", alignItems: "flex-start", gap: Spacing.sm },
    title: { flex: 1, fontSize: 15, fontWeight: "600", color: Color.textPrimary, lineHeight: 21 },
    meta: { fontSize: 13, color: Color.textMuted, lineHeight: 18 },
    topic: { fontSize: 12, fontWeight: "600", color: Color.gold },
  })
);
