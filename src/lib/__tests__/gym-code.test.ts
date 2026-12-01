import { describe, expect, it } from "vitest";

import { formatGymCode } from "../gym-code";

// Types a string one character at a time, the way the keyboard does, through the formatter.
function typeIn(text: string, start = ""): string {
  let value = start;
  for (const ch of text) value = formatGymCode(value + ch, value);
  return value;
}

describe("formatGymCode", () => {
  it("puts the dash in by itself after the fourth character", () => {
    expect(typeIn("c6f9")).toBe("c6f9-");
    expect(typeIn("c6f9ef3d")).toBe("c6f9-ef3d");
  });

  it("keeps only letters a to f and digits, in lower case, and no more than eight", () => {
    expect(typeIn("C6F9EF3DXYZ12")).toBe("c6f9-ef3d");
    expect(typeIn("zz!!c6")).toBe("c6");
  });

  it("copes with a pasted code, with or without the dash or spaces", () => {
    expect(formatGymCode("C6F9-EF3D", "")).toBe("c6f9-ef3d");
    expect(formatGymCode("c6f9 ef3d", "")).toBe("c6f9-ef3d");
    expect(formatGymCode("c6f9ef3d", "")).toBe("c6f9-ef3d");
  });

  it("lets Backspace go back over the dash without putting it straight back", () => {
    expect(formatGymCode("c6f9", "c6f9-")).toBe("c6f9"); // the dash was deleted
    expect(formatGymCode("c6f", "c6f9")).toBe("c6f");
    expect(formatGymCode("c6f9-ef3", "c6f9-ef3d")).toBe("c6f9-ef3");
  });
});
