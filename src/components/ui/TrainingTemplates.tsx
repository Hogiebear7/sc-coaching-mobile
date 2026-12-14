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

// Keep a week to use again, or put a kept one back on the screen. Choosing one changes nothing until the member saves.
export function TrainingTemplates({ sessions, onUse }: { sessions: WeeklyTrainingSession[]; onUse: (template: TrainingTemplate) => void }) {
  const styles = useStyles();
  const Color = useLegacyColors();
  const { data: templates } = useTrainingTemplates();
  const save = useSaveTrainingTemplate();
  const remove = useDeleteTrainingTemplate();
  const [naming, setNaming] = useState(false);
  const [name, setName] = useState("");
  const [used, setUsed] = useState<TrainingTemplate | null>(null);

  const fail = (title: string) => (e: unknown) => Alert.alert(title, e instanceof Error ? e.message : "Try again.");

  function saveTemplate() {
    if (!name.trim()) return;
    successFeedback();
    save.mutate(
      { name: name.trim(), sessions },
      {
        onSuccess: () => {
          setNaming(false);
          setName("");
        },
        onError: fail("Couldn't save the template"),
      }
    );
  }

  function confirmDelete(t: TrainingTemplate) {
    warningFeedback();
    Alert.alert("Delete template?", `"${t.name}" will be deleted. Your current week stays as it is.`, [
      { text: "Cancel", style: "cancel" },
      { text: "Delete", style: "destructive", onPress: () => remove.mutate(t.id, { onSuccess: () => setUsed(null), onError: fail("Couldn't delete it") }) },
    ]);
  }

  return (
    <Card style={styles.card} snow={false}>
      <Text style={styles.title}>Templates</Text>
      {templates?.length ? (
        <OptionPicker<string>
          title="Use a template"
          placeholder="Use a saved week"
          options={templates.map((t) => ({ value: t.id, label: t.name, hint: `${t.sessions.length} session${t.sessions.length === 1 ? "" : "s"}` }))}
          value={used?.id ?? null}
          onChange={(id) => {
            const chosen = templates.find((t) => t.id === id);
            if (!chosen) return;
            setUsed(chosen);
            onUse(chosen);
          }}
        />
      ) : null}
      {used ? (
        <View style={styles.usedRow}>
          <Text style={[styles.muted, { flex: 1 }]}>&quot;{used.name}&quot; is in. Press Save to keep it.</Text>
          <Pressable onPress={() => confirmDelete(used)} style={styles.icon} accessibilityRole="button" accessibilityLabel={`Delete template ${used.name}`}>
            <Ionicons name="trash-outline" size={18} color={Color.textFaint} />
          </Pressable>
        </View>
      ) : null}

      {naming ? (
        <>
          <TextField label="Template name" value={name} onChangeText={setName} placeholder="e.g. In season" maxLength={40} autoFocus />
          <Button title="Save template" onPress={saveTemplate} loading={save.isPending} disabled={!name.trim()} />
        </>
      ) : (
        <Button
          title="Save this week as a template"
          variant="secondary"
          disabled={sessions.length === 0}
          onPress={() => {
            tapFeedback();
            setNaming(true);
          }}
        />
      )}
    </Card>
  );
}

const useStyles = makeLegacyStyles((Color) =>
  StyleSheet.create({
    card: { padding: Spacing.md, gap: Spacing.sm, marginTop: Spacing.sm },
    title: { fontSize: 14, fontWeight: "700", color: Color.textPrimary },
    muted: { fontSize: 13, color: Color.textMuted },
    usedRow: { flexDirection: "row", alignItems: "center", gap: Spacing.sm },
    icon: { width: 44, height: 44, alignItems: "center", justifyContent: "center" },
  })
);
