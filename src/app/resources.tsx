import { Ionicons } from "@expo/vector-icons";
import { useQuery } from "@tanstack/react-query";
import { useRouter } from "expo-router";
import { Pressable, ScrollView, StyleSheet, Text, View } from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";

import { Spacing } from "@/constants/theme";
import { fetchGuides } from "@/lib/queries/resources";
import { makeLegacyStyles, useAppTheme, useLegacyColors } from "@/lib/theme";

// The Resources front door: two clear choices, each in a trimmed box (gold in dark mode, blue in light mode). Owner decision 2026-12-17.
type DoorHref = "/resources-guides" | "/resources-research";

function DoorCard({ icon, title, sub, href, trim, onOpen }: { icon: keyof typeof Ionicons.glyphMap; title: string; sub: string; href: DoorHref; trim: string; onOpen: (href: DoorHref) => void }) {
  const styles = useStyles();
  const Color = useLegacyColors();
  return (
    <Pressable onPress={() => onOpen(href)} accessibilityRole="button" accessibilityLabel={`${title}. ${sub}`} style={[styles.door, { borderColor: trim }]}>
      <View style={[styles.iconWrap, { backgroundColor: Color.surface2 }]}>
        <Ionicons name={icon} size={22} color={trim} />
      </View>
      <Text style={styles.doorTitle}>{title}</Text>
      <Text style={styles.doorSub}>{sub}</Text>
      <View style={styles.openRow}>
        <Text style={[styles.openText, { color: trim }]}>Open</Text>
        <Ionicons name="arrow-forward" size={16} color={trim} />
      </View>
    </Pressable>
  );
}

export default function ResourcesScreen() {
  const styles = useStyles();
  const Color = useLegacyColors();
  const { scheme } = useAppTheme();
  const router = useRouter();
  const trim = scheme === "light" ? Color.accentData : Color.brand;

  const guidesQuery = useQuery({ queryKey: ["resources", "guides"], queryFn: fetchGuides, staleTime: 10 * 60_000 });
  const guideCount = guidesQuery.data?.guides.length ?? 0;

  return (
    <SafeAreaView style={styles.safe} edges={["top"]}>
      <View style={styles.header}>
        <Pressable onPress={() => router.back()} hitSlop={12} style={styles.backButton} accessibilityRole="button" accessibilityLabel="Back">
          <Ionicons name="chevron-back" size={26} color={Color.textPrimary} />
        </Pressable>
        <Text style={styles.headerTitle}>Resources</Text>
        <View style={{ width: 36 }} />
      </View>
      <ScrollView contentContainerStyle={styles.scroll}>
        {guideCount > 0 ? <DoorCard trim={trim} onOpen={(h) => router.push(h)} icon="book-outline" title="S&C guides" sub={`${guideCount} short guides from our coaches`} href="/resources-guides" /> : null}
        <DoorCard trim={trim} onOpen={(h) => router.push(h)} icon="flask-outline" title="Research papers" sub="Search the science, with plain-English summaries" href="/resources-research" />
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
    scroll: { padding: Spacing.lg, paddingBottom: Spacing.xxl, gap: Spacing.lg },
    door: { borderWidth: 1, borderRadius: 16, padding: Spacing.lg, gap: 6, backgroundColor: Color.surface1 },
    iconWrap: { width: 40, height: 40, borderRadius: 10, alignItems: "center", justifyContent: "center", marginBottom: Spacing.sm },
    doorTitle: { fontSize: 20, fontWeight: "600", color: Color.textPrimary },
    doorSub: { fontSize: 14, lineHeight: 20, color: Color.textMuted },
    openRow: { flexDirection: "row", alignItems: "center", gap: 6, marginTop: Spacing.md },
    openText: { fontSize: 14, fontWeight: "600" },
  })
);
