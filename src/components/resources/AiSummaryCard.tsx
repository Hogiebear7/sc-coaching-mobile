import { StyleSheet, Text, View } from "react-native";

import { Card } from "@/components/ui/Card";
import { Spacing } from "@/constants/theme";
import { parseSummarySections } from "@/lib/resources-format";
import { makeLegacyStyles } from "@/lib/theme";

export const AI_SUMMARY_NOTE = "Written by AI from the paper abstracts only. It can get things wrong and is not medical advice. Open the papers to check before you rely on it.";

export function AiSummaryCard({ title, text }: { title: string; text: string }) {
  const styles = useStyles();
  const sections = parseSummarySections(text);
  return (
    <Card style={styles.card}>
      <Text style={styles.label}>{title}</Text>
      {sections.map((s, i) => (
        <View key={`${s.heading ?? "body"}-${i}`} style={styles.section}>
          {s.heading ? <Text style={styles.heading}>{s.heading}</Text> : null}
          {s.lines.map((line, j) => (
            <Text key={j} style={styles.body}>
              {line}
            </Text>
          ))}
        </View>
      ))}
      <Text style={styles.note}>{AI_SUMMARY_NOTE}</Text>
    </Card>
  );
}

const useStyles = makeLegacyStyles((Color) =>
  StyleSheet.create({
    card: { borderColor: Color.goldBorder, backgroundColor: Color.goldWeak, padding: Spacing.lg, gap: Spacing.sm },
    label: { fontSize: 12, fontWeight: "700", letterSpacing: 0.6, color: Color.gold },
    section: { gap: 2, marginTop: Spacing.xs },
    heading: { fontSize: 15, fontWeight: "700", color: Color.textPrimary },
    body: { fontSize: 14, lineHeight: 20, color: Color.textPrimary },
    note: { fontSize: 12, lineHeight: 17, color: Color.textMuted, marginTop: Spacing.sm },
  })
);
