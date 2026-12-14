import { ScrollView } from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";

import { ScreenHeader } from "@/components/dishes/parts";
import { SharedListsPanel } from "@/components/nutrition/SharedListsPanel";
import { Spacing } from "@/constants/theme";
import { useLegacyColors } from "@/lib/theme";

// Shopping lists shared with up to 4 other people.
export default function SharedListsScreen() {
  const Color = useLegacyColors();
  return (
    <SafeAreaView style={{ flex: 1, backgroundColor: Color.bg0 }} edges={["top"]}>
      <ScreenHeader title="Shared lists" />
      <ScrollView contentContainerStyle={{ paddingHorizontal: Spacing.lg, paddingBottom: Spacing.xxl }} keyboardShouldPersistTaps="handled">
        <SharedListsPanel />
      </ScrollView>
    </SafeAreaView>
  );
}
