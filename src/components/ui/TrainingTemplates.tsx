import { Ionicons } from "@expo/vector-icons";
import { useState } from "react";
import { Alert, Pressable, StyleSheet, Text, View } from "react-native";

import { Button } from "@/components/ui/Button";
import { Card } from "@/components/ui/Card";
import { OptionPicker } from "@/components/ui/OptionPicker";
import { TextField } from "@/components/ui/TextField";
import { Spacing } from "@/constants/theme";
import { successFeedback, tapFeedback, warningFeedback } from "@/lib/haptics";
import {
  useDeleteTrainingTemplate,
  useSaveTrainingTemplate,
  useTrainingTemplates,
  type TrainingTemplate,
  type WeeklyTrainingSession,
} from "@/lib/queries/weekly-training";
import { makeLegacyStyles, useLegacyColors } from "@/lib/theme";

const fail = (title: string) => (e: unknown) => Alert.alert(title, e instanceof Error ? e.message : "Try again.");

// On a session: keep it under a name, to add to other days later.
export function SaveSessionTemplate({ session }: { session: WeeklyTrainingSession }) {
  const styles = useStyles();
  const Color = useLegacyColors();
  const save = useSaveTrainingTemplate();
  const [naming, setNaming] = useState(false);
  const [name, setName] = useState("");
  const [saved, setSaved] = useState<string | null>(null);
  // Changing the session afterwards means it can be saved again.
  const now = JSON.stringify(session);

  function saveTemplate() {
    if (!name.trim()) return;
    successFeedback();
    save.mutate(
      { name: name.trim(), sessions: [session] },
      {
        onSuccess: () => {
          setNaming(false);
          setSaved(now);
        },
        onError: fail("Couldn't save the template"),
      }
    );
  }

  if (naming) {
    return (
      <View style={{ gap: Spacing.sm }}>
        <TextField label="Template name" value={name} onChangeText={setName} maxLength={40} autoFocus />
        <Button title="Save template" onPress={saveTemplate} loading={save.isPending} disabled={!name.trim()} />
      </View>
    );
  }
  const done = saved === now;
  return (
    <Pressable
      disabled={done}
      onPress={() => {
        tapFeedback();
        setName(session.label.slice(0, 40));
        setNaming(true);
      }}
      style={styles.link}
      accessibilityRole="button"
    >
      <Ionicons name={done ? "checkmark" : "bookmark-outline"} size={16} color={Color.brand} />
      <Text style={styles.linkText}>{done ? "Saved as a template" : "Save session as template"}</Text>
    </Pressable>
  );
}

// Under a day: add a copy of a saved session to it. Nothing is kept until the member saves the week.
export function UseSessionTemplate({ onUse }: { onUse: (template: TrainingTemplate) => void }) {
  const { data: templates } = useTrainingTemplates();
  if (!templates?.length) return null;
  return (
    <View style={{ marginBottom: Spacing.sm }}>
      <OptionPicker<string>
        title="Add a saved session"
        placeholder="Add a saved session"
        options={templates.map((t) => ({ value: t.id, label: t.name }))}
        value={null}
        onChange={(id) => {
          const chosen = templates.find((t) => t.id === id);
          if (chosen) onUse(chosen);
        }}
      />
    </View>
  );
}

// At the foot of the screen: the saved sessions, to delete ones no longer wanted.
export function ManageTemplates() {
  const styles = useStyles();
  const Color = useLegacyColors();
  const { data: templates } = useTrainingTemplates();
  const remove = useDeleteTrainingTemplate();
  if (!templates?.length) return null;

  function confirmDelete(t: TrainingTemplate) {
    warningFeedback();
    Alert.alert("Delete template?", `"${t.name}" will be deleted. Your week stays as it is.`, [
      { text: "Cancel", style: "cancel" },
      { text: "Delete", style: "destructive", onPress: () => remove.mutate(t.id, { onError: fail("Couldn't delete it") }) },
    ]);
  }

  return (
    <Card style={styles.card} snow={false}>
      <Text style={styles.title}>Saved sessions</Text>
      {templates.map((t) => (
        <View key={t.id} style={styles.row}>
          <Text style={styles.name}>{t.name}</Text>
          <Pressable onPress={() => confirmDelete(t)} style={styles.icon} accessibilityRole="button" accessibilityLabel={`Delete template ${t.name}`}>
            <Ionicons name="trash-outline" size={18} color={Color.textFaint} />
          </Pressable>
        </View>
      ))}
    </Card>
  );
}

const useStyles = makeLegacyStyles((Color) =>
  StyleSheet.create({
    link: { flexDirection: "row", alignItems: "center", gap: 6, minHeight: 44 },
    linkText: { fontSize: 14, fontWeight: "600", color: Color.brand },
    card: { padding: Spacing.md, marginTop: Spacing.sm },
    title: { fontSize: 14, fontWeight: "700", color: Color.textPrimary },
    row: { flexDirection: "row", alignItems: "center", gap: Spacing.sm },
    name: { flex: 1, fontSize: 15, color: Color.textSecondary },
    icon: { width: 44, height: 44, alignItems: "center", justifyContent: "center" },
  })
);
