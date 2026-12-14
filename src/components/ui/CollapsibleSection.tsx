import { Ionicons } from "@expo/vector-icons";
import { useState, type ReactNode } from "react";
import { Pressable, StyleSheet, Text, View } from "react-native";

import { Spacing } from "@/constants/theme";
import { makeLegacyStyles, useLegacyColors } from "@/lib/theme";

// A heading with a one-line summary that opens to show the rest.
export function CollapsibleSection({ title, summary, children }: { title: string; summary: string; children: ReactNode }) {
  const styles = useStyles();
  const Color = useLegacyColors();
  const [open, setOpen] = useState(false);
  return (
    <View>
      <Pressable onPress={() => setOpen((o) => !o)} style={styles.header} accessibilityRole="button" accessibilityState={{ expanded: open }}>
        <View style={{ flex: 1 }}>
          <Text style={styles.title}>{title}</Text>
          {!open ? <Text style={styles.summary}>{summary}</Text> : null}
        </View>
        <Ionicons name={open ? "chevron-up" : "chevron-down"} size={16} color={Color.textFaint} />
      </Pressable>
      {open ? <View style={{ marginTop: Spacing.sm }}>{children}</View> : null}
    </View>
  );
}

const useStyles = makeLegacyStyles((Color) =>
  StyleSheet.create({
    header: { flexDirection: "row", alignItems: "center", gap: Spacing.sm, minHeight: 44 },
    title: { fontSize: 14, fontWeight: "600", color: Color.textMuted },
    summary: { fontSize: 14, color: Color.textMuted, marginTop: 2 },
  })
);
