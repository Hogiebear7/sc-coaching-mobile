import { Ionicons } from "@expo/vector-icons";
import { useRouter } from "expo-router";
import { useState, type ReactNode } from "react";
import { Pressable, StyleSheet, Text, View } from "react-native";

import { Radius, Spacing } from "@/constants/theme";
import { tapFeedback } from "@/lib/haptics";
import { makeLegacyStyles, useLegacyColors } from "@/lib/theme";

// Small shared pieces for the dishes, shared-recipe and shared-list screens.

export function ScreenHeader({ title, right }: { title: string; right?: ReactNode }) {
  const styles = useStyles();
  const Color = useLegacyColors();
  const router = useRouter();
  return (
    <View style={styles.header}>
      <Pressable onPress={() => router.back()} hitSlop={12} style={styles.back} accessibilityRole="button" accessibilityLabel="Back">
        <Ionicons name="chevron-back" size={24} color={Color.textPrimary} />
      </Pressable>
      <Text style={styles.title} numberOfLines={1}>
        {title}
      </Text>
      <View style={styles.right}>{right}</View>
    </View>
  );
}

/** A row of tappable chips. `selected` holds the chosen values; tapping toggles one (or, with `single`, picks it or clears it). */
export function ChipRow({
  options,
  selected,
  onChange,
  single = false,
}: {
  options: readonly { value: string; label: string }[];
  selected: string[];
  onChange: (next: string[]) => void;
  single?: boolean;
}) {
  const styles = useStyles();
  return (
    <View style={styles.chips}>
      {options.map((o) => {
        const on = selected.includes(o.value);
        return (
          <Pressable
            key={o.value}
            onPress={() => {
              tapFeedback();
              if (single) onChange(on ? [] : [o.value]);
              else onChange(on ? selected.filter((v) => v !== o.value) : [...selected, o.value]);
            }}
            style={[styles.chip, on && styles.chipOn]}
            accessibilityRole="button"
            accessibilityState={{ selected: on }}
          >
            <Text style={[styles.chipText, on && styles.chipTextOn]}>{o.label}</Text>
          </Pressable>
        );
      })}
    </View>
  );
}

/**
 * THE standard for an expandable pick-list row in the app: rows sit 12 px apart (Spacing.sm + 4). One pick-list (Meal, Type, Diet, Collections...) folded into a single row that opens to show its chips. The row names what is chosen, so the filters stay tidy however many
 * options a group gets later. Closed by default; the chosen values are always visible on the row.
 */
export function ChipGroup({
  title,
  options,
  selected,
  onChange,
  single = false,
  emptyLabel = "Any",
}: {
  title: string;
  options: readonly { value: string; label: string }[];
  selected: string[];
  onChange: (next: string[]) => void;
  single?: boolean;
  emptyLabel?: string;
}) {
  const styles = useStyles();
  const Color = useLegacyColors();
  const [open, setOpen] = useState(false);
  const summary = selected.map((v) => options.find((o) => o.value === v)?.label ?? v).join(", ");
  return (
    <View style={styles.group}>
      <Pressable
        onPress={() => {
          tapFeedback();
          setOpen((o) => !o);
        }}
        style={styles.groupHeader}
        accessibilityRole="button"
        accessibilityState={{ expanded: open }}
        accessibilityLabel={`${title}, ${summary || emptyLabel}`}
      >
        <Text style={styles.groupTitle}>{title}</Text>
        <Text style={[styles.groupSummary, selected.length > 0 && styles.groupSummaryOn]} numberOfLines={1}>
          {summary || emptyLabel}
        </Text>
        <Ionicons name={open ? "chevron-up" : "chevron-down"} size={18} color={Color.textMuted} />
      </Pressable>
      {open ? (
        <View style={styles.groupBody}>
          <ChipRow options={options} selected={selected} onChange={onChange} single={single} />
        </View>
      ) : null}
    </View>
  );
}

export function TagPills({ values }: { values: string[] }) {
  const styles = useStyles();
  if (values.length === 0) return null;
  return (
    <View style={styles.chips}>
      {values.map((v) => (
        <View key={v} style={styles.pill}>
          <Text style={styles.pillText}>{v}</Text>
        </View>
      ))}
    </View>
  );
}

export function SectionLabel({ children }: { children: string }) {
  const styles = useStyles();
  return <Text style={styles.sectionLabel}>{children}</Text>;
}

export const useStyles = makeLegacyStyles((Color) =>
  StyleSheet.create({
    header: { flexDirection: "row", alignItems: "center", paddingHorizontal: Spacing.lg, paddingVertical: Spacing.md },
    back: { width: 44, height: 44, alignItems: "center", justifyContent: "center", marginLeft: -8 },
    title: { flex: 1, fontSize: 20, fontWeight: "600", color: Color.textPrimary, textAlign: "center" },
    right: { minWidth: 44, alignItems: "flex-end" },
    chips: { flexDirection: "row", flexWrap: "wrap", gap: 8 },
    chip: { borderWidth: 1, borderColor: Color.borderSubtle, borderRadius: Radius.pill, paddingHorizontal: 12, paddingVertical: 7, backgroundColor: Color.surface1 },
    chipOn: { borderColor: Color.gold, backgroundColor: Color.surface2 },
    chipText: { fontSize: 13, color: Color.textMuted, fontWeight: "600" },
    chipTextOn: { color: Color.textPrimary },
    pill: { borderRadius: Radius.pill, paddingHorizontal: 9, paddingVertical: 3, backgroundColor: Color.surface1 },
    pillText: { fontSize: 12, color: Color.textMuted, fontWeight: "600" },
    group: { backgroundColor: Color.surface1, borderRadius: Radius.md, marginTop: Spacing.sm + 4, overflow: "hidden" },
    groupHeader: { flexDirection: "row", alignItems: "center", gap: 10, paddingHorizontal: Spacing.md, minHeight: 48 },
    groupTitle: { fontSize: 14, fontWeight: "700", color: Color.textPrimary },
    groupSummary: { flex: 1, fontSize: 13, color: Color.textMuted, textAlign: "right" },
    groupSummaryOn: { color: Color.gold, fontWeight: "600" },
    groupBody: { paddingHorizontal: Spacing.md, paddingBottom: Spacing.md, paddingTop: 2 },
    sectionLabel: { fontSize: 13, fontWeight: "700", color: Color.textMuted, marginTop: Spacing.lg, marginBottom: 8, textTransform: "uppercase", letterSpacing: 0.5 },
  })
);
