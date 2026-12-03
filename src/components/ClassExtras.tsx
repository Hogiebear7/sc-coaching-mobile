import { Linking, Pressable, StyleSheet, Text, View } from "react-native";

import { isColour, onlineLink } from "@/lib/class-details";
import { makeStyles } from "@/lib/theme";

// The optional extras a gym can put on a class. Each one shows nothing at all when it was left blank.

/** A faint wash and border in the class's colour. Put it first inside the card, and add `classBorder` to the card's style. */
export function ClassTint({ colour }: { colour?: string | null }) {
  if (!isColour(colour)) return null;
  return <View pointerEvents="none" style={[StyleSheet.absoluteFill, { backgroundColor: `${colour}24` }]} />;
}

export function classBorder(colour?: string | null) {
  return isColour(colour) ? { borderWidth: 1, borderColor: `${colour}8c` } : null;
}

export function ClassExtras({ description, location, isOnline }: { description?: string | null; location?: string | null; isOnline?: boolean }) {
  const styles = useStyles();
  const link = onlineLink(location);
  if (!description && !location && !isOnline) return null;
  return (
    <View style={styles.wrap}>
      {description ? <Text style={styles.text}>{description}</Text> : null}
      {link ? (
        <Pressable onPress={() => Linking.openURL(link).catch(() => {})} accessibilityRole="link" style={styles.linkButton}>
          <Text style={styles.linkText}>Join online</Text>
        </Pressable>
      ) : isOnline ? (
        <Text style={styles.text}>Online · you get the link when you book</Text>
      ) : location ? (
        <Text style={styles.text}>Where: {location}</Text>
      ) : null}
    </View>
  );
}

const useStyles = makeStyles((c) =>
  StyleSheet.create({
    wrap: { marginTop: 8, gap: 4 },
    text: { fontSize: 14, lineHeight: 20, color: c.textMuted },
    linkButton: { alignSelf: "flex-start", minHeight: 44, justifyContent: "center" },
    linkText: { fontSize: 15, fontWeight: "700", color: c.text, textDecorationLine: "underline" },
  })
);
