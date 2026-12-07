// @ts-nocheck -- reads the PNG with Node fs; the app tsconfig has no Node types. It runs under vitest (Node), not in the app.
import { createHash } from "node:crypto";
import { readFileSync } from "node:fs";
import path from "node:path";

import { describe, expect, it } from "vitest";

// The splash logo that was live in the store builds (iOS 1.0.3 build 24, Android 113) and that the owner approved. Do not change the picture without the owner's
// say-so: if you must, replace this checksum in the same change and show them the new splash first.
const APPROVED_SHA256 = "31686be973f20584167deab33cd4d81432e90ad6ae56b5f71b5fe4c39ede0181";

describe("splash logo artwork", () => {
  it("is the approved picture, byte for byte", () => {
    const bytes = readFileSync(path.resolve(process.cwd(), "assets/images/splash-logo-crop-v2.png"));
    expect(createHash("sha256").update(bytes).digest("hex")).toBe(APPROVED_SHA256);
  });
});
