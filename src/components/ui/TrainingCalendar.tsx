import { Ionicons } from "@expo/vector-icons";
import { useCallback, useMemo, useState } from "react";
import { LayoutAnimation, PanResponder, Platform, Pressable, StyleSheet, Text, UIManager, View } from "react-native";

import { AppRadius } from "@/constants/theme";
import { selectionFeedback } from "@/lib/haptics";
import type { DayKind, DaySymbol } from "@/lib/day-kinds";
import { makeStyles, useAppTheme } from "@/lib/theme";

if (Platform.OS === "android" && UIManager.setLayoutAnimationEnabledExperimental) UIManager.setLayoutAnimationEnabledExperimental(true);

// One soft ease for opening, closing and paging, so the rows glide instead of jumping.
const GLIDE = {
  duration: 280,
  create: { type: LayoutAnimation.Types.easeOut, property: LayoutAnimation.Properties.opacity },
  update: { type: LayoutAnimation.Types.easeInEaseOut },
  delete: { type: LayoutAnimation.Types.easeOut, property: LayoutAnimation.Properties.opacity },
};

const WEEKDAYS = ["M", "T", "W", "T", "F", "S", "S"];

const ICON: Record<DayKind, keyof typeof Ionicons.glyphMap> = {
  weights: "barbell",
  run: "walk",
  cycle: "bicycle",
  bodyweight: "body",
  recovery: "body",
  rest: "body",
  sport: "football",
  other: "fitness",
};

const LABEL: Record<DayKind, string> = {
  weights: "weights",
  run: "run",
  cycle: "cycling",
  bodyweight: "bodyweight",
  recovery: "active recovery",
  rest: "rest day",
  sport: "sport",
  other: "other training",
};

function iso(d: Date): string {
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
}

function parse(dateISO: string): Date {
  return new Date(`${dateISO}T00:00:00`);
}

function mondayOf(d: Date): Date {
  const out = new Date(d.getFullYear(), d.getMonth(), d.getDate());
  out.setDate(out.getDate() - ((out.getDay() + 6) % 7));
  return out;
}

/**
 * The Train calendar: this week as a row of days, with a symbol on each day you trained (filled) or plan to train (outline).
 * Pull the handle down, or tap it, to open the whole month; the arrows then move a month at a time.
 */
export function TrainingCalendar({
  selectedDate,
  today,
  symbolFor,
  onSelect,
}: {
  selectedDate: string;
  today: string;
  symbolFor: (date: string) => DaySymbol | null;
  onSelect: (date: string) => void;
}) {
  const styles = useStyles();
  const { colors } = useAppTheme();
  const [expanded, setExpanded] = useState(false);
  // The first day of what is on show: a Monday in the week view, the 1st in the month view.
  const [anchor, setAnchor] = useState(() => mondayOf(parse(selectedDate)));

  const toggle = useCallback(
    (next: boolean) => {
      selectionFeedback();
      LayoutAnimation.configureNext(GLIDE);
      setExpanded(next);
      const base = parse(selectedDate);
      setAnchor(next ? new Date(base.getFullYear(), base.getMonth(), 1) : mondayOf(base));
    },
    [selectedDate],
  );

  const pan = useMemo(
    () =>
      PanResponder.create({
        onStartShouldSetPanResponder: () => true,
        onMoveShouldSetPanResponder: (_e, g) => Math.abs(g.dy) > 6,
        onPanResponderRelease: (_e, g) => {
          if (g.dy > 18 && !expanded) toggle(true);
          else if (g.dy < -18 && expanded) toggle(false);
          else if (Math.abs(g.dy) <= 6) toggle(!expanded);
        },
      }),
    [expanded, toggle],
  );

  function step(dir: -1 | 1) {
    selectionFeedback();
    LayoutAnimation.configureNext(GLIDE);
    setAnchor((a) => (expanded ? new Date(a.getFullYear(), a.getMonth() + dir, 1) : new Date(a.getFullYear(), a.getMonth(), a.getDate() + dir * 7)));
  }

  const days = useMemo(() => {
    if (!expanded) return Array.from({ length: 7 }, (_, i) => new Date(anchor.getFullYear(), anchor.getMonth(), anchor.getDate() + i));
    const first = mondayOf(new Date(anchor.getFullYear(), anchor.getMonth(), 1));
    const last = new Date(anchor.getFullYear(), anchor.getMonth() + 1, 0);
    const count = Math.ceil((Math.round((last.getTime() - first.getTime()) / 86_400_000) + 1) / 7) * 7;
    return Array.from({ length: count }, (_, i) => new Date(first.getFullYear(), first.getMonth(), first.getDate() + i));
  }, [anchor, expanded]);

  // The month name follows the middle of the week on show, so a week that spans two months is named for the one most of it is in.
  const titleDate = expanded ? anchor : new Date(anchor.getFullYear(), anchor.getMonth(), anchor.getDate() + 3);
  const title = titleDate.toLocaleDateString(undefined, { month: "long", year: "numeric" });

  const rows: Date[][] = [];
  for (let i = 0; i < days.length; i += 7) rows.push(days.slice(i, i + 7));

  return (
    <View>
      <View style={styles.header}>
        <Pressable onPress={() => step(-1)} hitSlop={12} style={styles.nav} accessibilityRole="button" accessibilityLabel={expanded ? "Previous month" : "Previous week"}>
          <Ionicons name="chevron-back" size={20} color={colors.text} />
        </Pressable>
        <Text style={styles.title} accessibilityRole="header">
          {title}
        </Text>
        <Pressable onPress={() => step(1)} hitSlop={12} style={styles.nav} accessibilityRole="button" accessibilityLabel={expanded ? "Next month" : "Next week"}>
          <Ionicons name="chevron-forward" size={20} color={colors.text} />
        </Pressable>
      </View>

      <View style={styles.weekdayRow}>
        {WEEKDAYS.map((w, i) => (
          <Text key={i} style={styles.weekday}>
            {w}
          </Text>
        ))}
      </View>

      {rows.map((row, r) => (
        <View key={r} style={styles.row}>
          {row.map((d) => {
            const date = iso(d);
            const sym = symbolFor(date);
            const isSelected = date === selectedDate;
            const isToday = date === today;
            const outside = expanded && d.getMonth() !== anchor.getMonth();
            return (
              <Pressable
                key={date}
                style={styles.cell}
                onPress={() => {
                  if (!isSelected) selectionFeedback();
                  onSelect(date);
                }}
                accessibilityRole="button"
                accessibilityState={{ selected: isSelected }}
                accessibilityLabel={`${d.toLocaleDateString(undefined, { weekday: "long", day: "numeric", month: "long" })}${
                  sym ? `, ${sym.done ? "done" : "planned"}: ${LABEL[sym.kind]}` : ""
                }`}
              >
                <View style={[styles.circle, isToday && styles.circleToday, isSelected && styles.circleSelected, outside && styles.dim]}>
                  <Text style={[styles.day, isSelected && styles.dayOn]}>{d.getDate()}</Text>
                </View>
                <View style={styles.badgeSlot}>
                  {sym ? (
                    <Ionicons name={sym.done ? ICON[sym.kind] : (`${ICON[sym.kind]}-outline` as keyof typeof Ionicons.glyphMap)} size={16} color={sym.done ? colors.success : colors.textMuted} />
                  ) : null}
                </View>
              </Pressable>
            );
          })}
        </View>
      ))}

      <View {...pan.panHandlers} style={styles.handleArea} accessible accessibilityRole="button" accessibilityLabel={expanded ? "Show this week only" : "Show the whole month"}>
        <View style={styles.handle} />
      </View>
    </View>
  );
}

const useStyles = makeStyles((c) =>
  StyleSheet.create({
    header: { flexDirection: "row", alignItems: "center", justifyContent: "space-between", marginBottom: 6 },
    nav: { width: 36, height: 36, alignItems: "center", justifyContent: "center" },
    title: { fontSize: 16, fontWeight: "700", color: c.text },
    weekdayRow: { flexDirection: "row", marginBottom: 2 },
    weekday: { flex: 1, textAlign: "center", fontSize: 12, fontWeight: "600", color: c.textMuted },
    row: { flexDirection: "row" },
    cell: { flex: 1, alignItems: "center", paddingVertical: 3 },
    circle: { width: 38, height: 38, borderRadius: AppRadius.control + 12, borderWidth: 1.5, borderColor: c.hairline, alignItems: "center", justifyContent: "center" },
    circleToday: { borderColor: c.text },
    circleSelected: { borderColor: c.primary, backgroundColor: c.primary },
    dim: { opacity: 0.35 },
    day: { fontSize: 15, fontWeight: "600", color: c.text, fontVariant: ["tabular-nums"] },
    dayOn: { color: c.onPrimary },
    badgeSlot: { height: 18, marginTop: 1, alignItems: "center", justifyContent: "center" },
    handleArea: { alignItems: "center", paddingTop: 6, paddingBottom: 4, minHeight: 28, justifyContent: "center" },
    handle: { width: 40, height: 4, borderRadius: 2, backgroundColor: c.hairline },
  }),
);
