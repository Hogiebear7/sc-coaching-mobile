import { describe, expect, it } from "vitest";

import { canSearch, guideUrl, journalLine, parseSummarySections, shortAuthors, guideSubgroups, guideTopics, filterGuides, lifeStageGroups } from "../resources-format";

describe("shortAuthors", () => {
  it("keeps two or fewer", () => {
    expect(shortAuthors("Smith A, Jones B")).toBe("Smith A, Jones B");
    expect(shortAuthors("Smith A")).toBe("Smith A");
  });
  it("shortens a long list", () => {
    expect(shortAuthors("Smith A, Jones B, Lee C, Kim D")).toBe("Smith A, Jones B et al.");
  });
  it("handles none", () => {
    expect(shortAuthors("")).toBe("");
  });
});

describe("journalLine", () => {
  it("joins what exists", () => {
    expect(journalLine({ journal: "Sports Med", year: "2022" })).toBe("Sports Med, 2022");
    expect(journalLine({ journal: "", year: "2022" })).toBe("2022");
    expect(journalLine({ journal: "", year: "" })).toBe("");
  });
});

describe("parseSummarySections", () => {
  it("splits on the known headings", () => {
    const s = parseSummarySections("What they did\nThey tested it.\n\nWhat they found\nIt helped [1].\nA bit.\nLimits to keep in mind\nSmall group.");
    expect(s.map((x) => x.heading)).toEqual(["What they did", "What they found", "Limits to keep in mind"]);
    expect(s[1].lines).toEqual(["It helped [1].", "A bit."]);
  });
  it("accepts headings with a colon or markdown", () => {
    const s = parseSummarySections("**What the research suggests:**\nMay help.\n## Possible benefits\nStrength.");
    expect(s.map((x) => x.heading)).toEqual(["What the research suggests", "Possible benefits"]);
  });
  it("keeps an answer with no headings as one section", () => {
    const s = parseSummarySections("That abstract is too short to summarise honestly.");
    expect(s).toEqual([{ heading: null, lines: ["That abstract is too short to summarise honestly."] }]);
  });
});

describe("canSearch", () => {
  it("needs three letters", () => {
    expect(canSearch("ab")).toBe(false);
    expect(canSearch("  ab ")).toBe(false);
    expect(canSearch("abc")).toBe(true);
  });
});

describe("guideUrl", () => {
  const sig = "a".repeat(64);
  const link = `/api/guides/energy-balance?e=1797500000000&s=${sig}`;
  it("joins the site address and a guide link", () => {
    expect(guideUrl("https://sandccoaching.com", link)).toBe(`https://sandccoaching.com${link}`);
    expect(guideUrl("https://sandccoaching.com/", link)).toBe(`https://sandccoaching.com${link}`);
  });
  it("gives nothing for a locked guide (no link)", () => {
    expect(guideUrl("https://sandccoaching.com", null)).toBeNull();
  });
  it("refuses anything that is not our own guide link", () => {
    expect(guideUrl("https://sandccoaching.com", `https://evil.example/x.pdf`)).toBeNull();
    expect(guideUrl("https://sandccoaching.com", `/api/guides/../secret?e=1&s=${sig}`)).toBeNull();
    expect(guideUrl("https://sandccoaching.com", "/api/guides/energy-balance")).toBeNull();
    expect(guideUrl("https://sandccoaching.com", `/api/other/x?e=1&s=${sig}`)).toBeNull();
  });
});

describe("guideTopics and filterGuides", () => {
  const guides = [
    { id: "a", topic: "Nutrition", title: "Protein: how much", summary: "Daily targets and plant protein" },
    { id: "b", topic: "Training", title: "Power training", summary: "Jumps and throws" },
    { id: "c", topic: "Nutrition", title: "Carbohydrates", summary: "Fuel for training" },
    { id: "d", topic: "Women's health", title: "Menopause", summary: "Strength and bone" },
    { id: "e", topic: "Zzz other", title: "Other", summary: "x" },
  ];
  it("counts topics in a steady order, unknown topics last", () => {
    expect(guideTopics(guides)).toEqual([
      { topic: "Training", count: 1 },
      { topic: "Nutrition", count: 2 },
      { topic: "Women's health", count: 1 },
      { topic: "Zzz other", count: 1 },
    ]);
  });
  it("filters by topic", () => {
    expect(filterGuides(guides, "Nutrition", "").map((g) => g.id)).toEqual(["a", "c"]);
  });
  it("searches title and summary, all words, ignoring case", () => {
    expect(filterGuides(guides, null, "PLANT protein").map((g) => g.id)).toEqual(["a"]);
    expect(filterGuides(guides, null, "training").map((g) => g.id)).toEqual(["b", "c"]);
    expect(filterGuides(guides, "Training", "training").map((g) => g.id)).toEqual(["b"]);
  });
  it("returns everything for an empty search and nothing for no match", () => {
    expect(filterGuides(guides, null, "  ")).toHaveLength(5);
    expect(filterGuides(guides, null, "zebra")).toEqual([]);
  });
});

describe("lifeStageGroups", () => {
  const ids = ["training-in-pregnancy", "pelvic-floor-and-training", "menopause-and-training", "hot-flushes-and-night-sweats", "cycle-syncing", "sleep", "other"];
  const guides = ids.map((id) => ({ id }));
  const none = { pregnant: false, postpartum: false, menopause: false, cycle: false };
  it("returns nothing when no stage applies", () => {
    expect(lifeStageGroups(none, guides)).toEqual([]);
  });
  it("picks pregnancy guides in order and skips missing ids", () => {
    const g = lifeStageGroups({ ...none, pregnant: true }, guides);
    expect(g).toHaveLength(1);
    expect(g[0].key).toBe("pregnant");
    expect(g[0].guides.map((x) => x.id)).toEqual(["training-in-pregnancy", "pelvic-floor-and-training", "sleep"]);
  });
  it("shows menopause and cycle together, but not cycle while pregnant", () => {
    expect(lifeStageGroups({ ...none, menopause: true, cycle: true }, guides).map((x) => x.key)).toEqual(["menopause", "cycle"]);
    expect(lifeStageGroups({ ...none, pregnant: true, cycle: true }, guides).map((x) => x.key)).toEqual(["pregnant"]);
  });
  it("returns nothing for a stage whose guides are not in the list", () => {
    expect(lifeStageGroups({ ...none, postpartum: true }, [{ id: "other" }])).toEqual([]);
  });
});

describe("guideSubgroups", () => {
  it("counts sub-categories in the server's order and ignores guides without one", () => {
    expect(guideSubgroups([{ group: "B", groupOrder: 1 }, { group: "A", groupOrder: 0 }, { group: "B", groupOrder: 1 }, {}])).toEqual([
      { group: "A", count: 1 },
      { group: "B", count: 2 },
    ]);
  });
});
