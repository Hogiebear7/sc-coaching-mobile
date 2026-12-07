import { Image } from "expo-image";
import { useEffect, useState } from "react";
import { View } from "react-native";

import { Radius } from "@/constants/theme";
import { API_BASE_URL } from "@/constants/config";
import { getToken } from "@/lib/token-store";

// A recipe or dish photo. The photo routes need the member's sign-in, so the image is requested with the token in its header. `version` changes when the photo does,
// so a new picture replaces the cached one.
export function RecipePhoto({ kind, id, version, height = 200 }: { kind: "dish" | "shared"; id: string; version?: string; height?: number }) {
  const [token, setToken] = useState<string | null>(null);
  useEffect(() => {
    let alive = true;
    getToken().then((t) => alive && setToken(t));
    return () => {
      alive = false;
    };
  }, []);
  if (!token) return <View style={{ height }} />;
  const path = kind === "dish" ? "dishes/photo" : "shared-recipes/photo";
  return (
    <Image
      source={{ uri: `${API_BASE_URL}/api/mobile/nutrition/${path}?id=${encodeURIComponent(id)}&v=${encodeURIComponent(version ?? "")}`, headers: { Authorization: `Bearer ${token}` } }}
      style={{ width: "100%", height, borderRadius: Radius.md }}
      contentFit="cover"
      accessibilityLabel="Recipe photo"
    />
  );
}
