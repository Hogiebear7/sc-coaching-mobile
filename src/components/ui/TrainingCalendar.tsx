import { Ionicons } from "@expo/vector-icons";
import { useLayoutEffect, useMemo, useState, type RefObject } from "react";
import { Pressable, StyleSheet, Text, View } from "react-native";
import { Gesture, GestureDetector } from "react-native-gesture-handler";
import Animated, { useAnimatedStyle, useSharedValue, withSpring, withTiming, type SharedValue } from "react-native-reanimated";
import { scheduleOnRN } from "react-native-worklets";

import { AppRadius } from "@/constants/theme";
import { isoDate, monthRows, rowOf, weekMiddle } from "@/lib/calendar-grid";
import { selectionFeedback } from "@/lib/haptics";
import type { DayKind, DaySymbol } from "@/lib/day-kinds";
import { makeStyles, useAppTheme } from "@/lib/theme";

// Every row is this tall, so the calendar can be sized and slid without measuring.
const ROW = 63;
const SPRING = { damping: 24, stiffness: 230, mass: 0.7, overshootClamping: true };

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

function parse(dateISO: string): Date {
  return new Date(`${dateISO}T00:00:00`);
}

/** A day from the neighbouring month: full strength in the week view, faded as the month opens. */
function Fade({ outside, open, children }: { outside: boolean; open: SharedValue<number>; children: React.ReactNode }) {
  const style = useAnimatedStyle(() => ({ opacity: outside ? 1 - 0.65 * open.get() : 1 }));
  return <Animated.View style={style}>{children}</Animated.View>;
}

/**
 * The Train calendar: this week as a row of days, with a symbol on each day you trained (filled) or plan to train (outline).
 * Drag it down, or tap the handle, to open the whole month; the arrows then move a month at a time.
 * The month is always laid out: opening only changes how much of it shows, so it follows the finger with nothing re-drawn mid-drag.
 */
export function TrainingCalendar({
  selectedDate,
  today,
  symbolFor,
  onSelect,
  scrollRef,
}: {
  selectedDate: string;
  today: string;
  symbolFor: (date: string) => DaySymbol | null;
  onSelect: (date: string) => void;
  /** The page's scroll view: it waits while the calendar decides whether a drag is its own. */
  scrollRef: RefObject<unknown>;
}) {
  const styles = useStyles();
  const { colors } = useAppTheme();
  const [expanded, setExpanded] = useState(false);
  // A day in what is on show. In the week view it is that week's Thursday, so the title and the month grid agree.
  const [anchor, setAnchor] = useState(() => weekMiddle(parse(selectedDate)));
  const rows = useMemo(() => monthRows(anchor), [anchor]);
  const activeRow = rowOf(rows, anchor);

  // 0 = one week, 1 = whole month.
  const open = useSharedValue(0);
  const startOpen = useSharedValue(0);
  const row = useSharedValue(activeRow);
  const count = useSharedValue(rows.length);
  useLayoutEffect(() => {
    row.set(activeRow);
    count.set(withTiming(rows.length, { duration: 180 }));
  }, [activeRow, rows.length, row, count]);

  const clip = useAnimatedStyle(() => ({ height: ROW + (count.get() - 1) * ROW * open.get() }));
  const slide = useAnimatedStyle(() => ({ transform: [{ translateY: -row.get() * ROW * (1 - open.get()) }] }));

  // Before the month closes, choose the week it will close onto: the selected day's, if it is in the month on show.
  function aimAtSelected() {
    const sel = parse(selectedDate);
    const mid = weekMiddle(sel);
    if (sel.getMonth() === anchor.getMonth() && mid.getMonth() === anchor.getMonth() && mid.getFullYear() === anchor.getFullYear()) setAnchor(sel);
  }

  function settled(next: boolean) {
    selectionFeedback();
    if (!next) setAnchor((a) => weekMiddle(a));
    setExpanded(next);
  }

  function toggle() {
    if (expanded) aimAtSelected();
    open.set(withSpring(expanded ? 0 : 1, SPRING));
    settled(!expanded);
  }

  // Only the useful direction is claimed (down to open, up to close), so the page still scrolls the other way.
  const pan = Gesture.Pan()
    .activeOffsetY(expanded ? -6 : 6)
    .failOffsetY(expanded ? 6 : -6)
    .failOffsetX([-24, 24])
    .blocksExternalGesture(scrollRef as RefObject<React.ComponentType | undefined>)
    .onStart(() => {
      startOpen.set(open.get());
      if (expanded) scheduleOnRN(aimAtSelected);
    })
    .onUpdate((e) => {
      const travel = Math.max(1, (count.get() - 1) * ROW);
      open.set(Math.min(1, Math.max(0, startOpen.get() + e.translationY / travel)));
    })
    .onEnd((e) => {
      // A flick decides it; otherwise whichever end is nearer.
      const next = Math.abs(e.velocityY) > 250 ? e.velocityY > 0 : open.get() > 0.5;
      const travel = Math.max(1, (count.get() - 1) * ROW);
      open.set(withSpring(next ? 1 : 0, { ...SPRING, velocity: e.velocityY / travel }));
      if (next !== expanded) scheduleOnRN(settled, next);
    });

  function step(dir: -1 | 1) {
    selectionFeedback();
    setAnchor((a) => {
      if (!expanded) return new Date(a.getFullYear(), a.getMonth(), a.getDate() + dir * 7);
      // The 4th: its week always belongs to this month, so closing never jumps to the month before.
      return new Date(a.getFullYear(), a.getMonth() + dir, 4);
    });
  }

  const title = anchor.toLocaleDateString(undefined, { month: "long", year: "numeric" });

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

      <GestureDetector gesture={pan}>
        <View collapsable={false}>
          <Animated.View style={[styles.clip, clip]}>
            <Animated.View style={slide}>
          {rows.map((week, r) => (
            <View key={r} style={styles.row} importantForAccessibility={!expanded && r !== activeRow ? "no-hide-descendants" : "auto"} accessibilityElementsHidden={!expanded && r !== activeRow}>
              {week.map((d) => {
                const date = isoDate(d);
                const sym = symbolFor(date);
                const isSelected = date === selectedDate;
                const isToday = date === today;
                const outside = d.getMonth() !== anchor.getMonth();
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
                    <Fade outside={outside} open={open}>
                      <View style={[styles.circle, isToday && styles.circleToday, isSelected && styles.circleSelected]}>
                        <Text style={[styles.day, isSelected && styles.dayOn]}>{d.getDate()}</Text>
                      </View>
                    </Fade>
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
            </Animated.View>
          </Animated.View>
          <Pressable onPress={toggle} style={styles.handleArea} accessibilityRole="button" accessibilityLabel={expanded ? "Show this week only" : "Show the whole month"}>
            <View style={styles.handle} />
          </Pressable>
        </View>
      </GestureDetector>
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
    clip: { overflow: "hidden" },
    row: { flexDirection: "row", height: ROW },
    cell: { flex: 1, alignItems: "center", paddingVertical: 3 },
    circle: { width: 38, height: 38, borderRadius: AppRadius.control + 12, borderWidth: 1.5, borderColor: c.hairline, alignItems: "center", justifyContent: "center" },
    circleToday: { borderColor: c.text },
    circleSelected: { borderColor: c.primary, backgroundColor: c.primary },
    day: { fontSize: 15, fontWeight: "600", color: c.text, fontVariant: ["tabular-nums"] },
    dayOn: { color: c.onPrimary },
    badgeSlot: { height: 18, marginTop: 1, alignItems: "center", justifyContent: "center" },
    handleArea: { alignItems: "center", paddingTop: 6, paddingBottom: 4, minHeight: 28, justifyContent: "center" },
    handle: { width: 40, height: 4, borderRadius: 2, backgroundColor: c.hairline },
  }),
);
