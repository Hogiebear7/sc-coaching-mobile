import { describe, expect, it } from "vitest";

import { parseWhyNotes } from "../why-notes";

describe("parseWhyNotes", () => {
  it("returns the text reasons", () => {
    expect(parseWhyNotes(JSON.stringify(["Lower body kept light.", " ", 5, "Sore ankle: no jumping."]))).toEqual(["Lower body kept light.", "Sore ankle: no jumping."]);
  });
  it("gives nothing for missing or broken input", () => {
    expect(parseWhyNotes(undefined)).toEqual([]);
    expect(parseWhyNotes("not json")).toEqual([]);
    expect(parseWhyNotes('{"a":1}')).toEqual([]);
  });
});
