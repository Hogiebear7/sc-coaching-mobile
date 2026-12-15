// Progress photos live on the phone only: a list of entries (this file) plus the picture files kept in the app's own folder (see store.ts).

export interface ProgressPhoto {
  id: string;
  /** File address of the saved picture inside the app's folder. */
  uri: string;
  /** The day it was taken, YYYY-MM-DD (can be set back to an earlier day). */
  date: string;
  note?: string;
}

export interface PhotosState {
  photos: ProgressPhoto[];
}

export const EMPTY_PHOTOS: PhotosState = { photos: [] };

export const MAX_PHOTOS = 200;

const DATE_RE = /^\d{4}-\d{2}-\d{2}$/;

export function isValidPhotoDate(value: string): boolean {
  if (!DATE_RE.test(value)) return false;
  const d = new Date(`${value}T00:00:00Z`);
  return !Number.isNaN(d.getTime()) && d.toISOString().slice(0, 10) === value;
}

export function parsePhotosState(raw: unknown): PhotosState {
  if (!raw || typeof raw !== "object" || !Array.isArray((raw as { photos?: unknown }).photos)) return EMPTY_PHOTOS;
  const photos: ProgressPhoto[] = [];
  for (const p of (raw as { photos: unknown[] }).photos) {
    if (!p || typeof p !== "object") continue;
    const { id, uri, date, note } = p as Record<string, unknown>;
    if (typeof id !== "string" || typeof uri !== "string" || typeof date !== "string" || !isValidPhotoDate(date)) continue;
    photos.push({ id, uri, date, ...(typeof note === "string" && note ? { note: note.slice(0, 200) } : {}) });
  }
  return { photos: sortPhotos(photos) };
}

/** Newest first; photos from the same day keep their current order (a new one is put first). */
export function sortPhotos(photos: ProgressPhoto[]): ProgressPhoto[] {
  return photos
    .map((p, i) => ({ p, i }))
    .sort((a, b) => b.p.date.localeCompare(a.p.date) || a.i - b.i)
    .map(({ p }) => p);
}

export function addPhoto(state: PhotosState, photo: ProgressPhoto): PhotosState {
  return { photos: sortPhotos([photo, ...state.photos]).slice(0, MAX_PHOTOS) };
}

export function removePhoto(state: PhotosState, id: string): PhotosState {
  return { photos: state.photos.filter((p) => p.id !== id) };
}

export function newPhotoId(): string {
  return `ph_${Date.now().toString(36)}${Math.random().toString(36).slice(2, 8)}`;
}

/** The oldest and newest photo, for the side-by-side view. Null until there are two. */
export function firstAndLatest(state: PhotosState): { first: ProgressPhoto; latest: ProgressPhoto } | null {
  if (state.photos.length < 2) return null;
  return { first: state.photos[state.photos.length - 1], latest: state.photos[0] };
}

export function daysBetween(fromDate: string, toDate: string): number {
  const a = Date.parse(`${fromDate}T00:00:00Z`);
  const b = Date.parse(`${toDate}T00:00:00Z`);
  return Math.round((b - a) / 86_400_000);
}
