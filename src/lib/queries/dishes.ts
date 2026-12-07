import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";

import { ApiError, apiFetch } from "@/lib/api-client";
import type { DishIngredient, DishTags, Macros } from "@/lib/dishes";

// My dishes, shared recipes and shared shopping lists. Mirrors gym-app's app/api/mobile/nutrition/{dishes,shared-recipes,shared-lists}.
// The server decides who may do what on every call. Until the server has this feature (an older server answers 404) the screens stay hidden.

const BASE = "/api/mobile/nutrition";

export interface Dish {
  id: string;
  userId: string;
  name: string;
  servings: number;
  ingredients: DishIngredient[];
  notes: string | null;
  steps: string[];
  totalMinutes: number | null;
  tags: DishTags;
  variantOfId: string | null;
  hasPhoto: boolean;
  hasPrevious: boolean;
  totals: Macros;
  perServing: Macros;
  createdAt: string;
  updatedAt: string;
}

export interface SharedRecipe {
  id: string;
  title: string;
  servings: number;
  ingredients: DishIngredient[];
  steps: string[];
  totalMinutes: number | null;
  notes: string | null;
  tags: DishTags;
  hasPhoto: boolean;
  savedCount: number;
  createdAt: string;
  authorName: string;
  mine: boolean;
  groupId: string | null;
  groupName: string | null;
  totals: Macros;
  perServing: Macros;
}

export type SaveMode = "update" | "variant";

export interface DishInput {
  id?: string;
  mode?: SaveMode;
  name: string;
  servings: number;
  ingredients: { name: string; foodId?: string | null; grams: number; nutrition100g: DishIngredient["nutrition100g"] }[];
  notes?: string;
  steps: string[];
  totalMinutes?: number | null;
  tags: DishTags;
}

/** True when the server answered "no such route" (an older server): the feature is simply not there yet. */
export function isFeatureMissing(error: unknown): boolean {
  return error instanceof ApiError && error.status === 404;
}

export function useDishes() {
  return useQuery({
    queryKey: ["dishes"],
    queryFn: () => apiFetch<{ success: true; data: Dish[] }>(`${BASE}/dishes`).then((r) => r.data),
    retry: false,
  });
}

/** Whether the server has the dishes feature at all. False while loading and on an older server, so the entry points never show a dead end. */
export function useDishesAvailable(): boolean {
  return useDishes().isSuccess;
}

export function useSaveDish() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (input: DishInput) => apiFetch<{ success: true; message: string; data: Dish }>(`${BASE}/dishes/save`, { method: "POST", body: input }),
    onSuccess: () => qc.invalidateQueries({ queryKey: ["dishes"] }),
  });
}

export function useRestoreDish() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (id: string) => apiFetch<{ success: true; data: Dish }>(`${BASE}/dishes/restore`, { method: "POST", body: { id } }),
    onSuccess: () => qc.invalidateQueries({ queryKey: ["dishes"] }),
  });
}

export function useDeleteDish() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (id: string) => apiFetch<{ success: true }>(`${BASE}/dishes/delete`, { method: "POST", body: { id } }),
    onSuccess: () => qc.invalidateQueries({ queryKey: ["dishes"] }),
  });
}

export interface SharedRecipeFilters {
  q?: string;
  meal?: string;
  type?: string;
  diet?: string;
  collection?: string;
  groupId?: string;
}

export function useSharedRecipes(filters: SharedRecipeFilters = {}) {
  const params = new URLSearchParams();
  for (const [k, v] of Object.entries(filters)) if (v) params.set(k, v);
  const qs = params.toString();
  return useQuery({
    queryKey: ["shared-recipes", qs],
    queryFn: () => apiFetch<{ success: true; data: SharedRecipe[] }>(`${BASE}/shared-recipes${qs ? `?${qs}` : ""}`).then((r) => r.data),
    retry: false,
  });
}

export function useShareDish() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (input: { dishId: string; groupId?: string | null; title?: string; notes?: string }) =>
      apiFetch<{ success: true; message: string; data: SharedRecipe }>(`${BASE}/shared-recipes/share`, { method: "POST", body: input }),
    onSuccess: () => qc.invalidateQueries({ queryKey: ["shared-recipes"] }),
  });
}

export function useUnshareRecipe() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (id: string) => apiFetch<{ success: true; message: string }>(`${BASE}/shared-recipes/unshare`, { method: "POST", body: { id } }),
    onSuccess: () => qc.invalidateQueries({ queryKey: ["shared-recipes"] }),
  });
}

export function useSaveSharedRecipe() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (id: string) => apiFetch<{ success: true; message: string; data: Dish }>(`${BASE}/shared-recipes/save`, { method: "POST", body: { id } }),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ["dishes"] });
      qc.invalidateQueries({ queryKey: ["shared-recipes"] });
    },
  });
}

export function useReportRecipe() {
  return useMutation({
    mutationFn: (input: { id: string; reason?: string }) => apiFetch<{ success: true; message: string }>(`${BASE}/shared-recipes/report`, { method: "POST", body: input }),
  });
}

// ── Shared shopping lists ────────────────────────────────────────────────────

export interface SharedListSummary {
  id: string;
  name: string;
  isOwner: boolean;
  inviteCode: string | null;
  maxMembers: number;
  memberCount: number;
  itemCount: number;
  openCount: number;
}

export interface SharedListDetail extends SharedListSummary {
  members: { userId: string; name: string; isOwner: boolean; isMe: boolean }[];
  items: { id: string; text: string; checked: boolean; addedByName: string; checkedByName: string | null; createdAt: string }[];
}

export function useSharedLists() {
  return useQuery({
    queryKey: ["shared-lists"],
    queryFn: () => apiFetch<{ success: true; data: SharedListSummary[] }>(`${BASE}/shared-lists`).then((r) => r.data),
    retry: false,
  });
}

/** One list. It refreshes when opened and every 15 seconds while the screen is showing, so a partner's ticks appear without a manual refresh. */
export function useSharedList(id: string) {
  return useQuery({
    queryKey: ["shared-list", id],
    queryFn: () => apiFetch<{ success: true; data: SharedListDetail }>(`${BASE}/shared-lists/${id}`).then((r) => r.data),
    enabled: !!id,
    refetchInterval: 15000,
    retry: false,
  });
}

function useListMutation<TVars, TRes>(fn: (v: TVars) => Promise<TRes>, listId?: string) {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: fn,
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ["shared-lists"] });
      if (listId) qc.invalidateQueries({ queryKey: ["shared-list", listId] });
    },
  });
}

export function useCreateSharedList() {
  return useListMutation((name: string) => apiFetch<{ success: true; data: SharedListSummary }>(`${BASE}/shared-lists`, { method: "POST", body: { name } }));
}

export function useJoinSharedList() {
  return useListMutation((code: string) => apiFetch<{ success: true; data: SharedListSummary }>(`${BASE}/shared-lists/join`, { method: "POST", body: { code: code.trim().toUpperCase() } }));
}

export function useAddSharedListItems(listId: string) {
  return useListMutation((texts: string[]) => apiFetch<{ success: true; added: number }>(`${BASE}/shared-lists/${listId}/items`, { method: "POST", body: { texts } }), listId);
}

export function useToggleSharedListItem(listId: string) {
  return useListMutation((itemId: string) => apiFetch<{ success: true }>(`${BASE}/shared-lists/${listId}/items/toggle`, { method: "POST", body: { itemId } }), listId);
}

export function useDeleteSharedListItem(listId: string) {
  return useListMutation((itemId: string) => apiFetch<{ success: true }>(`${BASE}/shared-lists/${listId}/items/delete`, { method: "POST", body: { itemId } }), listId);
}

export function useLeaveSharedList(listId: string) {
  return useListMutation(() => apiFetch<{ success: true }>(`${BASE}/shared-lists/${listId}/leave`, { method: "POST", body: {} }), listId);
}

export function useRemoveSharedListMember(listId: string) {
  return useListMutation((memberId: string) => apiFetch<{ success: true }>(`${BASE}/shared-lists/${listId}/remove-member`, { method: "POST", body: { memberId } }), listId);
}

// ── Photos ───────────────────────────────────────────────────────────────────

/** Adds or replaces the photo on one of my dishes. `image` is a resized JPEG data URL; null removes the photo. */
export function useSetDishPhoto() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (input: { id: string; image: string | null }) => apiFetch<{ success: true; message: string; hasPhoto: boolean }>(`${BASE}/dishes/photo`, { method: "POST", body: input }),
    onSuccess: () => qc.invalidateQueries({ queryKey: ["dishes"] }),
  });
}
