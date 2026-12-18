// Pure date helpers for the Train calendar, which keeps the whole month laid out and shows either one week of it or all of it.

export function isoDate(d: Date): string {
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
}

export function mondayOf(d: Date): Date {
  const out = new Date(d.getFullYear(), d.getMonth(), d.getDate());
  out.setDate(out.getDate() - ((out.getDay() + 6) % 7));
  return out;
}

/** The middle day (Thursday) of a date's week: its month is the month most of the week is in. */
export function weekMiddle(d: Date): Date {
  const m = mondayOf(d);
  return new Date(m.getFullYear(), m.getMonth(), m.getDate() + 3);
}

/** The Monday-to-Sunday rows covering a date's month. */
export function monthRows(anchor: Date): Date[][] {
  const first = mondayOf(new Date(anchor.getFullYear(), anchor.getMonth(), 1));
  const last = new Date(anchor.getFullYear(), anchor.getMonth() + 1, 0);
  const rows: Date[][] = [];
  for (let start = first; start <= last; start = new Date(start.getFullYear(), start.getMonth(), start.getDate() + 7)) {
    rows.push(Array.from({ length: 7 }, (_, i) => new Date(start.getFullYear(), start.getMonth(), start.getDate() + i)));
  }
  return rows;
}

/** Which of those rows holds the date (0 if none). */
export function rowOf(rows: Date[][], d: Date): number {
  const wanted = isoDate(d);
  return Math.max(0, rows.findIndex((r) => r.some((day) => isoDate(day) === wanted)));
}
