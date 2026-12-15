/** Parses the reasons passed from the workout generator; anything that is not a list of strings gives no reasons. */
export function parseWhyNotes(raw: string | undefined): string[] {
  if (!raw) return [];
  try {
    const v: unknown = JSON.parse(raw);
    return Array.isArray(v) ? v.filter((x): x is string => typeof x === "string" && x.trim().length > 0).slice(0, 8) : [];
  } catch {
    return [];
  }
}

