import { describe, expect, it } from "vitest";

import { addPhoto, daysBetween, EMPTY_PHOTOS, firstAndLatest, isValidPhotoDate, parsePhotosState, removePhoto } from "../progress-photos/data";

const p = (id: string, date: string) => ({ id, uri: `file:///${id}.jpg`, date });

describe("progress photo data", () => {
  it("keeps newest first, and a later add on the same day goes first", () => {
    let s = addPhoto(EMPTY_PHOTOS, p("a", "2026-12-01"));
    s = addPhoto(s, p("b", "2026-12-10"));
    s = addPhoto(s, p("c", "2026-12-10"));
    expect(s.photos.map((x) => x.id)).toEqual(["c", "b", "a"]);
  });
  it("lets a photo be dated earlier", () => {
    let s = addPhoto(EMPTY_PHOTOS, p("a", "2026-12-10"));
    s = addPhoto(s, p("b", "2026-11-01"));
    expect(s.photos.map((x) => x.id)).toEqual(["a", "b"]);
  });
  it("removes by id", () => {
    const s = removePhoto(addPhoto(EMPTY_PHOTOS, p("a", "2026-12-01")), "a");
    expect(s.photos).toHaveLength(0);
  });
  it("needs two photos for the side-by-side", () => {
    expect(firstAndLatest(addPhoto(EMPTY_PHOTOS, p("a", "2026-12-01")))).toBeNull();
    const s = addPhoto(addPhoto(EMPTY_PHOTOS, p("a", "2026-12-01")), p("b", "2026-12-14"));
    expect(firstAndLatest(s)).toMatchObject({ first: { id: "a" }, latest: { id: "b" } });
  });
  it("checks dates", () => {
    expect(isValidPhotoDate("2026-12-14")).toBe(true);
    expect(isValidPhotoDate("2026-02-30")).toBe(false);
    expect(isValidPhotoDate("14/12/2026")).toBe(false);
  });
  it("drops bad stored entries and survives junk", () => {
    expect(parsePhotosState(null).photos).toEqual([]);
    expect(parsePhotosState({ photos: [{ id: 1 }, p("a", "2026-12-01"), { ...p("b", "nope") }] }).photos.map((x) => x.id)).toEqual(["a"]);
  });
  it("counts days", () => {
    expect(daysBetween("2026-12-01", "2026-12-15")).toBe(14);
  });
});
