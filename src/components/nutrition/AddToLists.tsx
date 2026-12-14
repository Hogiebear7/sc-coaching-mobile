import { Ionicons } from "@expo/vector-icons";
import { useQueryClient } from "@tanstack/react-query";
import { useState } from "react";
import { Alert, Pressable, StyleSheet, Text, View } from "react-native";

import { Button } from "@/components/ui/Button";
import { Spacing } from "@/constants/theme";
import { apiFetch } from "@/lib/api-client";
import { successFeedback, tapFeedback } from "@/lib/haptics";
import { useSharedLists } from "@/lib/queries/dishes";
import { useAddShoppingListItems } from "@/lib/queries/shopping-list";
import type { RecipeIngredient } from "@/lib/queries/recipes";
import { makeLegacyStyles, useLegacyColors } from "@/lib/theme";

const MINE = "mine";

// Puts ingredients on a shopping list. With shared lists, the member first ticks which lists: their own, shared ones, or several.
export function AddToLists({ items }: { items: (Partial<RecipeIngredient> & { displayText: string; sourceRecipeId?: string })[] }) {
  const styles = useStyles();
  const Color = useLegacyColors();
  const { data: lists } = useSharedLists();
  const addMine = useAddShoppingListItems();
  const qc = useQueryClient();
  const [open, setOpen] = useState(false);
  const [chosen, setChosen] = useState<string[]>([MINE]);
  const [busy, setBusy] = useState(false);
  const [done, setDone] = useState(false);
  const choices = [{ id: MINE, name: "My list" }, ...(lists ?? []).map((l) => ({ id: l.id, name: l.name }))];

  async function add(ids: string[]) {
    successFeedback();
    setBusy(true);
    const failed: string[] = [];
    for (const id of ids) {
      try {
        if (id === MINE) {
          await addMine.mutateAsync(items.map((i) => ({ normalizedName: null, quantity: null, unit: null, ...i })));
        } else {
          await apiFetch(`/api/mobile/nutrition/shared-lists/${id}/items`, { method: "POST", body: { texts: items.map((i) => i.displayText) } });
          void qc.invalidateQueries({ queryKey: ["shared-list", id] });
        }
      } catch {
        failed.push(choices.find((c) => c.id === id)?.name ?? "a list");
      }
    }
    void qc.invalidateQueries({ queryKey: ["shared-lists"] });
    setBusy(false);
    if (failed.length) {
      // Leave only the ones that failed ticked, so trying again cannot double up the others.
      setChosen(ids.filter((id) => failed.includes(choices.find((c) => c.id === id)?.name ?? "a list")));
      Alert.alert("Couldn't add everywhere", `Nothing went to: ${failed.join(", ")}. Try again.`);
    } else {
      setDone(true);
      setOpen(false);
    }
  }

  if (done) {
    return <Button title="Added to your shopping list" variant="secondary" onPress={() => {}} disabled />;
  }
  return (
    <View style={{ gap: Spacing.xs }}>
      {open ? (
        <>
          <Text style={styles.muted}>Which lists?</Text>
          {choices.map((c) => {
            const on = chosen.includes(c.id);
            return (
              <Pressable
                key={c.id}
                onPress={() => {
                  tapFeedback();
                  setChosen(on ? chosen.filter((i) => i !== c.id) : [...chosen, c.id]);
                }}
                style={styles.row}
                accessibilityRole="checkbox"
                accessibilityState={{ checked: on }}
              >
                <Ionicons name={on ? "checkbox" : "square-outline"} size={22} color={on ? Color.gold : Color.textFaint} />
                <Text style={styles.name}>{c.name}</Text>
              </Pressable>
            );
          })}
        </>
      ) : null}
      <Button
        title={open ? `Add to ${chosen.length} list${chosen.length === 1 ? "" : "s"}` : "Add ingredients to shopping list"}
        variant="secondary"
        loading={busy}
        disabled={open && chosen.length === 0}
        onPress={() => {
          if (!open && choices.length > 1) {
            tapFeedback();
            setOpen(true);
          } else {
            void add(open ? chosen : [MINE]);
          }
        }}
      />
    </View>
  );
}

const useStyles = makeLegacyStyles((Color) =>
  StyleSheet.create({
    row: { flexDirection: "row", alignItems: "center", gap: Spacing.sm, minHeight: 44 },
    name: { fontSize: 15, color: Color.textPrimary },
    muted: { fontSize: 13, color: Color.textMuted },
  })
);
