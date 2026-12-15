import { Ionicons } from "@expo/vector-icons";
import { useRouter } from "expo-router";
import { useEffect, useState } from "react";
import {
  ActivityIndicator,
  Alert,
  Pressable,
  StyleSheet,
  Text,
  TextInput,
  View,
} from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";

import { Button } from "@/components/ui/Button";
import { Card } from "@/components/ui/Card";
import { KeyboardAwareScroll } from "@/components/ui/KeyboardAwareScroll";
import { OptionPicker, type PickerOption } from "@/components/ui/OptionPicker";
import { SessionPlanExtras, SessionTick } from "@/components/ui/SessionExtras";
import { ManageTemplates, SaveSessionTemplate, UseSessionTemplate } from "@/components/ui/TrainingTemplates";
import { Radius, Spacing } from "@/constants/theme";
import { ApiError } from "@/lib/auth-context";
import { tapFeedback } from "@/lib/haptics";
import {
  useUpdateWeeklyTraining,
  useWeeklyTraining,
  type TrainingActivityType,
  type TrainingDayOfWeek,
  type TrainingIntensity,
  type TrainingTemplate,
  type TrainingTimeOfDay,
  type WeeklyTrainingSession,
} from "@/lib/queries/weekly-training";
import { cardioNamed, isActiveRecovery } from "@/lib/day-kinds";
import { makeLegacyStyles, useLegacyColors } from "@/lib/theme";
import { useHasFeature } from "@/lib/queries/profile";
import { useNutrition } from "@/lib/queries/nutrition";
import { useWorkouts } from "@/lib/queries/workouts";
import { syncTrainingReminders } from "@/lib/training-reminders";
import { sessionKcal } from "@/lib/training-week";
import { LockedScreen } from "@/components/ui/LockedScreen";

let keySeq = 0;
function nextId(): string {
  keySeq += 1;
  return `wt-${Date.now()}-${keySeq}`;
}

function newSession(dayOfWeek: TrainingDayOfWeek): WeeklyTrainingSession {
  return {
    id: nextId(),
    dayOfWeek,
    label: "",
    activityType: "gym",
    timeOfDay: null,
    intensity: null,
    estimatedDurationMins: null,
    notes: null,
    recurring: true,
    weekOf: null,
    sourceBookingId: null,
    sourceProgramId: null,
  };
}

// Monday-first display order — reads more naturally as "the week" than
// Date#getDay()'s Sunday-first numbering, which is what's actually stored.
const DAY_ORDER: TrainingDayOfWeek[] = [1, 2, 3, 4, 5, 6, 0];
const DAY_LABEL: Record<TrainingDayOfWeek, string> = {
  0: "Sunday", 1: "Monday", 2: "Tuesday", 3: "Wednesday", 4: "Thursday", 5: "Friday", 6: "Saturday",
};
const DAY_ABBR: Record<TrainingDayOfWeek, string> = {
  0: "Sun", 1: "Mon", 2: "Tue", 3: "Wed", 4: "Thu", 5: "Fri", 6: "Sat",
};

type ActivityChoice = TrainingActivityType | "recovery" | "run" | "cycle";

const ACTIVITY_OPTIONS: { value: ActivityChoice; label: string }[] = [
  { value: "gym", label: "Gym" },
  { value: "sport", label: "Sport - training" },
  { value: "match", label: "Match" },
  { value: "run", label: "Run" },
  { value: "cycle", label: "Cycle" },
  { value: "cardio", label: "Cardio" },
  { value: "recovery", label: "Active recovery" },
  { value: "rest", label: "Rest" },
  { value: "other", label: "Other" },
];

const TIME_OPTIONS: { value: TrainingTimeOfDay | null; label: string }[] = [
  { value: null, label: "Any time" },
  { value: "morning", label: "Morning" },
  { value: "afternoon", label: "Afternoon" },
  { value: "evening", label: "Evening" },
];

const INTENSITY_OPTIONS: { value: TrainingIntensity | null; label: string }[] = [
  { value: null, label: "Not sure" },
  { value: "light", label: "Light" },
  { value: "moderate", label: "Moderate" },
  { value: "heavy", label: "Heavy" },
];

// Same preset values as workout-generator.tsx's TIME_PRESETS — a familiar
// scale members already see elsewhere in the app.
const DURATION_OPTIONS: { value: number | null; label: string }[] = [
  { value: null, label: "—" },
  { value: 15, label: "15m" },
  { value: 30, label: "30m" },
  { value: 45, label: "45m" },
  { value: 60, label: "60m" },
  { value: 75, label: "75m" },
  { value: 90, label: "90m" },
  { value: 120, label: "2 hours" },
];

// The length list has "no length" (null) and numbers, and the pop-up list works on text keys.
function durationKey(value: number | null): string {
  return value === null ? "none" : String(value);
}
const DURATION_PICKER_OPTIONS: readonly PickerOption<string>[] = DURATION_OPTIONS.map((o) => ({
  value: durationKey(o.value),
  label: o.value === null ? "Not set" : o.label,
}));

// "4 sessions a week · about 4h 30m", counting a session with no length as an hour, as the calorie sums do.
function weekSummary(sessions: WeeklyTrainingSession[], weightKg: number | null | undefined): string {
  const training = sessions.filter((s) => s.activityType !== "rest");
  if (training.length === 0) return "No training planned yet.";
  const mins = training.reduce((total, s) => total + (s.estimatedDurationMins ?? 60), 0);
  const time = [Math.floor(mins / 60) ? `${Math.floor(mins / 60)}h` : "", mins % 60 ? `${mins % 60}m` : ""].filter(Boolean).join(" ");
  const kcal = training.reduce((total, s) => total + sessionKcal(s, weightKg), 0);
  return `${training.length} session${training.length === 1 ? "" : "s"} planned · about ${time}${kcal ? ` · ${kcal} kcal` : ""}`;
}

// What the tap on the calorie figure explains: the sum, with the person's own weight when it is known.
function explainCalories(weightKg: number | null | undefined) {
  const own = weightKg ? `For you, at ${Math.round(weightKg)} kg, a moderate hour comes to about ${sessionKcal({ activityType: "gym", intensity: "moderate", estimatedDurationMins: 60 }, weightKg)} kcal.` : "Add your weight in your profile and this uses your own figure.";
  Alert.alert(
    "How the calories are worked out",
    `This is the extra energy your planned sessions use on top of what your body burns at rest, so it is based on you.\n\nExtra calories = effort level x your body weight (kg) x hours trained.\n\nEffort level: light 2.5, moderate 4, heavy 5.5. A heavier person uses more for the same session, and a harder session uses more than an easy one.\n\nIf a session has no effort or length set, it counts as moderate and 60 minutes. Rest days count as zero.\n\n${own}\n\nYour calorie targets add this to your daily maintenance figure on the days you train. It is an estimate, not an exact count.`,
  );
}

function Chip({ label, active, onPress }: { label: string; active: boolean; onPress: () => void }) {
  const styles = useStyles();
  return (
    <Pressable onPress={onPress} style={[styles.chip, active && styles.chipActive]}>
      <Text style={[styles.chipText, active && styles.chipTextActive]}>{label}</Text>
    </Pressable>
  );
}

// Members set a recurring weekly pattern of when/what they train — including
// activities outside the gym (sport practice, running club) that never
// touch logged workout data — so the nutrition AI coach and staff can see
// the member's typical week. Full-replace save: the whole session list is
// sent on every "Save", matching the backend's upsert-by-userId semantics.
export default function WeeklyTrainingScreen() {
  const styles = useStyles();
  const Color = useLegacyColors();
  const router = useRouter();
  const { data, isLoading } = useWeeklyTraining();
  const allowed = useHasFeature("weeklyPlanner");
  const updateSchedule = useUpdateWeeklyTraining();

  const [sessions, setSessions] = useState<WeeklyTrainingSession[]>([]);
  const [hydrated, setHydrated] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [view, setView] = useState<"list" | "week">("week");
  // Opens on today, which is the day most likely to be wanted.
  const [selectedDay, setSelectedDay] = useState<TrainingDayOfWeek>(() => new Date().getDay() as TrainingDayOfWeek);
  const weightKg = useNutrition().data?.bodyWeightKg;
  const { data: workouts } = useWorkouts();
  const loggedDates = new Set((workouts?.sessions ?? []).map((w) => w.date.slice(0, 10)));
  const savedIds = new Set((data?.sessions ?? []).map((s) => s.id));

  // Keeps this phone's reminders in step with the saved plan.
  useEffect(() => {
    if (data) void syncTrainingReminders(data.sessions);
  }, [data]);

  useEffect(() => {
    if (hydrated || isLoading) return;
    setSessions(data?.sessions ?? []);
    setHydrated(true);
  }, [data, hydrated, isLoading]);

  function updateSession(id: string, patch: Partial<Omit<WeeklyTrainingSession, "id" | "dayOfWeek">>) {
    setSessions((prev) => prev.map((s) => (s.id === id ? { ...s, ...patch } : s)));
  }

  function removeSession(id: string) {
    tapFeedback();
    setSessions((prev) => prev.filter((s) => s.id !== id));
  }

  function addSession(day: TrainingDayOfWeek) {
    tapFeedback();
    setSessions((prev) => [...prev, newSession(day)]);
  }

  const named = (s: WeeklyTrainingSession) => ({ ...s, label: s.label.trim() || (ACTIVITY_OPTIONS.find((o) => o.value === s.activityType)?.label ?? "Session") });

  // Adds a copy of the saved session to the day; its own saved day is ignored.
  function addFromTemplate(day: TrainingDayOfWeek, template: TrainingTemplate) {
    tapFeedback();
    setError(null);
    setSessions((prev) => [...prev, ...template.sessions.map((t) => ({ ...newSession(day), ...t, dayOfWeek: day }))]);
  }

  async function handleSave() {
    setError(null);
    // A session with no title used to be silently dropped from the save
    // payload — the request "succeeded" with fewer sessions than the member
    // saw on screen, and nothing told them why it wasn't there when they
    // came back. Block the save instead and point at exactly which one needs
    // a title, jumping to its day if it's not the one currently shown.
    // A session without a name takes its type's name, so nothing is ever dropped or blocked for want of a title.
    const payload = sessions.map(named);
    try {
      await updateSchedule.mutateAsync(payload);
      // Now, not on the next visit: the screen closes straight after saving.
      await syncTrainingReminders(payload);
      tapFeedback();
      router.back();
    } catch (e) {
      setError(e instanceof ApiError ? e.message : "Could not save your weekly pattern. Please try again.");
    }
  }

  if (!allowed) return <LockedScreen title="Weekly training" icon="calendar-outline" body="Plan your training week, and your calorie targets follow it: more on training days, less on rest days." />;

  return (
    <SafeAreaView style={styles.safe} edges={["top"]}>
      <View style={styles.header}>
        <Pressable onPress={() => router.back()} hitSlop={12} style={styles.backButton} accessibilityRole="button" accessibilityLabel="Back">
          <Ionicons name="chevron-back" size={26} color={Color.textPrimary} />
        </Pressable>
        <Text style={styles.headerTitle}>Weekly training</Text>
        <View style={{ width: 36 }} />
      </View>

      {isLoading ? (
        <View style={styles.centerFill}>
          <ActivityIndicator color={Color.gold} size="large" />
        </View>
      ) : (
        <>
          <View style={styles.introBlock}>
            <Text style={styles.introText}>
              Your typical week: gym, sport, runs, anything. Your calorie targets follow it, and your coach can see it. Choose &quot;This week only&quot; for a one-off.
            </Text>
          </View>

          <View style={styles.viewToggle}>
            <Pressable onPress={() => setView("week")} style={[styles.viewToggleBtn, view === "week" && styles.viewToggleBtnActive]}>
              <Text style={[styles.viewToggleText, view === "week" && styles.viewToggleTextActive]}>Week</Text>
            </Pressable>
            <Pressable onPress={() => setView("list")} style={[styles.viewToggleBtn, view === "list" && styles.viewToggleBtnActive]}>
              <Text style={[styles.viewToggleText, view === "list" && styles.viewToggleTextActive]}>List</Text>
            </Pressable>
          </View>

          {view === "week" ? (
            <View style={styles.weekGrid}>
              {DAY_ORDER.map((day) => {
                const count = sessions.filter((s) => s.dayOfWeek === day).length;
                const isSelected = day === selectedDay;
                return (
                  <Pressable
                    key={day}
                    onPress={() => {
                      tapFeedback();
                      setSelectedDay(day);
                    }}
                    style={[styles.weekCell, isSelected && styles.weekCellSelected]}
                  >
                    <Text style={[styles.weekCellDay, isSelected && styles.weekCellDaySelected]}>{DAY_ABBR[day]}</Text>
                    {count > 0 ? (
                      <View style={styles.weekCellBadge}>
                        <Text style={styles.weekCellBadgeText}>{count}</Text>
                      </View>
                    ) : (
                      <View style={styles.weekCellBadgeEmpty} />
                    )}
                  </Pressable>
                );
              })}
            </View>
          ) : null}

          <KeyboardAwareScroll contentContainerStyle={styles.scroll}>
            <Pressable onPress={() => explainCalories(weightKg)} accessibilityRole="button" accessibilityHint="Explains how the calories are worked out">
              <Text style={styles.summary}>{weekSummary(sessions, weightKg)}  ⓘ</Text>
            </Pressable>
            {(view === "week" ? [selectedDay] : DAY_ORDER).map((day) => {
              const daySessions = sessions.filter((s) => s.dayOfWeek === day);
              return (
                <View key={day} style={styles.daySection}>
                  <View style={styles.dayHeaderRow}>
                    <Text style={styles.dayLabel}>{DAY_LABEL[day]}</Text>
                    <Pressable onPress={() => addSession(day)} style={styles.addChip}>
                      <Ionicons name="add" size={14} color={Color.brand} />
                      <Text style={styles.addChipText}>Add session</Text>
                    </Pressable>
                  </View>

                  <UseSessionTemplate onUse={(t) => addFromTemplate(day, t)} />

                  {daySessions.length === 0 ? (
                    <Text style={styles.dayEmptyText}>Nothing set</Text>
                  ) : (
                    daySessions.map((s) => (
                      <Card key={s.id} style={styles.sessionCard}>
                        <View style={styles.sessionTopRow}>
                          <TextInput
                            value={s.label}
                            onChangeText={(text) => updateSession(s.id, { label: text })}
                            placeholder="e.g. Football training"
                            placeholderTextColor={Color.textFaint}
                            style={styles.labelInput}
                          />
                          <Pressable onPress={() => removeSession(s.id)} hitSlop={10} style={styles.removeButton}>
                            <Ionicons name="trash-outline" size={16} color={Color.textFaint} />
                          </Pressable>
                        </View>

                        {s.sourceBookingId ? (
                          <Text style={styles.syncedBadge}>Synced from your booking</Text>
                        ) : null}
                        {s.sourceProgramId ? (
                          <Text style={styles.syncedBadge}>Synced from your programme</Text>
                        ) : null}

                        {savedIds.has(s.id) ? <SessionTick session={s} loggedDates={loggedDates} onMarked={(mark) => updateSession(s.id, { mark })} /> : null}

                        <OptionPicker<ActivityChoice>
                          label="Type of session"
                          title="Type of session"
                          options={ACTIVITY_OPTIONS}
                          value={isActiveRecovery(s) ? "recovery" : (cardioNamed(s) ?? s.activityType)}
                          onChange={(choice) => {
                            if (choice === "recovery") {
                              // Saved as an "other" session called Active recovery: light, about 30 minutes unless already set.
                              updateSession(s.id, { activityType: "other", intensity: "light", estimatedDurationMins: s.estimatedDurationMins ?? 30, label: s.label.trim() || "Active recovery" });
                              return;
                            }
                            if (choice === "run" || choice === "cycle") {
                              // Saved as a cardio session called Run or Cycle: moderate, 45 or 60 minutes unless already set.
                              const word = choice === "run" ? "Run" : "Cycle";
                              updateSession(s.id, { activityType: "cardio", intensity: s.intensity ?? "moderate", estimatedDurationMins: s.estimatedDurationMins ?? (choice === "run" ? 45 : 60), label: s.label.trim() && !isActiveRecovery(s) && !cardioNamed(s) ? s.label : word });
                              return;
                            }
                            // Leaving Active recovery, Run or Cycle clears its stock name so it does not follow the session around.
                            const stock = s.label.trim().toLowerCase();
                            const clearName = (isActiveRecovery(s) && stock === "active recovery") || (cardioNamed(s) && (stock === "run" || stock === "cycle")) ? { label: "" } : {};
                            // A match is usually hard and about 90 minutes; anything already chosen is left alone.
                            updateSession(s.id, choice === "match" ? { ...clearName, activityType: choice, intensity: s.intensity ?? "heavy", estimatedDurationMins: s.estimatedDurationMins ?? 90 } : { ...clearName, activityType: choice });
                          }}
                        />
                        <Text style={styles.fieldLabel}>Time of day</Text>
                        <View style={styles.chipRow}>
                          {TIME_OPTIONS.map((opt) => (
                            <Chip
                              key={opt.label}
                              label={opt.label}
                              active={s.timeOfDay === opt.value}
                              onPress={() => updateSession(s.id, { timeOfDay: opt.value })}
                            />
                          ))}
                        </View>
                        <Text style={styles.fieldLabel}>How hard</Text>
                        <View style={styles.chipRow}>
                          {INTENSITY_OPTIONS.map((opt) => (
                            <Chip
                              key={opt.label}
                              label={opt.label}
                              active={s.intensity === opt.value}
                              onPress={() => updateSession(s.id, { intensity: opt.value })}
                            />
                          ))}
                        </View>
                        <OptionPicker<string>
                          label="How long"
                          title="How long?"
                          options={DURATION_PICKER_OPTIONS}
                          value={durationKey(s.estimatedDurationMins ?? null)}
                          onChange={(key) => updateSession(s.id, { estimatedDurationMins: DURATION_OPTIONS.find((o) => durationKey(o.value) === key)?.value ?? null })}
                        />
                        {s.activityType !== "rest" && (s.intensity === null || s.estimatedDurationMins == null) ? (
                          <Text style={styles.fieldHint}>For your calories, anything not set counts as moderate and 60 minutes.</Text>
                        ) : null}
                        <SessionPlanExtras session={s} weightKg={weightKg} onChange={(patch) => updateSession(s.id, patch)} />
                        <SaveSessionTemplate session={named(s)} />
                        <View style={styles.recurringRow}>
                          <View style={styles.chipRow}>
                            <Chip label="Every week" active={s.recurring} onPress={() => updateSession(s.id, { recurring: true })} />
                            <Chip label="This week only" active={!s.recurring} onPress={() => updateSession(s.id, { recurring: false })} />
                          </View>
                          {!s.recurring ? (
                            <Text style={styles.oneOffHint}>Clears automatically after this week.</Text>
                          ) : null}
                        </View>
                      </Card>
                    ))
                  )}
                </View>
              );
            })}

            <ManageTemplates />

            {error ? <Text style={styles.errorText}>{error}</Text> : null}
          </KeyboardAwareScroll>

          <View style={styles.footer}>
            <Button title="Save" onPress={handleSave} loading={updateSchedule.isPending} />
          </View>
        </>
      )}
    </SafeAreaView>
  );
}

const useStyles = makeLegacyStyles((Color) =>
  StyleSheet.create({
    safe: { flex: 1, backgroundColor: Color.bg0 },
    header: {
      flexDirection: "row",
      alignItems: "center",
      justifyContent: "space-between",
      paddingHorizontal: Spacing.lg,
      paddingVertical: Spacing.md,
    },
    backButton: { width: 44, height: 44, borderRadius: 22, alignItems: "center", justifyContent: "center", marginLeft: -8 },
    headerTitle: { fontSize: 20, fontWeight: "600", color: Color.textPrimary, flexShrink: 1, textAlign: "center" },
    centerFill: { flex: 1, alignItems: "center", justifyContent: "center", padding: Spacing.xl },
    introBlock: { paddingHorizontal: Spacing.lg, marginBottom: Spacing.md },
    introText: { fontSize: 14, color: Color.textMuted, lineHeight: 20 },
    viewToggle: { flexDirection: "row", gap: 2, marginHorizontal: Spacing.lg, marginBottom: Spacing.md, padding: 3, borderRadius: Radius.pill, backgroundColor: Color.surface2 },
    viewToggleBtn: { flex: 1, minHeight: 38, borderRadius: Radius.pill, alignItems: "center", justifyContent: "center" },
    viewToggleBtnActive: { backgroundColor: Color.gold },
    viewToggleText: { fontSize: 14, fontWeight: "600", color: Color.textSecondary },
    viewToggleTextActive: { color: Color.goldForeground },
    weekGrid: {
      flexDirection: "row",
      justifyContent: "space-between",
      marginHorizontal: Spacing.lg,
      marginBottom: Spacing.lg,
      gap: 6,
    },
    weekCell: {
      flex: 1,
      alignItems: "center",
      paddingVertical: Spacing.sm,
      borderRadius: Radius.md,
      gap: 6,
      backgroundColor: Color.surface2,
      borderWidth: 2,
      borderColor: "transparent",
    },
    weekCellSelected: { borderColor: Color.brand, backgroundColor: Color.brandWeak },
    weekCellDay: { fontSize: 13, fontWeight: "700", color: Color.textMuted },
    weekCellDaySelected: { color: Color.brand },
    weekCellBadge: {
      minWidth: 16,
      height: 16,
      borderRadius: Radius.pill,
      backgroundColor: Color.brand,
      alignItems: "center",
      justifyContent: "center",
      paddingHorizontal: 3,
    },
    weekCellBadgeText: { fontSize: 12, fontWeight: "700", color: "#0a1526" },
    weekCellBadgeEmpty: { width: 16, height: 16 },
    scroll: { paddingHorizontal: Spacing.lg, paddingBottom: Spacing.xxl },
    daySection: { marginBottom: Spacing.lg },
    dayHeaderRow: { flexDirection: "row", justifyContent: "space-between", alignItems: "center", marginBottom: Spacing.sm },
    dayLabel: { fontSize: 13, fontWeight: "700", color: Color.textPrimary },
    addChip: { flexDirection: "row", alignItems: "center", gap: 2 },
    addChipText: { fontSize: 14, fontWeight: "600", color: Color.brand },
    dayEmptyText: { fontSize: 14, color: Color.textFaint, fontStyle: "italic" },
    sessionCard: { padding: Spacing.md, marginBottom: Spacing.sm, gap: Spacing.sm },
    summary: { fontSize: 14, fontWeight: "600", color: Color.textPrimary, marginBottom: Spacing.md, backgroundColor: Color.brandWeak, borderRadius: Radius.md, borderLeftWidth: 3, borderLeftColor: Color.brand, padding: Spacing.md },
    fieldLabel: { fontSize: 13, color: Color.textMuted, marginBottom: -2 },
    fieldHint: { fontSize: 12, color: Color.textFaint, lineHeight: 16 },
    sessionTopRow: { flexDirection: "row", alignItems: "center", gap: Spacing.sm },
    labelInput: {
      flex: 1,
      height: 40,
      borderRadius: Radius.md,
      borderWidth: 1,
      borderColor: "transparent",
      backgroundColor: Color.surface2,
      paddingHorizontal: Spacing.sm,
      fontSize: 13,
      color: Color.textPrimary,
    },
    removeButton: { padding: 4 },
    chipRow: { flexDirection: "row", flexWrap: "wrap", gap: 6 },
    chip: { borderRadius: Radius.pill, paddingHorizontal: Spacing.sm, paddingVertical: 5, backgroundColor: Color.surface2, minHeight: 40, justifyContent: "center" },
    chipActive: { backgroundColor: Color.brand },
    chipText: { fontSize: 13, fontWeight: "500", color: Color.textMuted },
    chipTextActive: { color: "#0a1526", fontWeight: "700" },
    recurringRow: { borderTopWidth: 1, borderTopColor: Color.borderSubtle, paddingTop: Spacing.sm, marginTop: 2 },
    oneOffHint: { fontSize: 13, color: Color.textFaint, marginTop: 6, fontStyle: "italic" },
    syncedBadge: { fontSize: 13, color: Color.gold, marginBottom: 4 },
    errorText: { fontSize: 14, color: Color.warning, textAlign: "center", marginTop: Spacing.sm },
    footer: { padding: Spacing.lg, borderTopWidth: 1, borderTopColor: Color.borderSubtle },
  })
);
