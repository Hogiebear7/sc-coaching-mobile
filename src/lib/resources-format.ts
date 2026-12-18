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
  /** Sub-category inside the topic. Missing from an older server, in which case no sub-filters show. */
  group?: string;
  groupOrder?: number;
  /** A short-lived link on our site, such as /api/guides/energy-balance?e=1797500000000&s=<64 hex>. Null when the member's plan does not include the guides. */
  path: string | null;
}

/** The full web address of a guide. Only our own guide links are accepted, so a bad reply from the server can never send the app somewhere else. */
export function guideUrl(baseUrl: string, path: string | null): string | null {
  if (!path) return null;
  if (!/^\/api\/guides\/[a-z0-9-]+\?e=\d{1,15}&s=[0-9a-f]{64}$/.test(path)) return null;
  return `${baseUrl.replace(/\/+$/, "")}${path}`;
}

/** The order topics appear in the guides hub. Any topic not listed here goes after these, alphabetically. */
const TOPIC_ORDER = ["Training", "Nutrition", "Recovery", "Mindset", "Women's health"];

export interface GuideTopic {
  topic: string;
  count: number;
}

/** The topics that have guides, with how many each, in a steady order for the hub tiles. */
export function guideTopics(guides: readonly Pick<Guide, "topic">[]): GuideTopic[] {
  const counts = new Map<string, number>();
  for (const g of guides) counts.set(g.topic, (counts.get(g.topic) ?? 0) + 1);
  const rank = (t: string) => {
    const i = TOPIC_ORDER.indexOf(t);
    return i === -1 ? TOPIC_ORDER.length : i;
  };
  return [...counts.entries()]
    .map(([topic, count]) => ({ topic, count }))
    .sort((a, b) => rank(a.topic) - rank(b.topic) || a.topic.localeCompare(b.topic));
}

/** The sub-categories present in a list of guides, in the server's order. */
export function guideSubgroups(guides: readonly Pick<Guide, "group" | "groupOrder">[]): { group: string; count: number }[] {
  const found = new Map<string, { count: number; order: number }>();
  for (const g of guides) {
    if (!g.group) continue;
    const cur = found.get(g.group);
    if (cur) cur.count += 1;
    else found.set(g.group, { count: 1, order: g.groupOrder ?? Number.MAX_SAFE_INTEGER });
  }
  return [...found.entries()].sort((a, b) => a[1].order - b[1].order || a[0].localeCompare(b[0])).map(([group, v]) => ({ group, count: v.count }));
}

/** Guides in one topic (or all topics when topic is null), narrowed by a search of the title and summary. */
export function filterGuides<T extends Pick<Guide, "topic" | "title" | "summary">>(guides: readonly T[], topic: string | null, query: string): T[] {
  const words = query.toLowerCase().split(/\s+/).filter(Boolean);
  return guides.filter((g) => {
    if (topic && g.topic !== topic) return false;
    if (words.length === 0) return true;
    const hay = `${g.title} ${g.summary}`.toLowerCase();
    return words.every((w) => hay.includes(w));
  });
}

/** Which life stages the member has told the app about, from settings they already control (pregnancy, menopause support, cycle tracking). Never stored anywhere new. */
export interface LifeStageFlags {
  pregnant: boolean;
  postpartum: boolean;
  menopause: boolean;
  cycle: boolean;
}

export interface LifeStageGroup<T> {
  key: "pregnant" | "postpartum" | "menopause" | "cycle";
  title: string;
  guides: T[];
}

// Guide ids as they are in lib/guides.ts on the server. Order is the order shown. Owner idea 2026-12-17.
const STAGE_IDS: Record<LifeStageGroup<unknown>["key"], { title: string; ids: string[] }> = {
  pregnant: {
    title: "For your pregnancy",
    ids: ["training-in-pregnancy", "pregnancy-and-heavy-lifting", "pelvic-floor-in-pregnancy", "diastasis-recti", "supplements-in-pregnancy", "pelvic-floor-and-training", "caffeine-and-pre-workout", "exercising-when-sick", "sleep", "return-to-exercise-after-birth"],
  },
  postpartum: {
    title: "For after the birth",
    ids: ["return-to-exercise-after-birth", "pelvic-floor-after-birth", "returning-to-running-after-birth", "prolapse-and-training", "sports-bras-and-breast-health", "diastasis-recti", "c-section-recovery", "pelvic-floor-and-training", "breastfeeding-and-weight-loss", "supplements-in-pregnancy", "sleep", "low-energy-availability", "short-workouts-no-time"],
  },
  menopause: {
    title: "For menopause",
    ids: ["menopause-and-training", "perimenopause", "your-hormones-in-the-menopause-transition", "menopause-strength-programme", "prolapse-and-training", "heavy-periods-and-iron", "menopause-or-ageing", "eating-for-menopause", "pelvic-floor-in-menopause", "recovery-at-midlife", "testosterone-and-menopause", "cortisol-stress-and-menopause", "gut-health-at-midlife", "hydration-at-midlife", "hot-flushes-and-night-sweats", "menopause-hormone-therapy", "midlife-mood-and-menopause", "menopause-and-brain-health", "menopause-and-sexual-health", "midlife-joint-pain", "grip-strength-and-healthy-ageing", "outer-hip-pain", "balance-and-preventing-falls", "hiit-and-impact-training-midlife", "finding-a-menopause-informed-provider", "sleep-in-menopause", "midlife-weight-and-body-shape", "bone-health", "strength-training-beginners", "heart-health", "protein", "plant-protein-for-women", "training-as-you-get-older"],
  },
  cycle: {
    title: "For your cycle",
    ids: ["cycle-syncing", "perimenopause", "period-pain-and-endometriosis", "pcos-and-training", "female-physiology", "low-energy-availability", "fuelling-female-athletes", "heavy-periods-and-iron", "fertility-and-training", "contraception-and-training"],
  },
};

/** The guides to highlight for each stage that applies, keeping only ids the member's list actually has. While pregnant, the cycle group is left out (pregnancy pauses cycles). */
export function lifeStageGroups<T extends Pick<Guide, "id">>(flags: LifeStageFlags, guides: readonly T[]): LifeStageGroup<T>[] {
  const byId = new Map(guides.map((g) => [g.id, g] as const));
  const keys: LifeStageGroup<T>["key"][] = [];
  if (flags.pregnant) keys.push("pregnant");
  else if (flags.postpartum) keys.push("postpartum");
  if (flags.menopause) keys.push("menopause");
  if (flags.cycle && !flags.pregnant && !flags.postpartum) keys.push("cycle");
  const groups: LifeStageGroup<T>[] = [];
  for (const key of keys) {
    const picked = STAGE_IDS[key].ids.map((id) => byId.get(id)).filter((g): g is T => g !== undefined);
    if (picked.length > 0) groups.push({ key, title: STAGE_IDS[key].title, guides: picked });
  }
  return groups;
}
