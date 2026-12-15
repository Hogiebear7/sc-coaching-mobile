import AsyncStorage from "@react-native-async-storage/async-storage";
import { Directory, File, Paths } from "expo-file-system";
import { useFocusEffect } from "expo-router";
import { useCallback, useRef, useState } from "react";

import { useAuth } from "@/lib/auth-context";

import { EMPTY_PHOTOS, addPhoto, newPhotoId, parsePhotosState, removePhoto, type PhotosState, type ProgressPhoto } from "./data";

// Progress photos stay on this phone, one list per signed-in account, so a second person on the same phone never sees them.
// Nothing is sent to the server. They do not follow a member to a new phone and the coach cannot see them.

const KEY_PREFIX = "sc.progressPhotos.v1.";

function photoFolder(): Directory {
  const dir = new Directory(Paths.document, "progress-photos");
  if (!dir.exists) dir.create({ intermediates: true, idempotent: true });
  return dir;
}

async function load(userId: string): Promise<PhotosState> {
  try {
    const raw = await AsyncStorage.getItem(KEY_PREFIX + userId);
    return raw ? parsePhotosState(JSON.parse(raw)) : EMPTY_PHOTOS;
  } catch {
    return EMPTY_PHOTOS;
  }
}

async function save(userId: string, state: PhotosState): Promise<void> {
  await AsyncStorage.setItem(KEY_PREFIX + userId, JSON.stringify(state));
}

/** Copies a picked or taken picture into the app's own folder (the picker's copy is temporary) and returns its address. */
function keepFile(sourceUri: string, id: string): string {
  const ext = /\.(jpe?g|png|heic|webp)$/i.exec(sourceUri.split("?")[0])?.[1]?.toLowerCase() ?? "jpg";
  const target = new File(photoFolder(), `${id}.${ext}`);
  new File(sourceUri).copy(target);
  return target.uri;
}

function deleteFile(uri: string): void {
  try {
    const f = new File(uri);
    if (f.exists) f.delete();
  } catch {
    // Already gone: nothing to clean up.
  }
}

/** Removes this account's photos from the phone (used when the account is deleted). */
export async function clearProgressPhotos(userId: string): Promise<void> {
  try {
    const state = await load(userId);
    for (const p of state.photos) deleteFile(p.uri);
    await AsyncStorage.removeItem(KEY_PREFIX + userId);
  } catch {
    // Best-effort: the account is already gone from the server.
  }
}

export interface UseProgressPhotos {
  loading: boolean;
  photos: ProgressPhoto[];
  state: PhotosState;
  /** Returns an error message, or null when saved. */
  add: (sourceUri: string, date: string, note?: string) => Promise<string | null>;
  remove: (id: string) => Promise<void>;
}

export function useProgressPhotos(): UseProgressPhotos {
  const { user } = useAuth();
  const userId = user?.id ?? null;
  const [state, setState] = useState<PhotosState>(EMPTY_PHOTOS);
  const [loading, setLoading] = useState(true);
  const latest = useRef<PhotosState>(EMPTY_PHOTOS);

  useFocusEffect(
    useCallback(() => {
      let cancelled = false;
      if (!userId) {
        setLoading(false);
        return;
      }
      void load(userId).then((s) => {
        if (cancelled) return;
        latest.current = s;
        setState(s);
        setLoading(false);
      });
      return () => {
        cancelled = true;
      };
    }, [userId]),
  );

  const add = useCallback(
    async (sourceUri: string, date: string, note?: string) => {
      if (!userId) return "Sign in to save photos.";
      try {
        const id = newPhotoId();
        const uri = keepFile(sourceUri, id);
        const next = addPhoto(latest.current, { id, uri, date, ...(note?.trim() ? { note: note.trim().slice(0, 200) } : {}) });
        await save(userId, next);
        latest.current = next;
        setState(next);
        return null;
      } catch {
        return "That photo could not be saved. Check there is space on your phone and try again.";
      }
    },
    [userId],
  );

  const remove = useCallback(
    async (id: string) => {
      if (!userId) return;
      const target = latest.current.photos.find((p) => p.id === id);
      const next = removePhoto(latest.current, id);
      await save(userId, next);
      if (target) deleteFile(target.uri);
      latest.current = next;
      setState(next);
    },
    [userId],
  );

  return { loading, photos: state.photos, state, add, remove };
}
