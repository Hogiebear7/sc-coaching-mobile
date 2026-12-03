import { Ionicons } from "@expo/vector-icons";
import { useLocalSearchParams, useRouter } from "expo-router";
import AsyncStorage from "@react-native-async-storage/async-storage";
import { useEffect, useState } from "react";
import { ActivityIndicator, Alert, Modal, Pressable, StyleSheet, Text, TextInput, View } from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";

import { Button } from "@/components/ui/Button";
import { KeyboardAwareScroll } from "@/components/ui/KeyboardAwareScroll";
import { MonthDatePicker } from "@/components/ui/MonthDatePicker";
import { Stepper } from "@/components/ui/Stepper";
import { TimeWheelPicker } from "@/components/ui/TimeWheelPicker";
import { useAuth } from "@/lib/auth-context";
import { CLASS_COLOURS, isColour, MAX_DESCRIPTION, MAX_PLACE } from "@/lib/class-details";
import { useGymBranding } from "@/lib/gym-branding";
import { Radius, Spacing } from "@/constants/theme";
import { ApiError } from "@/lib/api-client";
import { tapFeedback } from "@/lib/haptics";
import {
  useDeleteClass,
  useSaveClass,
  useStaffClassCategories,
  useStaffClasses,
  useStopClassSeries,
} from "@/lib/queries/staff";
import { makeLegacyStyles, useLegacyColors } from "@/lib/theme";
import { BlurBackdrop } from "@/components/ui/BlurBackdrop";

const WEEKDAYS = [
  { value: 1, label: "Mon" },
  { value: 2, label: "Tue" },
  { value: 3, label: "Wed" },
  { value: 4, label: "Thu" },
  { value: 5, label: "Fri" },
  { value: 6, label: "Sat" },
  { value: 0, label: "Sun" },
];

// A curated set of common class start times as tap targets — the raw text
// field below still covers anything else, so this is a convenience, not a
// constraint.
const QUICK_TIMES = ["06:00", "07:00", "09:00", "12:00", "17:00", "18:00", "19:00"];

function pad(n: number): string {
  return String(n).padStart(2, "0");
}
function isoOf(d: Date): string {
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
}
function addDays(base: Date, days: number): Date {
  const d = new Date(base);
  d.setDate(d.getDate() + days);
  return d;
}
function isValidDate(v: string): boolean {
  return /^\d{4}-\d{2}-\d{2}$/.test(v) && !Number.isNaN(new Date(`${v}T00:00:00`).getTime());
}
function isValidTime(v: string): boolean {
  return /^([01]\d|2[0-3]):[0-5]\d$/.test(v);
}
// The API, MonthDatePicker, and Today/Tomorrow comparisons all work in ISO
// (YYYY-MM-DD) — these two convert at the boundary so the text fields can
// display/accept DD-MM-YYYY without that spreading through the rest of the
// screen.
function isoToDisplay(iso: string): string {
  const m = iso.match(/^(\d{4})-(\d{2})-(\d{2})$/);
  return m ? `${m[3]}-${m[2]}-${m[1]}` : iso;
}
function displayToIso(display: string): string | null {
  const m = display.trim().match(/^(\d{2})-(\d{2})-(\d{4})$/);
  if (!m) return null;
  const iso = `${m[3]}-${m[2]}-${m[1]}`;
  return isValidDate(iso) ? iso : null;
}

export default function ClassEditorScreen() {
  const styles = useStyles();
  const Color = useLegacyColors();
  const router = useRouter();
  const { classId } = useLocalSearchParams<{ classId?: string }>();
  const isEditing = !!classId;

  // No dedicated GET-by-id route exists server-side — the web app edits
  // client-side from its full list too, so this reuses the same cached
  // list the Classes tab already fetched rather than adding a new endpoint.
  const { data: classes, isLoading: classesLoading } = useStaffClasses();
  const { data: categories } = useStaffClassCategories();
  const saveClass = useSaveClass();
  const deleteClass = useDeleteClass();
  const stopSeries = useStopClassSeries();

  const existing = isEditing ? classes?.find((c) => c.id === classId) : undefined;

  const [title, setTitle] = useState("");
  const [category, setCategory] = useState("");
  // Displayed/typed in DD-MM-YYYY; isoToDisplay/displayToIso convert at the
  // boundary wherever ISO is actually needed (API payload, MonthDatePicker,
  // Today/Tomorrow comparisons) — see the comment on those functions above.
  const [dateText, setDateText] = useState(isoToDisplay(isoOf(new Date())));
  const [startTime, setStartTime] = useState("");
  const [durationMins, setDurationMins] = useState(60);
  const [capacity, setCapacity] = useState(12);
  const [description, setDescription] = useState("");
  const [place, setPlace] = useState("");
  const [colour, setColour] = useState("");
  const branding = useGymBranding();
  const [repeat, setRepeat] = useState<"none" | "weekly">("none");
  const [weekdays, setWeekdays] = useState<number[]>([]);
  const [endDateText, setEndDateText] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [calendarOpen, setCalendarOpen] = useState(false);
  const [endCalendarOpen, setEndCalendarOpen] = useState(false);
  const [timeOpen, setTimeOpen] = useState(false);
  const [wheelSecs, setWheelSecs] = useState(9 * 3600);

  // New classes start from the coach's own length and capacity, if they have saved them (kept per person on this phone for now).
  const { user: authUser } = useAuth();
  const defaultsKey = authUser ? `class-defaults-v1-${authUser.id}` : null;
  const [defaultsSaved, setDefaultsSaved] = useState<{ durationMins: number; capacity: number } | null>(null);
  useEffect(() => {
    if (!defaultsKey) return;
    let cancelled = false;
    AsyncStorage.getItem(defaultsKey)
      .then((raw) => {
        if (cancelled || !raw) return;
        const d = JSON.parse(raw) as { durationMins?: number; capacity?: number };
        if (typeof d.durationMins === "number" && typeof d.capacity === "number") {
          setDefaultsSaved({ durationMins: d.durationMins, capacity: d.capacity });
          if (!isEditing) {
            setDurationMins(d.durationMins);
            setCapacity(d.capacity);
          }
        }
      })
      .catch(() => {});
    return () => {
      cancelled = true;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [defaultsKey]);
  function saveDefaults() {
    if (!defaultsKey) return;
    tapFeedback();
    const d = { durationMins, capacity };
    AsyncStorage.setItem(defaultsKey, JSON.stringify(d)).catch(() => {});
    setDefaultsSaved(d);
  }

  const dateIso = displayToIso(dateText);
  const endDateIso = displayToIso(endDateText);

  // Fires once the matched class actually loads (id transitions from
  // undefined to a real value) — not on every refetch, so it doesn't stomp
  // on in-progress edits if the list silently revalidates in the background.
  useEffect(() => {
    if (!existing) return;
    setTitle(existing.title);
    setCategory(existing.category);
    setDateText(isoToDisplay(existing.date));
    setStartTime(existing.startTime);
    setDurationMins(existing.durationMins);
    setCapacity(existing.capacity);
    setDescription(existing.description ?? "");
    setPlace(existing.location ?? "");
    setColour(existing.colour ?? "");
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [existing?.id]);

  useEffect(() => {
    if (!isEditing && !category && categories && categories.length > 0) {
      setCategory(categories[0].slug);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [categories, isEditing]);

  function toggleWeekday(v: number) {
    tapFeedback();
    setWeekdays((prev) => (prev.includes(v) ? prev.filter((d) => d !== v) : [...prev, v].sort()));
  }

  async function handleSave() {
    setError(null);
    if (!title.trim()) return setError("Class name is required.");
    if (!category) return setError("Pick a category.");
    // Validated fresh from what's actually displayed (dateText/endDateText),
    // not a possibly-stale derived value — see the comment on
    // isoToDisplay/displayToIso above.
    if (!dateIso) return setError("Date must be in DD-MM-YYYY format.");
    if (!isValidTime(startTime)) return setError("Start time must be in HH:MM (24-hour) format.");
    if (repeat === "weekly" && weekdays.length === 0) return setError("Pick at least one day for a repeating class.");
    if (repeat === "weekly" && endDateText.trim() && !endDateIso) {
      return setError("End date must be in DD-MM-YYYY format.");
    }

    try {
      await saveClass.mutateAsync({
        id: existing?.id,
        title: title.trim(),
        category,
        date: dateIso,
        startTime,
        durationMins,
        capacity,
        description: description.trim(),
        location: place.trim(),
        colour,
        repeat: isEditing ? "none" : repeat,
        weekdays: repeat === "weekly" ? weekdays : undefined,
        repeatEndDate: repeat === "weekly" && endDateIso ? endDateIso : null,
      });
      tapFeedback();
      router.back();
    } catch (e) {
      setError(e instanceof ApiError ? e.message : "Could not save this class. Please try again.");
    }
  }

  function confirmDelete() {
    if (!existing) return;
    Alert.alert("Delete this class?", "Anyone booked will be removed and their credit returned. This can't be undone.", [
      { text: "Cancel", style: "cancel" },
      {
        text: "Delete",
        style: "destructive",
        onPress: async () => {
          try {
            await deleteClass.mutateAsync(existing.id);
            tapFeedback();
            router.back();
          } catch (e) {
            Alert.alert("Couldn't delete", e instanceof ApiError ? e.message : "Please try again.");
          }
        },
      },
    ]);
  }

  function confirmStopSeries() {
    if (!existing?.seriesId) return;
    const seriesId = existing.seriesId;
    Alert.alert(
      "Stop this repeating series?",
      "No new occurrences will be created. Classes already booked stay as-is — cancel those individually if needed.",
      [
        { text: "Cancel", style: "cancel" },
        {
          text: "Stop series",
          style: "destructive",
          onPress: async () => {
            try {
              await stopSeries.mutateAsync(seriesId);
              tapFeedback();
              router.back();
            } catch (e) {
              Alert.alert("Couldn't stop series", e instanceof ApiError ? e.message : "Please try again.");
            }
          },
        },
      ]
    );
  }

  const swatches = [...(branding.custom ? [{ name: "Your gym colour", value: branding.accentColor.toLowerCase() }] : []), ...CLASS_COLOURS].filter(
    (s, i, all) => all.findIndex((o) => o.value === s.value) === i,
  );
  // A colour picked on the website that isn't one of these still shows, so saving here doesn't look like it lost it.
  if (isColour(colour) && !swatches.some((s) => s.value === colour)) swatches.push({ name: "Current colour", value: colour });

  const today = isoOf(new Date());
  const tomorrow = isoOf(addDays(new Date(), 1));

  if (isEditing && classesLoading) {
    return (
      <SafeAreaView style={styles.safe} edges={["top"]}>
        <View style={styles.centerFill}>
          <ActivityIndicator color={Color.gold} size="large" />
        </View>
      </SafeAreaView>
    );
  }

  if (isEditing && !existing) {
    return (
      <SafeAreaView style={styles.safe} edges={["top"]}>
        <View style={styles.header}>
          <Pressable onPress={() => router.back()} hitSlop={12} style={styles.backButton} accessibilityRole="button" accessibilityLabel="Back">
            <Ionicons name="chevron-back" size={26} color={Color.textPrimary} />
          </Pressable>
          <Text style={styles.headerTitle}>Edit class</Text>
          <View style={{ width: 36 }} />
        </View>
        <View style={styles.centerFill}>
          <Text style={styles.errorText}>Couldn&apos;t find this class — it may have been deleted, or falls outside the next 14 days.</Text>
        </View>
      </SafeAreaView>
    );
  }

  return (
    <SafeAreaView style={styles.safe} edges={["top"]}>
      <View style={styles.header}>
        <Pressable onPress={() => router.back()} hitSlop={12} style={styles.backButton} accessibilityRole="button" accessibilityLabel="Back">
          <Ionicons name="chevron-back" size={26} color={Color.textPrimary} />
        </Pressable>
        <Text style={styles.headerTitle}>{isEditing ? "Edit Class" : "New Class"}</Text>
        <View style={{ width: 36 }} />
      </View>

      <KeyboardAwareScroll contentContainerStyle={styles.scroll}>
        <Text style={styles.fieldLabel}>Class name</Text>
        <TextInput
          value={title}
          onChangeText={setTitle}
          placeholder="e.g. Saturday HIIT"
          placeholderTextColor={Color.textFaint}
          style={styles.input}
        />

        <Text style={styles.fieldLabel}>Category</Text>
        <View style={styles.chipRow}>
          {(categories ?? []).map((c) => (
            <Pressable key={c.slug} onPress={() => setCategory(c.slug)} style={[styles.chip, category === c.slug && styles.chipActive]}>
              <Text style={[styles.chipText, category === c.slug && styles.chipTextActive]}>{c.name}</Text>
            </Pressable>
          ))}
        </View>

        <Text style={[styles.fieldLabel, { marginTop: Spacing.sm }]}>Date</Text>
        <View style={styles.chipRow}>
          <Pressable onPress={() => setDateText(isoToDisplay(today))} style={[styles.chip, dateIso === today && styles.chipActive]}>
            <Text style={[styles.chipText, dateIso === today && styles.chipTextActive]}>Today</Text>
          </Pressable>
          <Pressable onPress={() => setDateText(isoToDisplay(tomorrow))} style={[styles.chip, dateIso === tomorrow && styles.chipActive]}>
            <Text style={[styles.chipText, dateIso === tomorrow && styles.chipTextActive]}>Tomorrow</Text>
          </Pressable>
          <Pressable
            onPress={() => setCalendarOpen((v) => !v)}
            style={[styles.chip, { flexDirection: "row", alignItems: "center" }, calendarOpen && styles.chipActive]}
          >
            <Ionicons name="calendar-outline" size={13} color={calendarOpen ? Color.goldForeground : Color.textMuted} />
            <Text style={[styles.chipText, calendarOpen && styles.chipTextActive, { marginLeft: 4 }]}>Calendar</Text>
          </Pressable>
        </View>

        {calendarOpen ? (
          <MonthDatePicker
            value={dateIso ?? today}
            minDate={today}
            onChange={(iso) => {
              tapFeedback();
              setDateText(isoToDisplay(iso));
              setCalendarOpen(false);
            }}
          />
        ) : null}

        <TextInput
          value={dateText}
          onChangeText={setDateText}
          placeholder="DD-MM-YYYY"
          placeholderTextColor={Color.textFaint}
          style={[styles.input, { marginTop: Spacing.xs }]}
          autoCapitalize="none"
        />

        <Text style={[styles.fieldLabel, { marginTop: Spacing.sm }]}>Start time</Text>
        <View style={styles.chipRow}>
          {QUICK_TIMES.map((t) => (
            <Pressable key={t} onPress={() => setStartTime(t)} style={[styles.chip, startTime === t && styles.chipActive]}>
              <Text style={[styles.chipText, startTime === t && styles.chipTextActive]}>{t}</Text>
            </Pressable>
          ))}
        </View>
        <Pressable
          onPress={() => {
            const m = startTime.match(/^(\d{1,2}):(\d{2})$/);
            setWheelSecs(m ? Number(m[1]) * 3600 + Number(m[2]) * 60 : 9 * 3600);
            setTimeOpen(true);
          }}
          accessibilityRole="button"
          accessibilityLabel={startTime ? `Start time ${startTime}. Tap to change.` : "Choose a start time"}
          style={[styles.input, { marginTop: Spacing.xs, justifyContent: "center" }]}
        >
          <Text style={{ fontSize: 16, color: startTime ? Color.textPrimary : Color.textFaint }}>{startTime || "Choose a time"}</Text>
        </Pressable>
        <Modal visible={timeOpen} transparent animationType="fade" onRequestClose={() => setTimeOpen(false)}>
          <Pressable style={styles.wheelBackdrop} onPress={() => setTimeOpen(false)}>
            <BlurBackdrop />
            <View style={styles.wheelCard} onStartShouldSetResponder={() => true}>
              <Text style={styles.wheelTitle}>Start time</Text>
              <TimeWheelPicker clock totalSecs={wheelSecs} onChange={setWheelSecs} />
              <Button
                title="Done"
                onPress={() => {
                  setStartTime(`${String(Math.floor(wheelSecs / 3600)).padStart(2, "0")}:${String(Math.floor((wheelSecs % 3600) / 60)).padStart(2, "0")}`);
                  setTimeOpen(false);
                }}
                style={{ marginTop: Spacing.lg }}
              />
            </View>
          </Pressable>
        </Modal>

        <Stepper label="Duration" value={durationMins} onChange={setDurationMins} min={5} max={180} step={5} suffix="min" />
        <Stepper label="Capacity" value={capacity} onChange={setCapacity} min={1} max={50} step={1} suffix="spots" />
        <Pressable onPress={saveDefaults} accessibilityRole="button" style={styles.defaultsLink}>
          <Text style={styles.defaultsText}>
            {defaultsSaved && defaultsSaved.durationMins === durationMins && defaultsSaved.capacity === capacity
              ? `Saved: new classes start at ${durationMins} min and ${capacity} spots`
              : `Make ${durationMins} min and ${capacity} spots my default for new classes`}
          </Text>
        </Pressable>

        <Text style={styles.fieldLabel}>Description (optional)</Text>
        <TextInput
          value={description}
          onChangeText={setDescription}
          placeholder="What is this class about?"
          placeholderTextColor={Color.textFaint}
          style={[styles.input, styles.multiline]}
          multiline
          maxLength={MAX_DESCRIPTION}
        />

        <Text style={styles.fieldLabel}>Room or online link (optional)</Text>
        <TextInput
          value={place}
          onChangeText={setPlace}
          placeholder="e.g. Studio 2, or a Teams or Zoom link"
          placeholderTextColor={Color.textFaint}
          style={styles.input}
          autoCapitalize="none"
          maxLength={MAX_PLACE}
        />

        <Text style={styles.fieldLabel}>Colour (optional)</Text>
        <View style={styles.chipRow}>
          <Pressable
            onPress={() => setColour("")}
            accessibilityRole="button"
            accessibilityState={{ selected: !colour }}
            style={[styles.chip, !colour && styles.chipActive]}
          >
            <Text style={[styles.chipText, !colour && styles.chipTextActive]}>None</Text>
          </Pressable>
          {swatches.map((s) => (
            <Pressable
              key={s.value}
              onPress={() => setColour(s.value)}
              accessibilityRole="button"
              accessibilityLabel={s.name}
              accessibilityState={{ selected: colour === s.value }}
              style={[styles.swatch, colour === s.value && styles.swatchActive]}
            >
              <View style={[styles.swatchDot, { backgroundColor: s.value }]} />
            </Pressable>
          ))}
        </View>

        {!isEditing ? (
          <>
            <Text style={styles.fieldLabel}>Repeat</Text>
            <View style={styles.chipRow}>
              <Pressable onPress={() => setRepeat("none")} style={[styles.chip, repeat === "none" && styles.chipActive]}>
                <Text style={[styles.chipText, repeat === "none" && styles.chipTextActive]}>One-off</Text>
              </Pressable>
              <Pressable onPress={() => setRepeat("weekly")} style={[styles.chip, repeat === "weekly" && styles.chipActive]}>
                <Text style={[styles.chipText, repeat === "weekly" && styles.chipTextActive]}>Repeats weekly</Text>
              </Pressable>
            </View>

            {repeat === "weekly" ? (
              <>
                <Text style={[styles.fieldLabel, { marginTop: Spacing.sm }]}>On which days</Text>
                <View style={styles.chipRow}>
                  {WEEKDAYS.map((w) => (
                    <Pressable key={w.value} onPress={() => toggleWeekday(w.value)} style={[styles.chip, weekdays.includes(w.value) && styles.chipActive]}>
                      <Text style={[styles.chipText, weekdays.includes(w.value) && styles.chipTextActive]}>{w.label}</Text>
                    </Pressable>
                  ))}
                </View>

                <View style={[styles.labelRow, { marginTop: Spacing.sm }]}>
                  <Text style={styles.fieldLabel}>End date (optional)</Text>
                  {endDateText ? (
                    <Pressable onPress={() => setEndDateText("")} hitSlop={8}>
                      <Text style={styles.clearLinkText}>Clear</Text>
                    </Pressable>
                  ) : null}
                </View>
                <View style={styles.chipRow}>
                  <Pressable
                    onPress={() => setEndCalendarOpen((v) => !v)}
                    style={[styles.chip, { flexDirection: "row", alignItems: "center" }, endCalendarOpen && styles.chipActive]}
                  >
                    <Ionicons name="calendar-outline" size={13} color={endCalendarOpen ? Color.goldForeground : Color.textMuted} />
                    <Text style={[styles.chipText, endCalendarOpen && styles.chipTextActive, { marginLeft: 4 }]}>Calendar</Text>
                  </Pressable>
                </View>

                {endCalendarOpen ? (
                  <MonthDatePicker
                    value={endDateIso ?? dateIso ?? today}
                    minDate={dateIso ?? today}
                    onChange={(iso) => {
                      tapFeedback();
                      setEndDateText(isoToDisplay(iso));
                      setEndCalendarOpen(false);
                    }}
                  />
                ) : null}

                <TextInput
                  value={endDateText}
                  onChangeText={setEndDateText}
                  placeholder="DD-MM-YYYY — leave blank to repeat indefinitely"
                  placeholderTextColor={Color.textFaint}
                  style={[styles.input, { marginTop: Spacing.xs }]}
                  autoCapitalize="none"
                />
              </>
            ) : null}
          </>
        ) : null}

        {error ? <Text style={styles.error}>{error}</Text> : null}

        <Button title={isEditing ? "Save changes" : "Create class"} onPress={handleSave} loading={saveClass.isPending} style={{ marginTop: Spacing.lg }} />

        {isEditing ? (
          <>
            {existing?.seriesId ? (
              <Pressable onPress={confirmStopSeries} disabled={stopSeries.isPending} style={styles.dangerLink}>
                <Text style={styles.dangerLinkText}>{stopSeries.isPending ? "Stopping…" : "Stop repeating series"}</Text>
              </Pressable>
            ) : null}
            <Pressable onPress={confirmDelete} disabled={deleteClass.isPending} style={styles.dangerLink}>
              <Text style={styles.dangerLinkText}>{deleteClass.isPending ? "Deleting…" : "Delete this class"}</Text>
            </Pressable>
          </>
        ) : null}
      </KeyboardAwareScroll>
    </SafeAreaView>
  );
}

const useStyles = makeLegacyStyles((Color) =>
  StyleSheet.create({
    safe: { flex: 1, backgroundColor: Color.bg0 },
    header: { flexDirection: "row", alignItems: "center", justifyContent: "space-between", paddingHorizontal: Spacing.lg, paddingVertical: Spacing.md },
    backButton: { width: 44, height: 44, borderRadius: 22, alignItems: "center", justifyContent: "center", marginLeft: -8 },
    headerTitle: { fontSize: 20, fontWeight: "600", color: Color.textPrimary, flexShrink: 1, textAlign: "center" },
    centerFill: { flex: 1, alignItems: "center", justifyContent: "center", padding: Spacing.xl },
    errorText: { color: Color.textMuted, fontSize: 14, textAlign: "center" },
    scroll: { paddingHorizontal: Spacing.lg, paddingBottom: Spacing.xxl },
    defaultsLink: { alignSelf: "flex-start", paddingVertical: Spacing.sm, marginBottom: Spacing.sm },
    defaultsText: { fontSize: 14, fontWeight: "600", color: Color.gold, textDecorationLine: "underline" },
    wheelBackdrop: { flex: 1, backgroundColor: "rgba(0,0,0,0.72)", alignItems: "center", justifyContent: "center", padding: Spacing.lg },
    wheelCard: { width: "100%", maxWidth: 420, backgroundColor: Color.surface1, borderRadius: 24, padding: Spacing.lg },
    wheelTitle: { fontSize: 18, fontWeight: "700", color: Color.textPrimary, textAlign: "center", marginBottom: Spacing.md },
    fieldLabel: { fontSize: 14, fontWeight: "500", color: Color.textSecondary, marginBottom: 6 },
    input: {
      height: 44,
      borderRadius: Radius.md,
      borderWidth: 1,
      borderColor: "transparent",
      backgroundColor: Color.surface2,
      paddingHorizontal: Spacing.sm,
      fontSize: 14,
      color: Color.textPrimary,
      marginBottom: Spacing.md,
    },
    multiline: { height: undefined, minHeight: 88, paddingVertical: Spacing.sm, textAlignVertical: "top" },
    swatch: { width: 40, height: 40, borderRadius: 20, alignItems: "center", justifyContent: "center", borderWidth: 2, borderColor: "transparent" },
    swatchActive: { borderColor: Color.textPrimary },
    swatchDot: { width: 28, height: 28, borderRadius: 14 },
    chipRow: { flexDirection: "row", flexWrap: "wrap", gap: 6, marginBottom: Spacing.sm },
    chip: { borderRadius: Radius.pill, paddingHorizontal: Spacing.md, paddingVertical: 8, backgroundColor: Color.surface2, minHeight: 40, justifyContent: "center" },
    chipActive: { borderColor: Color.gold, backgroundColor: Color.gold },
    chipText: { fontSize: 14, fontWeight: "600", color: Color.textMuted },
    chipTextActive: { color: Color.goldForeground },
    error: { fontSize: 14, color: Color.danger, marginTop: Spacing.sm, textAlign: "center" },
    dangerLink: { alignItems: "center", paddingVertical: Spacing.md },
    dangerLinkText: { fontSize: 13, fontWeight: "600", color: Color.danger },
    labelRow: { flexDirection: "row", justifyContent: "space-between", alignItems: "center", marginBottom: 6 },
    clearLinkText: { fontSize: 13, fontWeight: "600", color: Color.gold },
  })
);
