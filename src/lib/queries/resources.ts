import { apiFetch, requestAiConsent, AI_DECLINED_MESSAGE, ApiError } from "../api-client";
import type { Guide, OverviewSource, PaperCard, PaperDetail } from "../resources-format";

// Research papers (Europe PMC, through our server). Search and abstracts are free; summaries and the overview are App Subscription features.

export async function searchPapers(query: string): Promise<PaperCard[]> {
  const r = await apiFetch<{ success: true; data: { papers: PaperCard[] } }>(`/api/mobile/resources/search?q=${encodeURIComponent(query.trim())}`);
  return r.data.papers;
}

export async function fetchPaper(id: string): Promise<PaperDetail> {
  const r = await apiFetch<{ success: true; data: { paper: PaperDetail } }>(`/api/mobile/resources/paper?id=${encodeURIComponent(id)}`);
  return r.data.paper;
}

interface SummaryReply {
  success: true;
  data: { summary: string | null; aiConsentRequired: boolean };
}

/** Sends the request; if the server says the member has not allowed AI yet, asks once through the app's usual prompt and sends it again. */
async function withConsent<T extends SummaryReply>(send: () => Promise<T>): Promise<T> {
  const first = await send();
  if (!first.data.aiConsentRequired) return first;
  const answer = await requestAiConsent();
  if (!answer) throw new ApiError(403, answer === null ? "We couldn't show the AI permission prompt. Close this screen, open it again and tap Allow when it asks." : AI_DECLINED_MESSAGE);
  return send();
}

export async function summarisePaper(id: string): Promise<string> {
  const r = await withConsent(() => apiFetch<SummaryReply>("/api/mobile/resources/summary", { method: "POST", body: { id } }));
  if (!r.data.summary) throw new ApiError(502, "That summary could not be written. Try again.");
  return r.data.summary;
}

export interface Overview {
  summary: string;
  sources: OverviewSource[];
}

export async function overviewOfTopic(q: string): Promise<Overview> {
  type OverviewReply = SummaryReply & { data: SummaryReply["data"] & { sources: OverviewSource[] } };
  const r = await withConsent(() => apiFetch<OverviewReply>("/api/mobile/resources/overview", { method: "POST", body: { q } }));
  if (!r.data.summary) throw new ApiError(502, "That overview could not be written. Try again.");
  return { summary: r.data.summary, sources: r.data.sources };
}

/** S&C's own guides. `locked` means the member's plan does not include them (the titles still come, without links). Empty for members of other gyms. */
export async function fetchGuides(): Promise<{ guides: Guide[]; locked: boolean }> {
  const r = await apiFetch<{ success: true; data: { guides: Guide[]; locked: boolean } }>("/api/mobile/resources/guides");
  return { guides: r.data.guides, locked: r.data.locked };
}
