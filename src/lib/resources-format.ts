// Pure helpers for the Resources screens (research paper search, summaries and the combined overview).

export interface PaperCard {
  id: string;
  title: string;
  authors: string;
  journal: string;
  year: string;
  openAccess: boolean;
  doi: string | null;
  url: string;
}

export interface PaperDetail extends PaperCard {
  abstract: string | null;
}

export interface OverviewSource extends PaperCard {
  number: number;
}

/** "Smith A, Jones B, Lee C, Kim D" -> "Smith A, Jones B et al." */
export function shortAuthors(authors: string, max = 2): string {
  const parts = authors.split(",").map((p) => p.trim()).filter(Boolean);
  if (parts.length === 0) return "";
  if (parts.length <= max) return parts.join(", ");
  return `${parts.slice(0, max).join(", ")} et al.`;
}

/** "Journal of X, 2022" with whichever parts exist. */
export function journalLine(p: Pick<PaperCard, "journal" | "year">): string {
  return [p.journal, p.year].filter(Boolean).join(", ");
}

export interface SummarySection {
  heading: string | null;
  lines: string[];
}

const KNOWN_HEADINGS = [
  "What they did",
  "What they found",
  "What it could mean for training",
  "Limits to keep in mind",
  "What the research suggests",
  "Possible benefits",
  "Possible risks or downsides",
  "What is uncertain",
];

/** Splits the AI's plain-text answer into its headed sections. Text before any known heading (or an answer with none) is one unheaded section. */
export function parseSummarySections(text: string): SummarySection[] {
  const sections: SummarySection[] = [];
  let current: SummarySection = { heading: null, lines: [] };
  const push = () => {
    if (current.heading !== null || current.lines.length > 0) sections.push(current);
  };
  for (const raw of text.split(/\r?\n/)) {
    const line = raw.trim();
    if (!line) continue;
    const heading = KNOWN_HEADINGS.find((h) => line.replace(/[:*#]+/g, "").trim().toLowerCase() === h.toLowerCase());
    if (heading) {
      push();
      current = { heading, lines: [] };
    } else {
      current.lines.push(line);
    }
  }
  push();
  return sections;
}

export const RESEARCH_SEARCH_MIN_LENGTH = 3;

export function canSearch(query: string): boolean {
  return query.trim().length >= RESEARCH_SEARCH_MIN_LENGTH;
}

export interface Guide {
  id: string;
  title: string;
  topic: string;
  summary: string;
  /** A short-lived link on our site, such as /api/guides/energy-balance?e=1797500000000&s=<64 hex>. Null when the member's plan does not include the guides. */
  path: string | null;
}

/** The full web address of a guide. Only our own guide links are accepted, so a bad reply from the server can never send the app somewhere else. */
export function guideUrl(baseUrl: string, path: string | null): string | null {
  if (!path) return null;
  if (!/^\/api\/guides\/[a-z0-9-]+\?e=\d{1,15}&s=[0-9a-f]{64}$/.test(path)) return null;
  return `${baseUrl.replace(/\/+$/, "")}${path}`;
}
