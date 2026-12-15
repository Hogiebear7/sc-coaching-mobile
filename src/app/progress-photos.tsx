import { Ionicons } from "@expo/vector-icons";
import { Image } from "expo-image";
import { SaveFormat, manipulateAsync } from "expo-image-manipulator";
import { launchCameraAsync, launchImageLibraryAsync } from "expo-image-picker";
import { useRouter } from "expo-router";
import { useState } from "react";
import { ActivityIndicator, Alert, Modal, Pressable, ScrollView, StyleSheet, Text, TextInput, View, useWindowDimensions } from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";

import { Button } from "@/components/ui/Button";
import { AppRadius, AppSpace } from "@/constants/theme";
import { tapFeedback } from "@/lib/haptics";
import { daysBetween, firstAndLatest, isValidPhotoDate, type ProgressPhoto } from "@/lib/progress-photos/data";
import { useProgressPhotos } from "@/lib/progress-photos/store";
import { makeStyles, useAppTheme } from "@/lib/theme";
import { todayDateString } from "@/lib/workout-formatters";

function prettyDate(date: string): string {
  const d = new Date(`${date}T00:00:00Z`);
  return d.toLocaleDateString("en-IE", { day: "numeric", month: "short", year: "numeric", timeZone: "UTC" });
}

export default function ProgressPhotosScreen() {
  const styles = useStyles();
  const { colors } = useAppTheme();
  const router = useRouter();
  const { width } = useWindowDimensions();
  const { loading, photos, state, add, remove } = useProgressPhotos();
  const [date, setDate] = useState(todayDateString());
  const [busy, setBusy] = useState(false);
  const [open, setOpen] = useState<ProgressPhoto | null>(null);

  const pair = firstAndLatest(state);
  const gap = AppSpace.gap;
  const half = (width - AppSpace.gutter * 2 - gap) / 2;
  const third = (width - AppSpace.gutter * 2 - gap * 2) / 3;

  async function pick(source: "camera" | "library") {
    if (!isValidPhotoDate(date)) {
      Alert.alert("Check the date", "Use the format YYYY-MM-DD, for example 2026-12-14.");
      return;
    }
    setBusy(true);
    try {
      const result =
        source === "camera"
          ? await launchCameraAsync({ quality: 0.9, mediaTypes: ["images"], exif: false })
          : await launchImageLibraryAsync({ quality: 0.9, mediaTypes: ["images"], exif: false });
      if (result.canceled || !result.assets?.[0]) return;
      // Resized and re-saved as a JPEG: smaller on the phone, and the location data in the original is dropped.
      const resized = await manipulateAsync(result.assets[0].uri, [{ resize: { width: 1400 } }], { compress: 0.8, format: SaveFormat.JPEG });
      const error = await add(resized.uri, date);
      if (error) Alert.alert("Couldn't save the photo", error);
    } catch (e) {
      Alert.alert("Couldn't add the photo", e instanceof Error ? e.message : "Try again.");
    } finally {
      setBusy(false);
    }
  }

  function addPhoto() {
    tapFeedback();
    Alert.alert("Add a progress photo", undefined, [
      { text: "Take a photo", onPress: () => void pick("camera") },
      { text: "Choose from my photos", onPress: () => void pick("library") },
      { text: "Cancel", style: "cancel" },
    ]);
  }

  function confirmDelete(p: ProgressPhoto) {
    Alert.alert("Delete this photo?", `The photo from ${prettyDate(p.date)} will be removed from this phone.`, [
      { text: "Keep it", style: "cancel" },
      {
        text: "Delete",
        style: "destructive",
        onPress: () => {
          setOpen(null);
          void remove(p.id);
        },
      },
    ]);
  }

  return (
    <SafeAreaView style={styles.safe} edges={["top"]}>
      <View style={styles.header}>
        <Pressable onPress={() => router.back()} hitSlop={12} style={styles.back} accessibilityRole="button" accessibilityLabel="Back">
          <Ionicons name="chevron-back" size={26} color={colors.text} />
        </Pressable>
        <Text style={styles.headerTitle}>Progress photos</Text>
        <View style={{ width: 36 }} />
      </View>

      {loading ? (
        <View style={styles.center}>
          <ActivityIndicator color={colors.text} />
        </View>
      ) : (
        <ScrollView contentContainerStyle={styles.scroll}>
          <Text style={styles.intro}>Photos stay on this phone only. They are not uploaded, and your coach cannot see them. If you delete the app or change phone they are gone.</Text>

          <View style={styles.addCard}>
            <Text style={styles.label}>Date of the photo</Text>
            <TextInput
              value={date}
              onChangeText={setDate}
              placeholder="YYYY-MM-DD"
              placeholderTextColor={colors.textMuted}
              autoCapitalize="none"
              autoCorrect={false}
              keyboardType="numbers-and-punctuation"
              maxLength={10}
              style={styles.input}
              accessibilityLabel="Date of the photo"
            />
            <Button title={busy ? "Saving…" : "Add a photo"} onPress={addPhoto} disabled={busy} loading={busy} />
          </View>

          {pair ? (
            <View style={styles.section}>
              <Text style={styles.sectionTitle}>First and latest</Text>
              <View style={styles.pairRow}>
                {[pair.first, pair.latest].map((p, i) => (
                  <Pressable key={p.id} onPress={() => setOpen(p)} accessibilityRole="button" accessibilityLabel={`${i === 0 ? "First" : "Latest"} photo, ${prettyDate(p.date)}`}>
                    <Image source={{ uri: p.uri }} style={{ width: half, height: half * 1.3, borderRadius: AppRadius.card }} contentFit="cover" />
                    <Text style={styles.caption}>{prettyDate(p.date)}</Text>
                  </Pressable>
                ))}
              </View>
              <Text style={styles.apart}>{daysBetween(pair.first.date, pair.latest.date)} days apart</Text>
            </View>
          ) : null}

          {photos.length === 0 ? (
            <View style={styles.empty}>
              <Ionicons name="images-outline" size={30} color={colors.textMuted} />
              <Text style={styles.emptyTitle}>No photos yet</Text>
              <Text style={styles.muted}>Take one in the same spot, with the same light, every few weeks. Two photos are enough to compare.</Text>
            </View>
          ) : (
            <View style={styles.section}>
              <Text style={styles.sectionTitle}>All photos ({photos.length})</Text>
              <View style={styles.grid}>
                {photos.map((p) => (
                  <Pressable key={p.id} onPress={() => setOpen(p)} accessibilityRole="button" accessibilityLabel={`Photo from ${prettyDate(p.date)}`}>
                    <Image source={{ uri: p.uri }} style={{ width: third, height: third * 1.3, borderRadius: 10 }} contentFit="cover" />
                    <Text style={styles.captionSmall}>{prettyDate(p.date)}</Text>
                  </Pressable>
                ))}
              </View>
            </View>
          )}
        </ScrollView>
      )}

      <Modal visible={open !== null} animationType="fade" onRequestClose={() => setOpen(null)}>
        <SafeAreaView style={styles.viewer}>
          {open ? (
            <>
              <View style={styles.header}>
                <Pressable onPress={() => setOpen(null)} hitSlop={12} style={styles.back} accessibilityRole="button" accessibilityLabel="Close">
                  <Ionicons name="close" size={26} color="#fff" />
                </Pressable>
                <Text style={[styles.headerTitle, { color: "#fff" }]}>{prettyDate(open.date)}</Text>
                <Pressable onPress={() => confirmDelete(open)} hitSlop={12} style={styles.back} accessibilityRole="button" accessibilityLabel="Delete this photo">
                  <Ionicons name="trash-outline" size={22} color="#fff" />
                </Pressable>
              </View>
              <Image source={{ uri: open.uri }} style={{ flex: 1 }} contentFit="contain" />
            </>
          ) : null}
        </SafeAreaView>
      </Modal>
    </SafeAreaView>
  );
}

const useStyles = makeStyles((c) =>
  StyleSheet.create({
    safe: { flex: 1, backgroundColor: c.bg },
    header: { flexDirection: "row", alignItems: "center", justifyContent: "space-between", paddingHorizontal: AppSpace.gutter, paddingVertical: 8 },
    back: { width: 36, height: 36, alignItems: "center", justifyContent: "center" },
    headerTitle: { fontSize: 18, fontWeight: "600", color: c.text },
    center: { flex: 1, alignItems: "center", justifyContent: "center" },
    scroll: { paddingHorizontal: AppSpace.gutter, paddingBottom: 48, gap: AppSpace.section },
    intro: { fontSize: 14, color: c.textSecondary, lineHeight: 20 },
    addCard: { backgroundColor: c.surface, borderRadius: AppRadius.card, padding: 16, gap: 10 },
    label: { fontSize: 13, fontWeight: "600", color: c.textMuted },
    input: { backgroundColor: c.bg, borderRadius: 10, paddingHorizontal: 12, paddingVertical: 10, fontSize: 16, color: c.text, fontVariant: ["tabular-nums"] },
    section: { gap: 10 },
    sectionTitle: { fontSize: 16, fontWeight: "600", color: c.text },
    pairRow: { flexDirection: "row", justifyContent: "space-between" },
    caption: { fontSize: 13, color: c.textSecondary, marginTop: 6, textAlign: "center" },
    captionSmall: { fontSize: 11, color: c.textMuted, marginTop: 4, textAlign: "center" },
    apart: { fontSize: 13, color: c.textMuted, textAlign: "center" },
    grid: { flexDirection: "row", flexWrap: "wrap", gap: AppSpace.gap },
    empty: { alignItems: "center", gap: 8, padding: 24, backgroundColor: c.surface, borderRadius: AppRadius.card },
    emptyTitle: { fontSize: 16, fontWeight: "600", color: c.text },
    muted: { fontSize: 14, color: c.textMuted, textAlign: "center", lineHeight: 20 },
    viewer: { flex: 1, backgroundColor: "#000" },
  })
);
