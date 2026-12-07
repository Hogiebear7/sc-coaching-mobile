import { Ionicons } from "@expo/vector-icons";
import { useLocalSearchParams, useRouter } from "expo-router";
import { useState } from "react";
import { ActivityIndicator, Alert, Pressable, ScrollView, Share, StyleSheet, Text, TextInput, View } from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";

import { ScreenHeader, SectionLabel } from "@/components/dishes/parts";
import { Button } from "@/components/ui/Button";
import { Radius, Spacing } from "@/constants/theme";
import { tapFeedback } from "@/lib/haptics";
import {
  useAddSharedListItems,
  useDeleteSharedListItem,
  useLeaveSharedList,
  useRemoveSharedListMember,
  useSharedList,
  useToggleSharedListItem,
} from "@/lib/queries/dishes";
import { makeLegacyStyles, useLegacyColors } from "@/lib/theme";

// One shared shopping list. It refreshes when you open it and every 15 seconds while it is on screen, so ticks from the others show up on their own.
export default function SharedListScreen() {
  const styles = useStyles();
  const Color = useLegacyColors();
  const router = useRouter();
  const { id = "" } = useLocalSearchParams<{ id?: string }>();
  const { data: list, isLoading, error, refetch } = useSharedList(id);
  const add = useAddSharedListItems(id);
  const toggle = useToggleSharedListItem(id);
  const del = useDeleteSharedListItem(id);
  const leave = useLeaveSharedList(id);
  const removeMember = useRemoveSharedListMember(id);
  const [text, setText] = useState("");

  const fail = (e: unknown) => Alert.alert("Couldn't do that", e instanceof Error ? e.message : "Try again.");

  function addItem() {
    const t = text.trim();
    if (!t) return;
    add.mutate([t], { onSuccess: () => setText(""), onError: fail });
  }

  function shareCode() {
    if (!list?.inviteCode) return;
    Share.share({ message: `Join my shopping list "${list.name}" in the S&C app. Open Nutrition, then Shared lists, and enter this code: ${list.inviteCode}` });
  }

  function leaveIt() {
    Alert.alert(list?.isOwner ? "Close this list?" : "Leave this list?", list?.isOwner ? "It closes for everyone, because you made it." : "You can join again with the code.", [
      { text: "Cancel", style: "cancel" },
      { text: list?.isOwner ? "Close list" : "Leave", style: "destructive", onPress: () => leave.mutate(undefined as never, { onSuccess: () => router.back(), onError: fail }) },
    ]);
  }

  if (isLoading) return <SafeAreaView style={styles.safe}><ScreenHeader title="List" /><ActivityIndicator color={Color.gold} style={{ marginTop: Spacing.xl }} /></SafeAreaView>;
  if (error || !list) {
    return (
      <SafeAreaView style={styles.safe} edges={["top"]}>
        <ScreenHeader title="List" />
        <Text style={[styles.muted, { padding: Spacing.lg }]}>This list is not available. It may have been closed, or you were removed from it.</Text>
        <Button title="Try again" variant="secondary" onPress={() => refetch()} style={{ marginHorizontal: Spacing.lg }} />
      </SafeAreaView>
    );
  }

  const open = list.items.filter((i) => !i.checked);
  const done = list.items.filter((i) => i.checked);

  const row = (i: (typeof list.items)[number]) => (
    <View key={i.id} style={styles.item}>
      <Pressable onPress={() => { tapFeedback(); toggle.mutate(i.id, { onError: fail }); }} hitSlop={8} accessibilityRole="checkbox" accessibilityState={{ checked: i.checked }}>
        <Ionicons name={i.checked ? "checkbox" : "square-outline"} size={24} color={i.checked ? Color.textFaint : Color.gold} />
      </Pressable>
      <View style={{ flex: 1 }}>
        <Text style={[styles.itemText, i.checked && styles.itemDone]}>{i.text}</Text>
        <Text style={styles.small}>{i.checked && i.checkedByName ? `Got by ${i.checkedByName}` : `Added by ${i.addedByName}`}</Text>
      </View>
      <Pressable onPress={() => del.mutate(i.id, { onError: fail })} hitSlop={8} accessibilityLabel={`Remove ${i.text}`}>
        <Ionicons name="trash-outline" size={18} color={Color.textFaint} />
      </Pressable>
    </View>
  );

  return (
    <SafeAreaView style={styles.safe} edges={["top"]}>
      <ScreenHeader title={list.name} />
      <ScrollView contentContainerStyle={styles.body} keyboardShouldPersistTaps="handled">
        <View style={styles.addRow}>
          <TextInput value={text} onChangeText={setText} onSubmitEditing={addItem} placeholder="Add an item" placeholderTextColor={Color.textFaint} style={styles.input} returnKeyType="done" />
          <Button title="Add" onPress={addItem} loading={add.isPending} style={{ minWidth: 80 }} />
        </View>

        {open.map(row)}
        {open.length === 0 ? <Text style={styles.muted}>Nothing left to get.</Text> : null}
        {done.length > 0 ? (
          <>
            <SectionLabel>Got it</SectionLabel>
            {done.map(row)}
          </>
        ) : null}

        <SectionLabel>{`People (${list.memberCount} of ${list.maxMembers})`}</SectionLabel>
        {list.members.map((m) => (
          <View key={m.userId} style={styles.person}>
            <Text style={styles.itemText}>
              {m.name}
              {m.isMe ? " (you)" : ""}
              {m.isOwner ? " · made the list" : ""}
            </Text>
            {list.isOwner && !m.isMe ? (
              <Pressable
                onPress={() => Alert.alert(`Remove ${m.name}?`, "They lose access to this list.", [{ text: "Cancel", style: "cancel" }, { text: "Remove", style: "destructive", onPress: () => removeMember.mutate(m.userId, { onError: fail }) }])}
                hitSlop={8}
              >
                <Text style={styles.small}>Remove</Text>
              </Pressable>
            ) : null}
          </View>
        ))}
        {list.inviteCode ? (
          <View style={styles.codeBox}>
            <Text style={styles.small}>Code to give people</Text>
            <Text style={styles.code} selectable>{list.inviteCode}</Text>
            <Button title="Send the code" variant="secondary" onPress={shareCode} />
          </View>
        ) : null}
        <Button title={list.isOwner ? "Close list" : "Leave list"} variant="secondary" onPress={leaveIt} style={{ marginTop: Spacing.lg }} />
      </ScrollView>
    </SafeAreaView>
  );
}

const useStyles = makeLegacyStyles((Color) =>
  StyleSheet.create({
    safe: { flex: 1, backgroundColor: Color.bg0 },
    body: { paddingHorizontal: Spacing.lg, paddingBottom: 80, gap: Spacing.sm },
    muted: { fontSize: 13, color: Color.textMuted, lineHeight: 18 },
    small: { fontSize: 12, color: Color.textMuted },
    addRow: { flexDirection: "row", gap: 8, alignItems: "center" },
    input: { flex: 1, backgroundColor: Color.surface1, color: Color.textPrimary, borderRadius: Radius.md, paddingHorizontal: 14, paddingVertical: 12, fontSize: 15 },
    item: { flexDirection: "row", alignItems: "center", gap: 12, paddingVertical: 8, borderBottomWidth: 1, borderBottomColor: Color.borderSubtle },
    itemText: { fontSize: 15, color: Color.textPrimary },
    itemDone: { textDecorationLine: "line-through", color: Color.textFaint },
    person: { flexDirection: "row", justifyContent: "space-between", paddingVertical: 6 },
    codeBox: { backgroundColor: Color.surface1, borderRadius: Radius.md, padding: Spacing.md, gap: 8, marginTop: Spacing.md },
    code: { fontSize: 26, fontWeight: "700", letterSpacing: 4, color: Color.textPrimary },
  })
);
