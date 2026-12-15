import { Ionicons } from "@expo/vector-icons";
import { useState } from "react";
import { Pressable, StyleSheet, Text, View } from "react-native";

import { AppRadius } from "@/constants/theme";
import { tapFeedback } from "@/lib/haptics";
import { makeStyles, useAppTheme } from "@/lib/theme";

/** "Why this session": the reasons the generator gave for the workout, kept with it once the workout is started. Closed by default. */
export function WhyThisSession({ notes }: { notes: string[] }) {
  const styles = useStyles();
  const { colors } = useAppTheme();
  const [open, setOpen] = useState(false);
  if (notes.length === 0) return null;
  return (
    <View style={styles.card}>
      <Pressable
        onPress={() => {
          tapFeedback();
          setOpen((v) => !v);
        }}
        style={styles.head}
        accessibilityRole="button"
        accessibilityState={{ expanded: open }}
        accessibilityLabel={`Why this session, ${notes.length} ${notes.length === 1 ? "reason" : "reasons"}`}
      >
        <Ionicons name="sparkles-outline" size={18} color={colors.brand} />
        <Text style={styles.title}>
          Why this session ({notes.length})
        </Text>
        <Ionicons name={open ? "chevron-up" : "chevron-down"} size={18} color={colors.textMuted} />
      </Pressable>
      {open
        ? notes.map((n, i) => (
            <Text key={i} style={styles.note}>
              {n}
            </Text>
          ))
        : null}
    </View>
  );
}

const useStyles = makeStyles((c) =>
  StyleSheet.create({
    card: { backgroundColor: c.surface, borderRadius: AppRadius.card, paddingHorizontal: 14, paddingVertical: 4, marginBottom: 12 },
    head: { flexDirection: "row", alignItems: "center", gap: 10, minHeight: 46 },
    title: { flex: 1, fontSize: 15, fontWeight: "600", color: c.text },
    note: { fontSize: 14, color: c.textSecondary, lineHeight: 20, paddingBottom: 10 },
  }),
);
