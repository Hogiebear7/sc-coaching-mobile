import { Ionicons } from "@expo/vector-icons";
import { useRouter } from "expo-router";
import { useMemo, useState } from "react";
import { ActivityIndicator, Pressable, ScrollView, StyleSheet, Text, View } from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";

import { PillButton } from "@/components/app/primitives";
import { formatDateDisplay } from "@/components/ui/DateField";
import { AppRadius, AppSpace } from "@/constants/theme";
import { selectionFeedback, successFeedback } from "@/lib/haptics";
import { clampWeight, formatKg, goalGapLabel } from "@/lib/onboarding";
import { useBodyWeightLogs, useLogBodyWeight } from "@/lib/queries/body-weight";
import { useGoalTimeline } from "@/lib/queries/goal-timeline";
import { useMyNutritionTarget } from "@/lib/queries/nutrition-diary";
import { makeStyles, useAppTheme } from "@/lib/theme";
import { todayDateString } from "@/lib/workout-formatters";

// "My plan": where a member who has already set up their plan lands from More. Shows progress toward the goal and lets them check in (weigh-in),
// instead of asking the set-up questions again. "Change my plan" opens the set-up screen, prefilled.
export default function MyPlanScreen() {
  const router = useRouter();
  const styles = useStyles();
  const { colors } = useAppTheme();
  const { data: timeline, isLoading } = useGoalTimeline();
  const { data: logs } = useBodyWeightLogs();
  const { data: target } = useMyNutritionTarget();
  const logWeight = useLogBodyWeight();

  const sorted = useMemo(() => [...(logs ?? [])].sort((a, b) => a.date.localeCompare(b.date)), [logs]);
  const start = sorted[0]?.weightKg ?? timeline?.currentWeightKg ?? null;
  const now = sorted.length ? sorted[sorted.length - 1].weightKg : timeline?.currentWeightKg ?? null;
  const goal = timeline?.goalWeightKg ?? null;
  const today = todayDateString();
  const loggedToday = sorted.some((l) => l.date === today);

  const [entry, setEntry] = useState<number | null>(null);
  const [saved, setSaved] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const entryKg = entry ?? (now != null ? clampWeight(now) : 75);

  let pct: number | null = null;
  if (start != null && now != null && goal != null && Math.abs(goal - start) >= 0.1) {
    pct = Math.max(0, Math.min(1, (start - now) / (start - goal)));
  }
  const reached = goal != null && now != null && Math.abs(goal - now) < 0.3;
  const toGo = goal != null && now != null ? goalGapLabel(now, goal) : null;
  const wt = timeline?.weightTimeline ?? null;
  const targetDate = timeline?.goalTargetDate ?? null;

  function step(d: number) {
    selectionFeedback();
    setSaved(false);
    setEntry(clampWeight(entryKg + d));
  }

  function save() {
    setError(null);
    logWeight.mutate(
      { date: today, weightKg: entryKg },
      {
        onSuccess: () => {
          successFeedback();
          setSaved(true);
          setEntry(null);
        },
        onError: () => setError("Could not save your weight. Check your connection and try again."),
      }
    );
  }

  return (
    <SafeAreaView style={styles.safe} edges={["top", "bottom"]}>
      <View style={styles.nav}>
        <Pressable onPress={() => router.back()} style={styles.navBtn} accessibilityRole="button" accessibilityLabel="Back">
          <Ionicons name="chevron-back" size={26} color={colors.text} />
        </Pressable>
        <Text style={styles.navTitle}>My plan</Text>
        <View style={styles.navBtn} />
      </View>
      {isLoading ? (
        <ActivityIndicator style={{ marginTop: 40 }} color={colors.text} />
      ) : (
        <ScrollView contentContainerStyle={styles.scroll}>
          <View style={styles.card}>
            <Text style={styles.cardLabel}>Your goal</Text>
            <Text style={styles.big}>{goal != null ? `${formatKg(goal)} kg` : "Not set"}</Text>
            {toGo ? <Text style={styles.sub}>{reached ? "You are at your goal weight." : toGo}</Text> : null}
            {pct != null ? (
              <>
                <View style={styles.track} accessibilityLabel={`${Math.round(pct * 100)} percent of the way`}>
                  <View style={[styles.fill, { width: `${Math.round(pct * 100)}%` }]} />
                </View>
                <View style={styles.trackLabels}>
                  <Text style={styles.small}>Start {start != null ? formatKg(start) : "–"} kg</Text>
                  <Text style={styles.small}>Now {now != null ? formatKg(now) : "–"} kg</Text>
                  <Text style={styles.small}>Goal {goal != null ? formatKg(goal) : "–"} kg</Text>
                </View>
              </>
            ) : null}
          </View>

          <View style={styles.tiles}>
            <View style={styles.tile}>
              <Text style={styles.tileValue}>{targetDate ? formatDateDisplay(targetDate) : "Open"}</Text>
              <Text style={styles.small}>Target date</Text>
            </View>
            <View style={styles.tile}>
              <Text style={styles.tileValue}>{target?.calories != null ? `${Math.round(target.calories)}` : "–"}</Text>
              <Text style={styles.small}>Calories a day</Text>
            </View>
          </View>
          {wt?.projectedDateAtCurrentTrend ? (
            <Text style={styles.note}>At your current pace you would reach your goal around {formatDateDisplay(wt.projectedDateAtCurrentTrend)}.</Text>
          ) : null}

          <View style={styles.card}>
            <Text style={styles.cardLabel}>Check in</Text>
            <Text style={styles.sub}>{loggedToday ? "You have weighed in today. You can update it." : "Log today's weight to keep your plan and calorie target on track."}</Text>
            <View style={styles.dialRow}>
              <Pressable onPress={() => step(-0.5)} style={styles.dialBtn} accessibilityRole="button" accessibilityLabel="Decrease weight">
                <Ionicons name="remove" size={26} color={colors.text} />
              </Pressable>
              <Text style={styles.dialValue}>
                {formatKg(entryKg)}
                <Text style={styles.dialUnit}> kg</Text>
              </Text>
              <Pressable onPress={() => step(0.5)} style={styles.dialBtn} accessibilityRole="button" accessibilityLabel="Increase weight">
                <Ionicons name="add" size={26} color={colors.text} />
              </Pressable>
            </View>
            <PillButton title={logWeight.isPending ? "Saving…" : saved ? "Saved" : "Log weight"} onPress={save} style={{ marginTop: 14 }} />
            {error ? <Text style={styles.error}>{error}</Text> : null}
          </View>

          {sorted.length ? (
            <View style={styles.card}>
              <Text style={styles.cardLabel}>Recent weigh-ins</Text>
              {sorted.slice(-5).reverse().map((l) => (
                <View key={l.id} style={styles.logRow}>
                  <Text style={styles.logDate}>{formatDateDisplay(l.date)}</Text>
                  <Text style={styles.logVal}>{formatKg(l.weightKg)} kg</Text>
                </View>
              ))}
              <Pressable onPress={() => router.push("/weight-trend")} accessibilityRole="button" style={styles.link}>
                <Text style={styles.linkText}>See weight trend</Text>
                <Ionicons name="chevron-forward" size={16} color={colors.textMuted} />
              </Pressable>
            </View>
          ) : null}

          <Pressable onPress={() => router.push("/(tabs)/recovery")} accessibilityRole="button" style={styles.row}>
            <Ionicons name="heart-outline" size={22} color={colors.text} />
            <View style={{ flex: 1 }}>
              <Text style={styles.rowTitle}>Today&apos;s recovery check-in</Text>
              <Text style={styles.small}>Sleep, soreness and fatigue in 20 seconds</Text>
            </View>
            <Ionicons name="chevron-forward" size={18} color={colors.textMuted} />
          </Pressable>

          <PillButton title="Change my plan" variant="secondary" onPress={() => router.push("/onboarding")} style={{ marginTop: 18 }} />
        </ScrollView>
      )}
    </SafeAreaView>
  );
}

const useStyles = makeStyles((c) =>
  StyleSheet.create({
    safe: { flex: 1, backgroundColor: c.bg },
    nav: { flexDirection: "row", alignItems: "center", justifyContent: "space-between", paddingHorizontal: 8, height: 56 },
    navBtn: { width: 44, height: 44, alignItems: "center", justifyContent: "center" },
    navTitle: { fontSize: 18, fontWeight: "600", color: c.text },
    scroll: { paddingHorizontal: AppSpace.gutter, paddingTop: 8, paddingBottom: 32, gap: 12 },
    card: { backgroundColor: c.surface, borderRadius: AppRadius.card, padding: 18 },
    cardLabel: { fontSize: 15, color: c.textSecondary },
    big: { fontSize: 44, fontWeight: "600", color: c.text, marginTop: 4, fontVariant: ["tabular-nums"] },
    sub: { fontSize: 15, color: c.textSecondary, marginTop: 4, lineHeight: 21 },
    small: { fontSize: 13, color: c.textSecondary },
    note: { fontSize: 14, color: c.textSecondary, lineHeight: 20 },
    track: { height: 8, borderRadius: 4, backgroundColor: c.control, marginTop: 16, overflow: "hidden" },
    fill: { height: "100%", borderRadius: 4, backgroundColor: c.success },
    trackLabels: { flexDirection: "row", justifyContent: "space-between", marginTop: 8 },
    tiles: { flexDirection: "row", gap: 10 },
    tile: { flex: 1, backgroundColor: c.surface, borderRadius: AppRadius.card, padding: 16 },
    tileValue: { fontSize: 22, fontWeight: "600", color: c.text, fontVariant: ["tabular-nums"] },
    dialRow: { flexDirection: "row", alignItems: "center", justifyContent: "space-between", marginTop: 14 },
    dialBtn: { width: 56, height: 56, borderRadius: 28, backgroundColor: c.control, alignItems: "center", justifyContent: "center" },
    dialValue: { fontSize: 40, fontWeight: "600", color: c.text, fontVariant: ["tabular-nums"] },
    dialUnit: { fontSize: 18, fontWeight: "400", color: c.textSecondary },
    error: { fontSize: 14, color: c.danger, marginTop: 10 },
    logRow: { flexDirection: "row", justifyContent: "space-between", paddingVertical: 10, borderBottomWidth: StyleSheet.hairlineWidth, borderBottomColor: c.hairline },
    logDate: { fontSize: 15, color: c.text },
    logVal: { fontSize: 15, fontWeight: "600", color: c.text, fontVariant: ["tabular-nums"] },
    link: { flexDirection: "row", alignItems: "center", justifyContent: "center", gap: 4, marginTop: 12, minHeight: 36 },
    linkText: { fontSize: 15, color: c.textSecondary, textDecorationLine: "underline" },
    row: { flexDirection: "row", alignItems: "center", gap: 14, backgroundColor: c.surface, borderRadius: AppRadius.card, padding: 16 },
    rowTitle: { fontSize: 16, fontWeight: "600", color: c.text },
  })
);
