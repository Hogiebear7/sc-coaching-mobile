import { Ionicons } from "@expo/vector-icons";
import { useRouter } from "expo-router";
import { useEffect, useState } from "react";
import {
  ActivityIndicator,
  FlatList,
  LayoutAnimation,
  Modal,
  Platform,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  UIManager,
  View,
} from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";

// Android needs this opt-in for LayoutAnimation pre-Fabric; harmless no-op
// on the New Architecture and on iOS/web. Runs once at module load.
if (Platform.OS === "android" && UIManager.setLayoutAnimationEnabledExperimental) {
  UIManager.setLayoutAnimationEnabledExperimental(true);
}

function animateLayout() {
  LayoutAnimation.configureNext(LayoutAnimation.Presets.easeInEaseOut);
}

import { BodyDiagram, type ZoneSelectionState } from "@/components/ui/BodyDiagram";
import { Button } from "@/components/ui/Button";
import { Card } from "@/components/ui/Card";
import { EquipmentPicker } from "@/components/ui/EquipmentPicker";
import { KeyboardAwareScroll } from "@/components/ui/KeyboardAwareScroll";
import { MonthDatePicker } from "@/components/ui/MonthDatePicker";
import { TextField } from "@/components/ui/TextField";
import { LiveColor as Color, Radius, Spacing } from "@/constants/theme";
import { CARDIO_VENDOR_VALUE, findBodyZone, vendorValuesPresentForZone, type BodyZoneKey } from "@/lib/body-zones";
import { equipmentSlugMatchesVendorString } from "@/lib/equipment-matching";
import { tapFeedback } from "@/lib/haptics";
import { humanizeZoneValue } from "@/lib/muscle-slug-map";
import { useExerciseLibrary } from "@/lib/queries/exercise-library";
import { useEquipmentCatalog, useGymProfiles } from "@/lib/queries/gym-profiles";
import { useGenerateProgramme } from "@/lib/queries/programs";
import { useProfile } from "@/lib/queries/profile";
import { useWorkoutHelperTier, type SessionTier } from "@/lib/queries/workout-helper";
import { generateStructuredWorkout, generateWorkout } from "@/lib/workout-generator";
import { PlanPreview, SessionOptions } from "@/components/workout/SessionOptions";
import { usePregnancyData } from "@/lib/queries/pregnancy";
import { useWorkouts } from "@/lib/queries/workouts";
import { generateSession, type InjuryArea, type Intent, type Level, type SessionFormat, type SessionPlan } from "@/lib/session-engine";
import { localISODate, pregnancyStageFromTrimester, trainedBuckets } from "@/lib/session-engine/context";
import { hasAnyBenchmark, toEngineBenchmarks } from "@/lib/benchmarks";
import { mergeAreas, rehabAreas } from "@/lib/injury-intake";
import { useSoreAreas } from "@/lib/sore-areas-store";
import { useTargets } from "@/lib/targets/store";
import { useBenchmarks } from "@/lib/benchmarks/store";
import { makeLegacyStyles, useLegacyColors } from "@/lib/theme";

type GeneratorMode = "workout" | "programme";

const GOAL_PRESETS = [
  "Build strength",
  "Build muscle",
  "Lose fat",
  "General fitness",
  "Improve conditioning",
  "Sports performance",
];
const SPORTS_GOAL = "Sports performance";
const WEEKS_PRESETS = [4, 8, 12] as const;
const DAYS_PER_WEEK_PRESETS = [2, 3, 4, 5, 6];

// Capped to keep the AI skeleton call and its checkpoint math (see the main
// repo's computeCheckpointWeeks) inside a sane range regardless of how far
// out a member picks an end date.
const MIN_CUSTOM_WEEKS = 1;
const MAX_CUSTOM_WEEKS = 26;

function todayISO(): string {
  return new Date().toISOString().slice(0, 10);
}

function weeksUntil(endISO: string): number {
  const start = new Date(`${todayISO()}T00:00:00`);
  const end = new Date(`${endISO}T00:00:00`);
  const days = Math.round((end.getTime() - start.getTime()) / 86_400_000);
  return Math.min(MAX_CUSTOM_WEEKS, Math.max(MIN_CUSTOM_WEEKS, Math.round(days / 7)));
}

function formatEndDate(iso: string): string {
  return new Date(`${iso}T00:00:00`).toLocaleDateString(undefined, { weekday: "short", day: "numeric", month: "short" });
}

// One sport list, no per-sport sub-schema — the follow-up detail field is a
// single free-text input whose placeholder adapts per sport. Keeps this
// genuinely lightweight rather than a branching questionnaire.
const SPORTS = [
  "Soccer",
  "Rugby",
  "Hockey",
  "Gaelic football",
  "Hurling",
  "Camogie",
  "American football",
  "Ice hockey",
  "Cricket",
  "Boxing",
  "MMA",
  "Golf",
  "Tennis",
  "Swimming",
  "Running",
  "Other",
];

const SPORT_DETAIL_PLACEHOLDER: Record<string, string> = {
  Soccer: "Position — e.g. striker, centre-back",
  Rugby: "Position — e.g. prop, fly-half",
  Hockey: "Position — e.g. forward, goalkeeper",
  "Gaelic football": "Position — e.g. full-forward",
  Hurling: "Position — e.g. midfield",
  Camogie: "Position — e.g. midfield",
  "American football": "Position — e.g. wide receiver",
  "Ice hockey": "Position — e.g. defenceman",
  Cricket: "Role — e.g. fast bowler, opening batter",
  Boxing: "Weight class, fight date, amateur or pro",
  MMA: "Weight class, fight date, amateur or pro",
  Golf: "Handicap or upcoming competition",
  Tennis: "Level or upcoming competition",
  Swimming: "Event — e.g. 100m freestyle",
  Running: "Distance or event — e.g. 10K, marathon",
  Other: "Position, role, or event",
};

function tierDotColor(tier: SessionTier): string {
  if (tier === "full") return Color.success;
  if (tier === "reduced") return Color.warning;
  return Color.gold;
}

const TIME_PRESETS = [15, 30, 45, 60, 90];

function toggleInSet(set: Set<string>, value: string): Set<string> {
  const next = new Set(set);
  if (next.has(value)) next.delete(value);
  else next.add(value);
  return next;
}

// Labels: the friendly anatomical name the member actually tapped (e.g.
// "Biceps"), recorded separately from the coarse filter value it maps to
// (see workout-generator's zoneLabels state) — falls back to a Title-Cased
// version of the raw filter value for chips added directly from the list
// rather than by tapping the diagram.
function ChipGroup({
  options,
  selected,
  labels,
  onToggle,
  variant = "primary",
}: {
  options: string[];
  selected: Set<string>;
  labels: Record<string, string>;
  onToggle: (value: string) => void;
  variant?: "primary" | "secondary";
}) {
  const styles = useStyles();
  const Color = useLegacyColors();
  const activeStyle = variant === "primary" ? styles.chipActive : styles.chipActiveSecondary;
  const activeTextStyle = variant === "primary" ? styles.chipTextActive : styles.chipTextActiveSecondary;
  const dotColor = variant === "primary" ? Color.gold : Color.accentData;

  return (
    <View style={styles.chipRow}>
      {options.map((opt) => {
        const active = selected.has(opt);
        const label = labels[opt] ?? humanizeZoneValue(opt);
        return (
          <Pressable
            key={opt}
            onPress={() => onToggle(opt)}
            style={[styles.chip, active && activeStyle]}
            accessibilityRole="button"
            accessibilityState={{ selected: active }}
            accessibilityLabel={`${label}${active ? ", selected. Double tap to remove." : ". Double tap to add."}`}
          >
            <Text style={[styles.chipText, active && activeTextStyle]}>{label}</Text>
            {active ? <Ionicons name="close" size={12} color={dotColor} style={{ marginLeft: 4 }} /> : null}
          </Pressable>
        );
      })}
    </View>
  );
}

// "2 selected · Chest, Shoulders" / "4 selected · Chest, Shoulders +2 more"
// / "None selected" — first two names always shown so the summary stays
// legible instead of running off the header.
function summarizeSelection(names: string[]): string {
  if (names.length === 0) return "None selected";
  const shown = names.slice(0, 2).join(", ");
  const extra = names.length > 2 ? ` +${names.length - 2} more` : "";
  return `${names.length} selected · ${shown}${extra}`;
}

// Collapsed by default — the header alone (title + live count + a
// same-breath name summary) is the primary feedback loop for "did my tap
// register", so the member never has to open this to know what's
// selected. Expanding is only for reviewing/removing. Only ever renders
// values that are actually selected — this is a summary, not the full
// picker (that's the "Select from list" fallback below it).
function SelectedMusclesSection({
  title,
  values,
  labels,
  variant,
  onRemove,
  emptyHint,
}: {
  title: string;
  values: string[];
  labels: Record<string, string>;
  variant: "primary" | "secondary";
  onRemove: (value: string) => void;
  emptyHint: string;
}) {
  const styles = useStyles();
  const Color = useLegacyColors();
  const [expanded, setExpanded] = useState(false);
  const names = values.map((v) => labels[v] ?? humanizeZoneValue(v));
  const dotColor = variant === "primary" ? Color.gold : Color.accentData;
  const activeChipStyle = variant === "primary" ? styles.chipActive : styles.chipActiveSecondary;
  const activeTextStyle = variant === "primary" ? styles.chipTextActive : styles.chipTextActiveSecondary;

  function toggleExpanded() {
    animateLayout();
    tapFeedback();
    setExpanded((e) => !e);
  }

  return (
    <View style={styles.summarySection}>
      <Pressable
        onPress={toggleExpanded}
        style={styles.summaryHeader}
        accessibilityRole="button"
        accessibilityState={{ expanded }}
        accessibilityLabel={`${title}. ${values.length} selected${names.length > 0 ? `: ${names.join(", ")}` : ""}.`}
        accessibilityHint={expanded ? "Double tap to collapse" : "Double tap to expand and review"}
      >
        <View style={[styles.summaryDot, { backgroundColor: dotColor }]} />
        <Text style={styles.summaryHeaderText} numberOfLines={1}>
          <Text style={styles.summaryTitle}>{title}</Text>
          <Text style={styles.summaryMeta}> · {summarizeSelection(names)}</Text>
        </Text>
        <Ionicons name={expanded ? "chevron-up" : "chevron-down"} size={16} color={Color.textFaint} />
      </Pressable>

      {expanded ? (
        values.length === 0 ? (
          <Text style={styles.summaryEmptyText}>{emptyHint}</Text>
        ) : (
          <View style={styles.summaryChipRow}>
            {values.map((v) => (
              <Pressable
                key={v}
                onPress={() => {
                  animateLayout();
                  onRemove(v);
                }}
                style={[styles.chip, activeChipStyle]}
                accessibilityRole="button"
                accessibilityLabel={`${labels[v] ?? humanizeZoneValue(v)}, selected. Double tap to remove.`}
              >
                <Text style={[styles.chipText, activeTextStyle]}>{labels[v] ?? humanizeZoneValue(v)}</Text>
                <Ionicons name="close" size={12} color={dotColor} style={{ marginLeft: 4 }} />
              </Pressable>
            ))}
          </View>
        )
      ) : null}
    </View>
  );
}

// Tap-to-open modal list rather than a horizontal chip row — 16 sports
// don't fit on screen at once, and this is fundamentally a single-select
// field (one sport at a time), not a multi-select chip cluster like the
// muscle areas above. Mirrors CountryPicker's exact modal shape (list +
// checkmark on the selected row) minus the search bar, which a 16-item
// list doesn't need.
function SportField({ value, onChange }: { value: string | null; onChange: (value: string | null) => void }) {
  const styles = useStyles();
  const Color = useLegacyColors();
  const [open, setOpen] = useState(false);

  function select(sport: string | null) {
    tapFeedback();
    onChange(sport);
    setOpen(false);
  }

  return (
    <>
      <Pressable onPress={() => setOpen(true)} style={styles.sportField}>
        <Text style={value ? styles.sportFieldValue : styles.sportFieldPlaceholder}>{value ?? "Select a sport"}</Text>
        <Ionicons name="chevron-down" size={16} color={Color.textFaint} />
      </Pressable>

      <Modal visible={open} animationType="slide" onRequestClose={() => setOpen(false)}>
        <SafeAreaView style={styles.sportModalSafe} edges={["top"]}>
          <View style={styles.sportModalHeader}>
            <Text style={styles.sportModalTitle}>Sport</Text>
            <Pressable onPress={() => setOpen(false)} hitSlop={12}>
              <Ionicons name="close" size={22} color={Color.textPrimary} />
            </Pressable>
          </View>

          <FlatList
            data={SPORTS}
            keyExtractor={(s) => s}
            ListHeaderComponent={
              <Pressable onPress={() => select(null)} style={styles.sportRow}>
                <Text style={styles.sportRowText}>Not set</Text>
                {!value ? <Ionicons name="checkmark" size={18} color={Color.gold} /> : null}
              </Pressable>
            }
            renderItem={({ item }) => (
              <Pressable onPress={() => select(item)} style={styles.sportRow}>
                <Text style={styles.sportRowText}>{item}</Text>
                {item === value ? <Ionicons name="checkmark" size={18} color={Color.gold} /> : null}
              </Pressable>
            )}
          />
        </SafeAreaView>
      </Modal>
    </>
  );
}

export default function WorkoutGeneratorScreen() {
  const styles = useStyles();
  const Color = useLegacyColors();
  const router = useRouter();
  const { values: benchmarkValues } = useBenchmarks();
  const { targets: myTargets } = useTargets();
  const { areas: soreAreas } = useSoreAreas();
  const { data, isLoading, isError, refetch } = useExerciseLibrary();
  const { data: gymProfilesData } = useGymProfiles();
  const { data: equipmentCatalogData } = useEquipmentCatalog();
  const { data: profileData } = useProfile();
  // Best-effort — generation works exactly as before if this hasn't loaded
  // or failed (see the tier fallback in lib/workout-generator.ts), it just
  // won't be scaled to today's readiness/load/planned session yet.
  const { data: tierData } = useWorkoutHelperTier();

  const generateProgramme = useGenerateProgramme();

  const [mode, setMode] = useState<GeneratorMode>("workout");
  const [goal, setGoal] = useState<string>(GOAL_PRESETS[0]);
  const [weeks, setWeeks] = useState<(typeof WEEKS_PRESETS)[number]>(8);
  const [lengthMode, setLengthMode] = useState<"preset" | "custom">("preset");
  const [customEndDate, setCustomEndDate] = useState<string | null>(null);
  const [showEndDatePicker, setShowEndDatePicker] = useState(false);
  const [daysPerWeek, setDaysPerWeek] = useState(3);
  const [sport, setSport] = useState<string | null>(null);
  const [sportDetail, setSportDetail] = useState("");
  const [notes, setNotes] = useState("");
  // "Structure" choice — the compound-first, alternating-antagonist
  // template is the new default for both modes; "Choose muscle areas"
  // (workout mode) / goal === "Build muscle" (programme mode, forced
  // server-side) keep the older manual/freeform body-part behavior.
  const [splitPreference, setSplitPreference] = useState<"fullBody" | "upperLower">("fullBody");
  const [workoutStructure, setWorkoutStructure] = useState<"fullBody" | "upperLower" | "chooseAreas">("fullBody");
  const [workoutHalf, setWorkoutHalf] = useState<"upper" | "lower">("upper");

  const isSportsGoal = goal === SPORTS_GOAL;
  const effectiveWeeks = lengthMode === "custom" && customEndDate ? weeksUntil(customEndDate) : weeks;

  function selectGoal(g: string) {
    tapFeedback();
    setGoal(g);
    if (g !== SPORTS_GOAL) {
      setSport(null);
      setSportDetail("");
    }
  }

  function selectPresetWeeks(w: (typeof WEEKS_PRESETS)[number]) {
    tapFeedback();
    setWeeks(w);
    setLengthMode("preset");
    setShowEndDatePicker(false);
  }

  function openCustomEndDate() {
    tapFeedback();
    setLengthMode("custom");
    setShowEndDatePicker(true);
  }

  function selectSport(s: string | null) {
    setSport(s);
    setSportDetail("");
  }

  const [primaryBodyParts, setPrimaryBodyParts] = useState<Set<string>>(new Set());
  const [secondaryBodyParts, setSecondaryBodyParts] = useState<Set<string>>(new Set());
  // Friendly anatomical label per selected filter value (e.g.
  // "upper arms" -> "Biceps") — set whenever a diagram tap turns a value
  // on, cleared only once that value is deselected everywhere. Purely
  // display state; generation always reads the coarse filter values above.
  const [zoneLabels, setZoneLabels] = useState<Record<string, string>>({});
  const [bodyMode, setBodyMode] = useState<"primary" | "secondary">("primary");
  const [view, setView] = useState<"front" | "back">("front");
  const [timeMinutes, setTimeMinutes] = useState(45);
  // Rules-based session options (src/lib/session-engine). Level starts at beginner and moves to intermediate once there is a real training history.
  const [level, setLevel] = useState<Level>("beginner");
  const [levelTouched, setLevelTouched] = useState(false);
  const [intent, setIntent] = useState<Intent>("strength");
  const [sessionFormat, setSessionFormat] = useState<SessionFormat>("standard");
  const [injuries, setInjuries] = useState<InjuryArea[]>([]);
  // Areas added for the member: an active rehab plan, and a recent "sore or injured" note from the coach chat. These are always worked around.
  const autoInjuries = mergeAreas(rehabAreas(myTargets), soreAreas);
  const effectiveInjuries = mergeAreas(injuries, autoInjuries);
  const [sessionNote, setSessionNote] = useState("");
  const [preview, setPreview] = useState<SessionPlan | null>(null);
  const { data: pregnancyData } = usePregnancyData(true);
  const { data: workoutsData } = useWorkouts();
  const levelValue: Level = levelTouched ? level : (workoutsData?.sessions.length ?? 0) >= 15 ? "intermediate" : "beginner";
  const [error, setError] = useState<string | null>(null);
  // Precision/accessibility fallback — the full option list, hidden by
  // default now that the collapsed summaries are the primary review
  // surface. Diagram taps and this list both write the same state.
  const [showFullList, setShowFullList] = useState(false);

  const [equipmentSlugs, setEquipmentSlugs] = useState<string[]>([]);
  const [selectedGymProfileId, setSelectedGymProfileId] = useState<string | null>(null);
  const [showEquipmentEditor, setShowEquipmentEditor] = useState(false);
  const [equipmentHydrated, setEquipmentHydrated] = useState(false);

  // Defaults equipment from the member's active gym profile once data's
  // ready, instead of making them re-pick every visit — still fully
  // editable afterward, and switching profiles or tapping "edit equipment
  // for this workout" only ever affects this one generation.
  useEffect(() => {
    if (equipmentHydrated || gymProfilesData === undefined) return;
    const active = gymProfilesData.profiles.find((p) => p.id === gymProfilesData.activeGymProfileId);
    if (active) {
      setSelectedGymProfileId(active.id);
      setEquipmentSlugs(active.equipmentSlugs);
    }
    setEquipmentHydrated(true);
  }, [gymProfilesData, equipmentHydrated]);

  const diagramSex: "male" | "female" = profileData?.gender === "Female" ? "female" : "male";

  function isZoneAvailable(key: BodyZoneKey): boolean {
    const zone = findBodyZone(key);
    if (!zone || !data) return false;
    return vendorValuesPresentForZone(zone, data.filters.bodyParts).length > 0;
  }

  function zoneSelectionFor(key: BodyZoneKey): ZoneSelectionState {
    const zone = findBodyZone(key);
    if (!zone) return "none";
    const inPrimary = zone.vendorValues.some((v) => primaryBodyParts.has(v));
    const inSecondary = zone.vendorValues.some((v) => secondaryBodyParts.has(v));
    if (inPrimary && inSecondary) return "both";
    if (inPrimary) return "primary";
    if (inSecondary) return "secondary";
    return "none";
  }

  // label is the friendly anatomical name of whichever region was actually
  // tapped (e.g. "Biceps") — recorded into zoneLabels so the chip list can
  // show it, even though `key`/vendorValues are the coarser filter zone.
  function handleZoneToggle(key: BodyZoneKey, label: string) {
    const zone = findBodyZone(key);
    if (!zone || !data) return;
    const vendorValues = vendorValuesPresentForZone(zone, data.filters.bodyParts);
    if (vendorValues.length === 0) return;
    tapFeedback();
    animateLayout();

    const currentSet = bodyMode === "primary" ? primaryBodyParts : secondaryBodyParts;
    const otherSet = bodyMode === "primary" ? secondaryBodyParts : primaryBodyParts;
    const turningOn = !vendorValues.some((v) => currentSet.has(v));

    const setter = bodyMode === "primary" ? setPrimaryBodyParts : setSecondaryBodyParts;
    setter((prev) => {
      const next = new Set(prev);
      for (const v of vendorValues) {
        if (turningOn) next.add(v);
        else next.delete(v);
      }
      return next;
    });

    setZoneLabels((prev) => {
      const next = { ...prev };
      for (const v of vendorValues) {
        if (turningOn) next[v] = label;
        else if (!otherSet.has(v)) delete next[v];
      }
      return next;
    });
  }

  // For chips toggled directly (not via a diagram tap) — no anatomical
  // slug context here, so labels only ever get cleaned up, never set; the
  // ChipGroup falls back to humanizeZoneValue for anything without a
  // recorded label.
  function toggleBodyPartChip(mode: "primary" | "secondary", value: string) {
    animateLayout();
    const setter = mode === "primary" ? setPrimaryBodyParts : setSecondaryBodyParts;
    const otherSet = mode === "primary" ? secondaryBodyParts : primaryBodyParts;
    setter((prev) => toggleInSet(prev, value));
    if (!otherSet.has(value)) {
      setZoneLabels((prev) => {
        const next = { ...prev };
        delete next[value];
        return next;
      });
    }
  }

  const cardioAvailable = (data?.filters.bodyParts ?? []).some((v) => v.toLowerCase() === CARDIO_VENDOR_VALUE);
  const cardioSelected = primaryBodyParts.has(CARDIO_VENDOR_VALUE) || secondaryBodyParts.has(CARDIO_VENDOR_VALUE);
  function toggleCardio() {
    tapFeedback();
    toggleBodyPartChip(bodyMode, CARDIO_VENDOR_VALUE);
  }

  const selectedProfile = gymProfilesData?.profiles.find((p) => p.id === selectedGymProfileId) ?? null;

  function selectProfile(profileId: string, slugs: string[]) {
    tapFeedback();
    setSelectedGymProfileId(profileId);
    setEquipmentSlugs(slugs);
  }

  function toggleEquipmentSlug(slug: string) {
    setEquipmentSlugs((prev) => (prev.includes(slug) ? prev.filter((s) => s !== slug) : [...prev, slug]));
    // Manual edits are a one-off mix, no longer exactly matching whichever
    // saved profile was selected — clear the highlight so it doesn't
    // misleadingly claim to still be "that" profile.
    setSelectedGymProfileId(null);
  }

  function handleGenerate() {
    if (!data) return;
    if (workoutStructure === "chooseAreas" && primaryBodyParts.size === 0) {
      setError("Pick at least one primary muscle area.");
      return;
    }
    setError(null);

    const equipmentCatalogItems = (equipmentCatalogData?.equipment ?? []).filter((e) => equipmentSlugs.includes(e.slug));
    const equipmentVendorValues = data.filters.equipment.filter((v) =>
      equipmentCatalogItems.some((item) => equipmentSlugMatchesVendorString(item, v))
    );

    // Full Body and Upper / Lower use the rules-based engine and show the plan, with the reasons, before the workout starts.
    if (workoutStructure !== "chooseAreas") {
      const stage = pregnancyStageFromTrimester(pregnancyData?.isPregnant, pregnancyData?.estimate.trimester);
      const plan = generateSession(data.exercises, {
        level: levelValue,
        intent,
        format: sessionFormat,
        split: workoutStructure === "upperLower" ? workoutHalf : "fullBody",
        timeMinutes,
        equipment: equipmentVendorValues,
        note: sessionNote,
        context: {
          tier: tierData?.tier,
          trainedYesterday: trainedBuckets(workoutsData?.sessions ?? [], data.exercises, localISODate(1)),
          pregnancy: stage ? { stage } : null,
          injuries: effectiveInjuries,
          benchmarks: toEngineBenchmarks(benchmarkValues),
        },
      });
      if (plan.exercises.length === 0) {
        setError(plan.notes[0] ?? "No matching exercises for that combination.");
        return;
      }
      setPreview(plan);
      return;
    }

    const exercises =
      workoutStructure === "chooseAreas"
        ? generateWorkout({
            exercises: data.exercises,
            primaryBodyParts: [...primaryBodyParts],
            secondaryBodyParts: [...secondaryBodyParts],
            equipment: equipmentVendorValues,
            timeMinutes,
            tier: tierData?.tier,
          })
        : generateStructuredWorkout({
            exercises: data.exercises,
            daySpec: workoutStructure === "upperLower" ? { mode: "upperLower", half: workoutHalf } : { mode: "fullBody" },
            equipment: equipmentVendorValues,
            timeMinutes,
            tier: tierData?.tier,
          });

    if (exercises.length === 0) {
      setError("No matching exercises for that combination — try a different muscle area or equipment.");
      return;
    }

    router.push({
      pathname: "/log-workout",
      params: {
        title: "Generated Workout",
        generatedExercises: JSON.stringify(exercises),
      },
    });
  }

  function startPreview() {
    if (!preview) return;
    const exercises = preview.exercises.map((e) => ({
      id: e.exerciseId,
      exerciseId: e.exerciseId,
      name: e.name,
      muscleTags: e.bodyPart ? [e.bodyPart] : [],
      targetSets: e.sets,
      targetReps: e.reps,
      targetWeight: e.weight,
      setType: e.setType,
      sets: null,
      supersetGroup: e.supersetGroup,
      notes: e.cue,
    }));
    router.push({ pathname: "/log-workout", params: { title: "Generated Workout", generatedExercises: JSON.stringify(exercises), whyNotes: JSON.stringify(preview.notes) } });
  }

  function toggleInjury(area: InjuryArea) {
    setInjuries((prev) => (prev.includes(area) ? prev.filter((a) => a !== area) : [...prev, area]));
  }

  function handleGenerateProgramme() {
    setError(null);

    // Sport context is real, meaningful input to the AI, but the backend
    // only has one freeform notes field — fold it in rather than adding a
    // new API surface for two extra strings.
    const noteParts: string[] = [];
    if (isSportsGoal && sport) {
      noteParts.push(`Sport: ${sport}${sportDetail.trim() ? ` (${sportDetail.trim()})` : ""}`);
    }
    if (notes.trim()) noteParts.push(notes.trim());

    generateProgramme.mutate(
      {
        goal,
        weeks: effectiveWeeks,
        daysPerWeek,
        sessionMinutes: timeMinutes,
        equipmentSlugs,
        gymProfileId: selectedGymProfileId,
        notes: noteParts.length > 0 ? noteParts.join(". ").slice(0, 500) : null,
        splitPreference,
      },
      {
        onSuccess: (preview) => {
          router.push({ pathname: "/programme-preview", params: { preview: JSON.stringify(preview) } });
        },
        onError: (err) => {
          setError(err instanceof Error ? err.message : "Couldn't generate a programme right now.");
        },
      }
    );
  }

  return (
    <SafeAreaView style={styles.safe} edges={["top"]}>
      <View style={styles.header}>
        <Pressable onPress={() => router.back()} hitSlop={12} style={styles.backButton} accessibilityRole="button" accessibilityLabel="Back">
          <Ionicons name="chevron-back" size={26} color={Color.textPrimary} />
        </Pressable>
        <Text style={styles.headerTitle}>{mode === "workout" ? "Generate a Workout" : "Set up your programme"}</Text>
        <View style={{ width: 36 }} />
      </View>

      <View style={styles.modeToggleWrap} accessibilityRole="tablist" accessibilityLabel="What to generate">
        <Pressable
          onPress={() => setMode("workout")}
          style={[styles.modePill, mode === "workout" && styles.modePillActive]}
          accessibilityRole="tab"
          accessibilityState={{ selected: mode === "workout" }}
        >
          <Text style={[styles.modePillText, mode === "workout" && styles.modePillTextActive]}>Workout</Text>
        </Pressable>
        <Pressable
          onPress={() => setMode("programme")}
          style={[styles.modePill, mode === "programme" && styles.modePillActive]}
          accessibilityRole="tab"
          accessibilityState={{ selected: mode === "programme" }}
        >
          <Text style={[styles.modePillText, mode === "programme" && styles.modePillTextActive]}>Programme</Text>
        </Pressable>
      </View>

      {isLoading ? (
        <View style={styles.centerFill}>
          <ActivityIndicator color={Color.gold} size="large" />
        </View>
      ) : isError || !data ? (
        <View style={styles.centerFill}>
          <Text style={styles.errorText}>Couldn&apos;t load the exercise library.</Text>
          <Button title="Retry" onPress={() => refetch()} variant="secondary" style={{ marginTop: Spacing.md }} />
        </View>
      ) : (
        <KeyboardAwareScroll contentContainerStyle={styles.scroll}>
          {/* Today's readiness tier only scales a single generated workout
              (see handleGenerate) — it has no bearing on a multi-week
              programme, so it only renders in workout mode. Quiet "tier"
              Card (no border, faint wash) so it reads as ambient context,
              not a competing choice. */}
          {tierData && mode === "workout" ? (
            <Card style={styles.tierCard} tier="quiet">
              <View style={styles.tierHeaderRow}>
                <View style={[styles.tierDot, { backgroundColor: tierDotColor(tierData.tier) }]} />
                <Text style={styles.tierTitle}>{tierData.tierLabel} today</Text>
              </View>
              <Text style={styles.tierRationale}>{tierData.rationale}</Text>
            </Card>
          ) : null}

          {mode === "workout" ? (
            <>
          <Text style={styles.sectionLabel}>Structure</Text>
          <Text style={styles.sectionSub}>
            {workoutStructure === "fullBody"
              ? "A balanced full-body session — compound lifts first, alternating upper and lower, finishing with a conditioning move and core."
              : workoutStructure === "upperLower"
                ? "One half of the body, compound lifts first."
                : "Tap the body to pick where to focus."}
          </Text>
          <View style={styles.chipRow}>
            <Pressable
              onPress={() => {
                tapFeedback();
                setWorkoutStructure("fullBody");
              }}
              style={[styles.chip, workoutStructure === "fullBody" && styles.chipActive]}
            >
              <Text style={[styles.chipText, workoutStructure === "fullBody" && styles.chipTextActive]}>Full Body</Text>
            </Pressable>
            <Pressable
              onPress={() => {
                tapFeedback();
                setWorkoutStructure("upperLower");
              }}
              style={[styles.chip, workoutStructure === "upperLower" && styles.chipActive]}
            >
              <Text style={[styles.chipText, workoutStructure === "upperLower" && styles.chipTextActive]}>Upper / Lower</Text>
            </Pressable>
            <Pressable
              onPress={() => {
                tapFeedback();
                setWorkoutStructure("chooseAreas");
              }}
              style={[styles.chip, workoutStructure === "chooseAreas" && styles.chipActive]}
            >
              <Text style={[styles.chipText, workoutStructure === "chooseAreas" && styles.chipTextActive]}>
                Choose muscle areas
              </Text>
            </Pressable>
          </View>

          {workoutStructure === "upperLower" ? (
            <View style={[styles.chipRow, { marginTop: Spacing.sm }]}>
              <Pressable
                onPress={() => {
                  tapFeedback();
                  setWorkoutHalf("upper");
                }}
                style={[styles.chip, workoutHalf === "upper" && styles.chipActive]}
              >
                <Text style={[styles.chipText, workoutHalf === "upper" && styles.chipTextActive]}>Upper Body</Text>
              </Pressable>
              <Pressable
                onPress={() => {
                  tapFeedback();
                  setWorkoutHalf("lower");
                }}
                style={[styles.chip, workoutHalf === "lower" && styles.chipActive]}
              >
                <Text style={[styles.chipText, workoutHalf === "lower" && styles.chipTextActive]}>Lower Body</Text>
              </Pressable>
            </View>
          ) : null}

          {workoutStructure === "chooseAreas" ? (
            <>
          <Text style={[styles.sectionLabel, { marginTop: Spacing.md }]}>Muscle areas</Text>
          <Text style={styles.sectionSub}>Tap the body to pick where to focus.</Text>

          <Card style={styles.diagramCard}>
            <View style={styles.diagramCardInner}>
              <View
                style={styles.segmentGroup}
                accessibilityRole="tablist"
                accessibilityLabel="Body view"
              >
                <Pressable
                  onPress={() => setView("front")}
                  style={[styles.segment, view === "front" && styles.segmentActive]}
                  accessibilityRole="tab"
                  accessibilityState={{ selected: view === "front" }}
                  accessibilityLabel="Show front of body"
                >
                  <Text style={[styles.segmentText, view === "front" && styles.segmentTextActive]}>Front</Text>
                </Pressable>
                <Pressable
                  onPress={() => setView("back")}
                  style={[styles.segment, view === "back" && styles.segmentActive]}
                  accessibilityRole="tab"
                  accessibilityState={{ selected: view === "back" }}
                  accessibilityLabel="Show back of body"
                >
                  <Text style={[styles.segmentText, view === "back" && styles.segmentTextActive]}>Back</Text>
                </Pressable>
              </View>

              <View
                style={styles.modeSegmentGroup}
                accessibilityRole="tablist"
                accessibilityLabel="Selection mode"
              >
                <Pressable
                  onPress={() => setBodyMode("primary")}
                  style={[styles.modeSegment, bodyMode === "primary" && styles.modeSegmentActivePrimary]}
                  accessibilityRole="tab"
                  accessibilityState={{ selected: bodyMode === "primary" }}
                  accessibilityLabel="Tap muscles to add as primary focus"
                  accessibilityHint="Primary areas are required to generate a workout"
                >
                  <View style={[styles.modeDot, { backgroundColor: Color.gold }]} />
                  <Text style={[styles.modeSegmentText, bodyMode === "primary" && styles.modeSegmentTextActivePrimary]}>
                    Primary
                  </Text>
                </Pressable>
                <Pressable
                  onPress={() => setBodyMode("secondary")}
                  style={[styles.modeSegment, bodyMode === "secondary" && styles.modeSegmentActiveSecondary]}
                  accessibilityRole="tab"
                  accessibilityState={{ selected: bodyMode === "secondary" }}
                  accessibilityLabel="Tap muscles to add as secondary focus"
                  accessibilityHint="Secondary areas are optional, added for variety"
                >
                  <View style={[styles.modeDot, { backgroundColor: Color.accentData }]} />
                  <Text
                    style={[styles.modeSegmentText, bodyMode === "secondary" && styles.modeSegmentTextActiveSecondary]}
                  >
                    Secondary
                  </Text>
                </Pressable>
              </View>

              <View style={styles.diagramWrap}>
                <BodyDiagram
                  view={view}
                  sex={diagramSex}
                  zoneSelection={zoneSelectionFor}
                  isZoneAvailable={isZoneAvailable}
                  onToggleZone={handleZoneToggle}
                />
              </View>

              {cardioAvailable ? (
                <Pressable
                  onPress={toggleCardio}
                  style={[
                    styles.cardioChip,
                    cardioSelected && (bodyMode === "primary" ? styles.chipActive : styles.chipActiveSecondary),
                  ]}
                  accessibilityRole="button"
                  accessibilityState={{ selected: cardioSelected }}
                  accessibilityLabel={`Cardio${cardioSelected ? ", selected" : ""}, as ${bodyMode} focus`}
                >
                  <Ionicons
                    name="heart-outline"
                    size={14}
                    color={cardioSelected ? (bodyMode === "primary" ? Color.gold : Color.accentData) : Color.textMuted}
                  />
                  <Text
                    style={[
                      styles.cardioChipText,
                      cardioSelected && (bodyMode === "primary" ? styles.chipTextActive : styles.chipTextActiveSecondary),
                    ]}
                  >
                    Cardio
                  </Text>
                </Pressable>
              ) : null}
            </View>
          </Card>

          <View style={styles.summaryGroup}>
            <SelectedMusclesSection
              title="Primary (required)"
              values={[...primaryBodyParts]}
              labels={zoneLabels}
              variant="primary"
              onRemove={(v) => toggleBodyPartChip("primary", v)}
              emptyHint="Tap the body above, in Primary mode, to add the muscles this workout should focus on."
            />
            <SelectedMusclesSection
              title="Secondary (optional)"
              values={[...secondaryBodyParts]}
              labels={zoneLabels}
              variant="secondary"
              onRemove={(v) => toggleBodyPartChip("secondary", v)}
              emptyHint="Tap the body above, in Secondary mode, to add extra areas for variety."
            />
          </View>

          <Pressable
            onPress={() => {
              animateLayout();
              setShowFullList((v) => !v);
            }}
            style={styles.fullListToggle}
            accessibilityRole="button"
            accessibilityState={{ expanded: showFullList }}
            accessibilityLabel={showFullList ? "Hide full muscle list" : "Select from full muscle list"}
          >
            <Ionicons name="list-outline" size={13} color={Color.textMuted} />
            <Text style={styles.fullListToggleText}>{showFullList ? "Hide full list" : "Select from list"}</Text>
          </Pressable>

          {showFullList ? (
            <>
              <Text style={[styles.fieldLabel, { marginTop: Spacing.sm }]}>All primary options</Text>
              <ChipGroup
                options={data.filters.bodyParts}
                selected={primaryBodyParts}
                labels={zoneLabels}
                variant="primary"
                onToggle={(v) => toggleBodyPartChip("primary", v)}
              />

              <Text style={[styles.fieldLabel, { marginTop: Spacing.sm }]}>All secondary options</Text>
              <ChipGroup
                options={data.filters.bodyParts}
                selected={secondaryBodyParts}
                labels={zoneLabels}
                variant="secondary"
                onToggle={(v) => toggleBodyPartChip("secondary", v)}
              />
            </>
          ) : null}
            </>
          ) : null}
            </>
          ) : (
            <>
              <Text style={styles.groupHeader}>Programme setup</Text>

              <Text style={styles.fieldLabel}>Goal</Text>
              <View style={styles.chipRow}>
                {GOAL_PRESETS.map((g) => (
                  <Pressable key={g} onPress={() => selectGoal(g)} style={[styles.chip, goal === g && styles.chipActive]}>
                    <Text style={[styles.chipText, goal === g && styles.chipTextActive]}>{g}</Text>
                  </Pressable>
                ))}
              </View>

              {goal !== "Build muscle" ? (
                <>
                  <Text style={[styles.fieldLabel, { marginTop: Spacing.md }]}>Structure</Text>
                  <Text style={styles.sectionSub}>
                    Full Body alternates upper and lower each session. Upper/Lower dedicates each day to one half.
                  </Text>
                  <View style={styles.chipRow}>
                    <Pressable
                      onPress={() => {
                        tapFeedback();
                        setSplitPreference("fullBody");
                      }}
                      style={[styles.chip, splitPreference === "fullBody" && styles.chipActive]}
                    >
                      <Text style={[styles.chipText, splitPreference === "fullBody" && styles.chipTextActive]}>Full Body</Text>
                    </Pressable>
                    <Pressable
                      onPress={() => {
                        tapFeedback();
                        setSplitPreference("upperLower");
                      }}
                      style={[styles.chip, splitPreference === "upperLower" && styles.chipActive]}
                    >
                      <Text style={[styles.chipText, splitPreference === "upperLower" && styles.chipTextActive]}>
                        Upper / Lower
                      </Text>
                    </Pressable>
                  </View>
                </>
              ) : null}

              <Text style={[styles.fieldLabel, { marginTop: Spacing.md }]}>Programme length</Text>
              <View style={styles.chipRow}>
                {WEEKS_PRESETS.map((w) => (
                  <Pressable
                    key={w}
                    onPress={() => selectPresetWeeks(w)}
                    style={[styles.chip, lengthMode === "preset" && weeks === w && styles.chipActive]}
                  >
                    <Text style={[styles.chipText, lengthMode === "preset" && weeks === w && styles.chipTextActive]}>
                      {w} weeks
                    </Text>
                  </Pressable>
                ))}
                <Pressable
                  onPress={openCustomEndDate}
                  style={[styles.chip, styles.chipIconRow, lengthMode === "custom" && styles.chipActive]}
                >
                  <Ionicons
                    name="calendar-outline"
                    size={13}
                    color={lengthMode === "custom" ? Color.gold : Color.textMuted}
                  />
                  <Text style={[styles.chipText, lengthMode === "custom" && styles.chipTextActive, { marginLeft: 4 }]}>
                    Custom date
                  </Text>
                </Pressable>
              </View>

              {lengthMode === "custom" && customEndDate && !showEndDatePicker ? (
                <Pressable onPress={() => setShowEndDatePicker(true)} style={styles.customEndDateRow}>
                  <Ionicons name="flag-outline" size={13} color={Color.gold} />
                  <Text style={styles.customEndDateText}>
                    Ends {formatEndDate(customEndDate)} · ~{effectiveWeeks} week{effectiveWeeks === 1 ? "" : "s"}
                  </Text>
                  <Text style={styles.changeLinkText}>Change</Text>
                </Pressable>
              ) : null}

              {lengthMode === "custom" && showEndDatePicker ? (
                <MonthDatePicker
                  value={customEndDate ?? todayISO()}
                  minDate={todayISO()}
                  onChange={(iso) => {
                    tapFeedback();
                    setCustomEndDate(iso);
                    setShowEndDatePicker(false);
                  }}
                />
              ) : null}

              <Text style={[styles.fieldLabel, { marginTop: Spacing.md }]}>Days per week</Text>
              <View style={styles.chipRow}>
                {DAYS_PER_WEEK_PRESETS.map((d) => (
                  <Pressable
                    key={d}
                    onPress={() => setDaysPerWeek(d)}
                    style={[styles.chip, daysPerWeek === d && styles.chipActive]}
                  >
                    <Text style={[styles.chipText, daysPerWeek === d && styles.chipTextActive]}>{d}</Text>
                  </Pressable>
                ))}
              </View>
            </>
          )}

          {mode === "workout" && workoutStructure !== "chooseAreas" ? (
            <SessionOptions
              level={levelValue}
              onLevel={(v) => {
                setLevelTouched(true);
                setLevel(v);
              }}
              intent={intent}
              onIntent={setIntent}
              format={sessionFormat}
              onFormat={setSessionFormat}
              injuries={injuries}
              onToggleInjury={toggleInjury}
              lockedInjuries={autoInjuries}
              note={sessionNote}
              onNote={setSessionNote}
              pregnancyLabel={
                pregnancyData?.isPregnant ? ({ 1: "first trimester", 2: "second trimester", 3: "third trimester" } as Record<string, string>)[String(pregnancyData.estimate.trimester)] ?? null : null
              }
            />
          ) : null}

          {mode === "workout" && workoutStructure !== "chooseAreas" ? (
            <Pressable onPress={() => router.push("/benchmarks")} style={{ paddingVertical: 10 }} accessibilityRole="button">
              <Text style={[styles.chipText, { textDecorationLine: "underline" }]}>
                {hasAnyBenchmark(benchmarkValues) ? "Edit your benchmarks (used for suggested weights)" : "Add your lifts to get suggested weights"}
              </Text>
            </Pressable>
          ) : null}

          {mode === "programme" ? <Text style={styles.groupHeader}>Practical constraints</Text> : null}

          <Text style={mode === "programme" ? styles.fieldLabel : styles.sectionLabel}>
            {mode === "workout" ? "TIME AVAILABLE" : "Session length"}
          </Text>
          <View style={styles.chipRow}>
            {TIME_PRESETS.map((mins) => (
              <Pressable
                key={mins}
                onPress={() => setTimeMinutes(mins)}
                style={[styles.chip, timeMinutes === mins && styles.chipActive]}
              >
                <Text style={[styles.chipText, timeMinutes === mins && styles.chipTextActive]}>{mins} min</Text>
              </Pressable>
            ))}
          </View>

          <Text style={[mode === "programme" ? styles.fieldLabel : styles.sectionLabel, { marginTop: Spacing.md }]}>
            {mode === "workout" ? "EQUIPMENT AVAILABLE — OPTIONAL" : "Available equipment"}
          </Text>
          <Text style={styles.equipmentStatus}>
            {equipmentSlugs.length > 0
              ? `Using ${equipmentSlugs.length} item${equipmentSlugs.length === 1 ? "" : "s"}${selectedProfile ? ` from "${selectedProfile.name}"` : ""}`
              : "Any equipment — leave blank to allow anything"}
          </Text>

          <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.profileRow}>
            {(gymProfilesData?.profiles ?? []).map((profile) => (
              <Pressable
                key={profile.id}
                onPress={() => selectProfile(profile.id, profile.equipmentSlugs)}
                style={[styles.profileChip, selectedGymProfileId === profile.id && styles.profileChipActive]}
              >
                <Text style={styles.profileChipIcon}>{profile.icon ?? "🏋️"}</Text>
                <Text style={[styles.profileChipText, selectedGymProfileId === profile.id && styles.profileChipTextActive]}>
                  {profile.name}
                </Text>
              </Pressable>
            ))}
            <Pressable onPress={() => router.push("/gym-profile-builder")} style={styles.addProfileChip}>
              <Ionicons name="add" size={16} color={Color.gold} />
              <Text style={styles.addProfileChipText}>New profile</Text>
            </Pressable>
          </ScrollView>

          {(gymProfilesData?.profiles.length ?? 0) === 0 ? (
            <Text style={styles.emptyProfileHint}>No saved profiles yet — pick equipment below, or save one for next time.</Text>
          ) : null}

          <Pressable onPress={() => setShowEquipmentEditor((v) => !v)} style={styles.editEquipmentRow}>
            <Text style={styles.editEquipmentText}>{selectedProfile ? "Edit equipment" : "Choose equipment"}</Text>
            <Ionicons name={showEquipmentEditor ? "chevron-up" : "chevron-down"} size={13} color={Color.textMuted} />
          </Pressable>

          {showEquipmentEditor ? (
            <EquipmentPicker catalog={equipmentCatalogData} selectedSlugs={equipmentSlugs} onToggle={toggleEquipmentSlug} />
          ) : null}

          {mode === "programme" ? (
            <>
              <Text style={styles.groupHeader}>Context for your programme</Text>

              {isSportsGoal ? (
                <>
                  <Text style={styles.fieldLabel}>Sport</Text>
                  <SportField value={sport} onChange={selectSport} />

                  {sport ? (
                    <TextField
                      label="Position / event / role"
                      value={sportDetail}
                      onChangeText={setSportDetail}
                      placeholder={SPORT_DETAIL_PLACEHOLDER[sport] ?? "Position, role, or event"}
                      style={{ marginTop: Spacing.xs }}
                    />
                  ) : null}
                </>
              ) : null}

              <TextField
                label="Additional notes for your coach"
                value={notes}
                onChangeText={setNotes}
                placeholder="e.g. 10K race in 6 weeks, returning from a hamstring injury, limited to a home gym, boxing bout in 8 weeks"
                multiline
                numberOfLines={2}
                maxLength={500}
                // TextField's base style has a fixed height:48, which wins
                // over a same-object minHeight override and pins the box to
                // one line regardless of content — height:undefined clears
                // that fixed value so the native multiline auto-grow (up to
                // maxHeight, then it scrolls internally) actually works.
                style={{ height: undefined, minHeight: 56, maxHeight: 140, textAlignVertical: "top" }}
              />
            </>
          ) : null}

          {error ? <Text style={styles.error}>{error}</Text> : null}

          {mode === "workout" ? (
            <Button title="Generate workout" onPress={handleGenerate} style={{ marginTop: Spacing.lg }} />
          ) : (
            <Button
              title="Generate programme"
              onPress={handleGenerateProgramme}
              loading={generateProgramme.isPending}
              style={{ marginTop: Spacing.lg }}
            />
          )}
        </KeyboardAwareScroll>
      )}
          {preview ? (
        <PlanPreview
          exercises={preview.exercises}
          notes={preview.notes}
          onStart={startPreview}
          onRegenerate={handleGenerate}
          onClose={() => setPreview(null)}
        />
      ) : null}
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
    modeToggleWrap: {
      flexDirection: "row",
      justifyContent: "center",
      gap: Spacing.sm,
      paddingHorizontal: Spacing.lg,
      paddingBottom: Spacing.md,
    },
    modePill: {
      minWidth: 120,
      alignItems: "center",
      borderRadius: Radius.pill,
      borderWidth: 1,
      borderColor: "transparent",
      backgroundColor: Color.surface2,
      paddingHorizontal: Spacing.lg,
      paddingVertical: 10,
    },
    modePillActive: { borderColor: Color.gold, backgroundColor: Color.gold },
    modePillText: { fontSize: 13, fontWeight: "700", color: Color.textMuted },
    modePillTextActive: { color: Color.goldForeground },
    centerFill: { flex: 1, alignItems: "center", justifyContent: "center", padding: Spacing.xl },
    errorText: { color: Color.textMuted, fontSize: 14 },
    scroll: { paddingHorizontal: Spacing.lg, paddingBottom: Spacing.xxl },
    tierCard: { padding: Spacing.md, marginTop: Spacing.md },
    tierHeaderRow: { flexDirection: "row", alignItems: "center", gap: Spacing.xs },
    tierDot: { width: 8, height: 8, borderRadius: 4 },
    tierTitle: { fontSize: 13, fontWeight: "700", color: Color.textPrimary },
    tierRationale: { fontSize: 14, color: Color.textMuted, marginTop: 4, lineHeight: 20 },
    sectionLabel: { fontSize: 19, fontWeight: "600", color: Color.textPrimary, marginTop: Spacing.lg },
    sectionSub: { fontSize: 14, color: Color.textFaint, marginTop: 2, marginBottom: Spacing.sm },
    // The one loud label per logical group ("Programme setup", "Practical
    // constraints", "Context for AI") — everything under it uses the quieter
    // fieldLabel below, so the page reads as three groups, not six-plus
    // equally-shouting eyebrows in a row.
    groupHeader: {
      fontSize: 15,
      fontWeight: "700",
      letterSpacing: -0.2,
      color: Color.textPrimary,
      marginTop: Spacing.xl,
      marginBottom: Spacing.sm,
    },
    fieldLabel: { fontSize: 13, fontWeight: "600", color: Color.textSecondary, marginBottom: 6 },
    chipRow: { flexDirection: "row", flexWrap: "wrap", gap: Spacing.xs },
    chipIconRow: { flexDirection: "row", alignItems: "center" },
    // Sport field — a tap-to-open modal list (see SportField), not a chip
    // row, so 16 sports never require horizontal scrolling to browse.
    sportField: {
      flexDirection: "row",
      alignItems: "center",
      justifyContent: "space-between",
      height: 44,
      borderRadius: Radius.md,
      borderWidth: 1,
      borderColor: "transparent",
      backgroundColor: Color.surface2,
      paddingHorizontal: Spacing.md,
    },
    sportFieldValue: { fontSize: 14, color: Color.textPrimary },
    sportFieldPlaceholder: { fontSize: 14, color: Color.textFaint },
    sportModalSafe: { flex: 1, backgroundColor: Color.bg0 },
    sportModalHeader: {
      flexDirection: "row",
      alignItems: "center",
      justifyContent: "space-between",
      paddingHorizontal: Spacing.lg,
      paddingVertical: Spacing.md,
    },
    sportModalTitle: { fontSize: 16, fontWeight: "700", color: Color.textPrimary },
    sportRow: {
      flexDirection: "row",
      alignItems: "center",
      justifyContent: "space-between",
      paddingHorizontal: Spacing.lg,
      paddingVertical: Spacing.md,
      borderBottomWidth: 1,
      borderBottomColor: Color.borderSubtle,
    },
    sportRowText: { fontSize: 14, color: Color.textPrimary },
    // Selected-custom-date summary — replaces the raw calendar once a date is
    // picked, rather than leaving the picker permanently open or showing a
    // second control alongside the still-highlighted duration chips.
    customEndDateRow: {
      flexDirection: "row",
      alignItems: "center",
      gap: 6,
      marginTop: Spacing.sm,
      paddingHorizontal: Spacing.sm,
      paddingVertical: 8,
      borderRadius: Radius.md,
      backgroundColor: Color.goldWeak,
    },
    customEndDateText: { flex: 1, fontSize: 14, fontWeight: "600", color: Color.textPrimary },
    changeLinkText: { fontSize: 14, fontWeight: "600", color: Color.gold },
    equipmentStatus: { fontSize: 14, color: Color.textFaint, marginTop: 2, marginBottom: Spacing.sm },
    chip: {
      flexDirection: "row",
      alignItems: "center",
      borderRadius: Radius.pill,
      paddingHorizontal: Spacing.md,
      paddingVertical: 8, backgroundColor: Color.surface2, minHeight: 40, justifyContent: "center" },
    chipActive: { borderColor: Color.gold, backgroundColor: Color.gold },
    chipActiveSecondary: { borderColor: Color.accentData, backgroundColor: "rgba(85,196,254,0.12)" },
    chipText: { fontSize: 14, fontWeight: "600", color: Color.textMuted, textTransform: "capitalize" },
    chipTextActive: { color: Color.goldForeground },
    chipTextActiveSecondary: { color: Color.accentData },
    // Collapsed-by-default review area — replaces the old always-open chip
    // wall. Header alone (dot + title + live count/name summary + chevron)
    // is the whole feedback loop; expanding is only for removing chips.
    summaryGroup: { marginTop: Spacing.md, gap: Spacing.xs },
    summarySection: {
      borderRadius: Radius.md,
      borderWidth: 1,
      borderColor: "transparent",
      backgroundColor: Color.surface2,
      overflow: "hidden",
    },
    summaryHeader: {
      flexDirection: "row",
      alignItems: "center",
      gap: Spacing.sm,
      paddingHorizontal: Spacing.md,
      paddingVertical: Spacing.sm + 2,
    },
    summaryDot: { width: 8, height: 8, borderRadius: 4 },
    summaryHeaderText: { flex: 1 },
    summaryTitle: { fontSize: 14, fontWeight: "700", color: Color.textPrimary },
    summaryMeta: { fontSize: 14, fontWeight: "500", color: Color.textMuted },
    summaryEmptyText: {
      fontSize: 13,
      color: Color.textFaint,
      lineHeight: 18,
      paddingHorizontal: Spacing.md,
      paddingBottom: Spacing.sm,
    },
    summaryChipRow: {
      flexDirection: "row",
      flexWrap: "wrap",
      gap: Spacing.xs,
      paddingHorizontal: Spacing.md,
      paddingBottom: Spacing.sm,
    },
    fullListToggle: {
      flexDirection: "row",
      alignItems: "center",
      justifyContent: "center",
      gap: 6,
      marginTop: Spacing.sm,
      paddingVertical: 6,
    },
    fullListToggleText: { fontSize: 13, fontWeight: "600", color: Color.textMuted },
    // The diagram module reads as one contained "picker" panel — Front/Back,
    // Primary/Secondary, the silhouette, and the cardio pill all live inside
    // it, rather than floating loose against the screen background.
    diagramCard: { marginTop: Spacing.xs },
    diagramCardInner: { padding: Spacing.md, alignItems: "center" },
    segmentGroup: {
      flexDirection: "row",
      gap: 4,
      padding: 4,
      borderRadius: Radius.md,
      backgroundColor: Color.bg0,
    },
    segment: { minWidth: 64, alignItems: "center", paddingHorizontal: Spacing.md, paddingVertical: 8, borderRadius: Radius.sm },
    segmentActive: { backgroundColor: Color.gold },
    segmentText: { fontSize: 14, fontWeight: "600", color: Color.textMuted },
    segmentTextActive: { color: Color.goldForeground },
    // Both modes shown at once (rather than one button whose label changes)
    // so it's always visually obvious which one is active, and the dot color
    // pre-teaches the gold/blue coding used on the silhouette itself.
    modeSegmentGroup: {
      flexDirection: "row",
      gap: Spacing.xs,
      marginTop: Spacing.sm,
    },
    modeSegment: {
      flexDirection: "row",
      alignItems: "center",
      gap: 6,
      borderRadius: Radius.pill,
      backgroundColor: Color.bg0,
      paddingHorizontal: Spacing.md,
      paddingVertical: 8 },
    modeSegmentActivePrimary: { borderColor: Color.gold, backgroundColor: Color.goldWeak },
    modeSegmentActiveSecondary: { borderColor: Color.accentData, backgroundColor: "rgba(85,196,254,0.12)" },
    modeDot: { width: 7, height: 7, borderRadius: 4 },
    modeSegmentText: { fontSize: 14, fontWeight: "600", color: Color.textMuted },
    modeSegmentTextActivePrimary: { color: Color.gold },
    modeSegmentTextActiveSecondary: { color: Color.accentData },
    diagramWrap: { alignItems: "center", paddingVertical: Spacing.md },
    cardioChip: {
      flexDirection: "row",
      alignItems: "center",
      gap: 6,
      borderRadius: Radius.pill,
      paddingHorizontal: Spacing.md,
      paddingVertical: 8,
      marginTop: Spacing.xs, backgroundColor: Color.surface2, minHeight: 40, justifyContent: "center" },
    cardioChipText: { fontSize: 14, fontWeight: "600", color: Color.textMuted },
    profileRow: { gap: Spacing.xs, paddingBottom: 2 },
    profileChip: {
      flexDirection: "row",
      alignItems: "center",
      gap: 6,
      borderRadius: Radius.pill,
      borderWidth: 1,
      borderColor: "transparent",
      backgroundColor: Color.surface2,
      paddingHorizontal: Spacing.md,
      paddingVertical: 8, minHeight: 40, justifyContent: "center" },
    profileChipActive: { borderColor: Color.gold, backgroundColor: Color.gold },
    profileChipIcon: { fontSize: 14 },
    profileChipText: { fontSize: 14, fontWeight: "600", color: Color.textMuted },
    profileChipTextActive: { color: Color.goldForeground },
    addProfileChip: {
      flexDirection: "row",
      alignItems: "center",
      gap: 4,
      borderRadius: Radius.pill,
      paddingHorizontal: Spacing.md,
      paddingVertical: 8, backgroundColor: Color.surface2, minHeight: 40, justifyContent: "center" },
    addProfileChipText: { fontSize: 14, fontWeight: "600", color: Color.gold },
    emptyProfileHint: { fontSize: 13, color: Color.textFaint, marginTop: Spacing.xs, lineHeight: 18 },
    editEquipmentRow: { flexDirection: "row", alignItems: "center", gap: 6, marginTop: Spacing.sm, marginBottom: Spacing.sm },
    editEquipmentText: { fontSize: 14, fontWeight: "600", color: Color.textMuted },
    error: { fontSize: 14, color: Color.danger, marginTop: Spacing.md },
  })
);
