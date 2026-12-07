// @ts-nocheck -- reads the PNG with Node fs; the app tsconfig has no Node types. It runs under vitest (Node), not in the app.
import { createHash } from "node:crypto";
import { readFileSync } from "node:fs";
import path from "node:path";

import { describe, expect, it } from "vitest";

// The splash logo the owner approved on 2026-12-07 (the full official artwork with its soft shadow faded out at the bottom). Do not change the picture without the owner's
// say-so: if you must, replace this checksum in the same change and show them the new splash first.
const APPROVED_SHA256 = "b5004fdd32c5c21baa7a2820e7be01e9e1019d83455a7abdca47ba3f226b5847";

describe("splash logo artwork", () => {
  it("is the approved picture, byte for byte", () => {
    const bytes = readFileSync(path.resolve(process.cwd(), "assets/images/splash-logo-crop-v2.png"));
    expect(createHash("sha256").update(bytes).digest("hex")).toBe(APPROVED_SHA256);
  });
});
