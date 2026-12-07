import { useRouter } from "expo-router";
import { useState } from "react";
import { ActivityIndicator, Alert, Pressable, ScrollView, StyleSheet, Text, View } from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";

import { ScreenHeader, SectionLabel } from "@/components/dishes/parts";
import { Button } from "@/components/ui/Button";
import { TextField } from "@/components/ui/TextField";
import { Radius, Spacing } from "@/constants/theme";
import { hasAccess } from "@/lib/member-access";
import { useCreateSharedList, useJoinSharedList, useSharedLists } from "@/lib/queries/dishes";
import { useMemberAccess } from "@/lib/queries/profile";
import { makeLegacyStyles, useLegacyColors } from "@/lib/theme";

// Shopping lists shared with up to 4 other people. Make one and hand out its code, or join with a code someone gave you. App plan feature.
export default function SharedListsScreen() {
  const styles = useStyles();
  const Color = useLegacyColors();
  const router = useRouter();
  const access = useMemberAccess();
  const allowed = hasAccess(access, "sharedShoppingList");
  const { data: lists, isLoading } = useSharedLists();
  const create = useCreateSharedList();
  const join = useJoinSharedList();
  const [name, setName] = useState("");
  const [code, setCode] = useState("");

  const open = (id: string) => router.push({ pathname: "/shared-list", params: { id } } as never);
  const fail = (e: unknown) => Alert.alert("Couldn't do that", e instanceof Error ? e.message : "Try again.");

  return (
    <SafeAreaView style={styles.safe} edges={["top"]}>
      <ScreenHeader title="Shared lists" />
      <ScrollView contentContainerStyle={styles.body} keyboardShouldPersistTaps="handled">
        {!allowed ? <Text style={styles.muted}>Shared shopping lists are part of the App plan. You can still use your own shopping list.</Text> : null}
        {isLoading && allowed ? <ActivityIndicator color={Color.gold} /> : null}

        {(lists ?? []).map((l) => (
          <Pressable key={l.id} onPress={() => open(l.id)} style={styles.card} accessibilityRole="button">
            <Text style={styles.cardTitle}>{l.name}</Text>
            <Text style={styles.muted}>
              {l.openCount} to get · {l.memberCount} of {l.maxMembers} people{l.isOwner ? " · you made it" : ""}
            </Text>
          </Pressable>
        ))}
        {lists && lists.length === 0 ? <Text style={styles.muted}>No shared lists yet. Make one below, or join with a code.</Text> : null}

        {allowed ? (
          <>
            <SectionLabel>Make a list</SectionLabel>
            <TextField label="List name" value={name} onChangeText={setName} placeholder="e.g. Weekly shop" />
            <Button
              title="Make list"
              loading={create.isPending}
              onPress={() => create.mutate(name.trim() || "Shopping list", { onSuccess: (r) => { setName(""); open(r.data.id); }, onError: fail })}
            />
            <SectionLabel>Join a list</SectionLabel>
            <TextField label="Code you were given" value={code} onChangeText={setCode} autoCapitalize="characters" autoCorrect={false} placeholder="8 letters and numbers" />
            <Button
              title="Join list"
              variant="secondary"
              loading={join.isPending}
              onPress={() => join.mutate(code, { onSuccess: (r) => { setCode(""); open(r.data.id); }, onError: fail })}
            />
          </>
        ) : null}
        <View style={{ height: Spacing.xl }} />
      </ScrollView>
    </SafeAreaView>
  );
}

const useStyles = makeLegacyStyles((Color) =>
  StyleSheet.create({
    safe: { flex: 1, backgroundColor: Color.bg0 },
    body: { paddingHorizontal: Spacing.lg, paddingBottom: Spacing.xxl, gap: Spacing.sm },
    muted: { fontSize: 13, color: Color.textMuted, lineHeight: 18 },
    card: { backgroundColor: Color.surface1, borderRadius: Radius.md, padding: Spacing.md, gap: 4 },
    cardTitle: { fontSize: 16, fontWeight: "700", color: Color.textPrimary },
  })
);
