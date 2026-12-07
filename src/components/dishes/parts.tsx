import { Ionicons } from "@expo/vector-icons";
import { useRouter } from "expo-router";
import type { ReactNode } from "react";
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
    sectionLabel: { fontSize: 13, fontWeight: "700", color: Color.textMuted, marginTop: Spacing.lg, marginBottom: 8, textTransform: "uppercase", letterSpacing: 0.5 },
  })
);
