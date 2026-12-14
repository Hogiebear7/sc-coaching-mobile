import { Ionicons } from "@expo/vector-icons";
import { useRouter } from "expo-router";
import { Alert, Pressable, StyleSheet, Text, View } from "react-native";

import { TimeField } from "@/components/ui/TimeField";
import { Radius, Spacing } from "@/constants/theme";
import { selectionFeedback, tapFeedback } from "@/lib/haptics";
import { useMarkSession, type WeeklyTrainingSession } from "@/lib/queries/weekly-training";
import { ensureReminderPermission } from "@/lib/targets/reminders";
import { makeLegacyStyles, useLegacyColors } from "@/lib/theme";
import { dateThisWeek, sessionKcal } from "@/lib/training-week";

// Start time with its reminder, what the session is worth in calories, and the match-day drink.
export function SessionPlanExtras({
  session,
  weightKg,
  onChange,
}: {
  session: WeeklyTrainingSession;
  weightKg: number | null | undefined;
  onChange: (patch: Partial<WeeklyTrainingSession>) => void;
}) {
  const styles = useStyles();
  const Color = useLegacyColors();
  const router = useRouter();
  if (session.activityType === "rest") return null;
  const kcal = sessionKcal(session, weightKg);

  async function toggleReminder() {
    selectionFeedback();
    if (session.remind) return onChange({ remind: false });
    if (await ensureReminderPermission()) onChange({ remind: true });
    else Alert.alert("Notifications are off", "Turn on notifications for the app in your phone settings to get reminders.");
  }

  return (
    <View style={{ gap: Spacing.sm }}>
      {session.startTime ? (
        <>
          <View style={styles.row}>
            <View style={{ flex: 1 }}>
              <TimeField label="Start time" value={session.startTime} onChange={(startTime) => onChange({ startTime })} />
            </View>
            <Pressable onPress={() => onChange({ startTime: null, remind: false })} style={styles.icon} accessibilityRole="button" accessibilityLabel="Remove start time">
              <Ionicons name="close" size={18} color={Color.textFaint} />
            </Pressable>
          </View>
          <Pressable onPress={toggleReminder} style={styles.check} accessibilityRole="checkbox" accessibilityState={{ checked: !!session.remind }}>
            <Ionicons name={session.remind ? "checkbox" : "square-outline"} size={22} color={session.remind ? Color.brand : Color.textFaint} />
            <Text style={styles.text}>Remind me an hour before</Text>
          </Pressable>
        </>
      ) : (
        <Pressable onPress={() => { tapFeedback(); onChange({ startTime: "18:00" }); }} style={styles.check} accessibilityRole="button">
          <Ionicons name="time-outline" size={18} color={Color.brand} />
          <Text style={styles.link}>Add a start time and reminder</Text>
        </Pressable>
      )}

      {kcal ? (
        <View style={styles.kcal}>
          <Ionicons name="flame" size={16} color={Color.brand} />
          <Text style={styles.text}>Adds about {kcal} kcal to your week</Text>
        </View>
      ) : null}

      {session.activityType === "match" ? (
        <Pressable onPress={() => router.push("/drink-calculator")} style={styles.check} accessibilityRole="button">
          <Ionicons name="water-outline" size={18} color={Color.brand} />
          <Text style={styles.link}>Match day: mix your sports drink</Text>
        </Pressable>
      ) : null}
    </View>
  );
}

// Done or skipped for this week, once the day has arrived. A workout logged that day counts as done until the member says otherwise.
export function SessionTick({
  session,
  loggedDates,
  onMarked,
}: {
  session: WeeklyTrainingSession;
  loggedDates: Set<string>;
  onMarked: (mark: WeeklyTrainingSession["mark"]) => void;
}) {
  const styles = useStyles();
  const Color = useLegacyColors();
  const markSession = useMarkSession();
  const now = new Date();
  const date = dateThisWeek(session.dayOfWeek, now);
  if (session.activityType === "rest" || date > dateThisWeek(now.getDay(), now)) return null;
  const logged = loggedDates.has(date);
  const status = session.mark?.status ?? (logged ? "done" : null);

  function choose(next: "done" | "skipped") {
    selectionFeedback();
    markSession.mutate(
      { sessionId: session.id, status: session.mark?.status === next ? null : next },
      { onSuccess: (r) => onMarked(r.mark), onError: (e) => Alert.alert("Couldn't save that", e instanceof Error ? e.message : "Try again.") }
    );
  }

  return (
    <View style={{ gap: 4 }}>
      <View style={styles.tickRow}>
        {(["done", "skipped"] as const).map((value) => {
          const on = status === value;
          return (
            <Pressable key={value} onPress={() => choose(value)} style={[styles.tick, on && styles.tickOn]} accessibilityRole="radio" accessibilityState={{ selected: on }}>
              <Ionicons name={value === "done" ? "checkmark" : "close"} size={16} color={on ? "#0a1526" : Color.textMuted} />
              <Text style={[styles.tickText, on && styles.tickTextOn]}>{value === "done" ? "Done" : "Skipped"}</Text>
            </Pressable>
          );
        })}
      </View>
      {logged && !session.mark ? <Text style={styles.hint}>You logged a workout that day.</Text> : null}
    </View>
  );
}

const useStyles = makeLegacyStyles((Color) =>
  StyleSheet.create({
    row: { flexDirection: "row", alignItems: "flex-end", gap: Spacing.xs },
    icon: { width: 44, height: 50, alignItems: "center", justifyContent: "center" },
    check: { flexDirection: "row", alignItems: "center", gap: Spacing.sm, minHeight: 44 },
    text: { fontSize: 14, color: Color.textSecondary },
    link: { fontSize: 14, fontWeight: "600", color: Color.brand },
    kcal: { flexDirection: "row", alignItems: "center", gap: 6, alignSelf: "flex-start", backgroundColor: Color.brandWeak, borderRadius: Radius.pill, paddingHorizontal: Spacing.md, paddingVertical: 6 },
    tickRow: { flexDirection: "row", gap: Spacing.sm },
    tick: { flex: 1, flexDirection: "row", alignItems: "center", justifyContent: "center", gap: 6, minHeight: 44, borderRadius: Radius.pill, backgroundColor: Color.surface2 },
    tickOn: { backgroundColor: Color.brand },
    tickText: { fontSize: 14, fontWeight: "600", color: Color.textMuted },
    tickTextOn: { color: "#0a1526" },
    hint: { fontSize: 12, color: Color.textFaint },
  })
);
