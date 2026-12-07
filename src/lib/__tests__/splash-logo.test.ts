// @ts-nocheck -- reads the PNG with Node fs; the app tsconfig has no Node types. It runs under vitest (Node), not in the app.
import { readFileSync } from "node:fs";
import { createRequire } from "node:module";
import path from "node:path";

import { describe, expect, it } from "vitest";

import { SPLASH_LOGO_HEIGHT, SPLASH_LOGO_WIDTH } from "../splash-logo";

const { PNG } = createRequire(import.meta.url)("pngjs") as { PNG: { sync: { read: (b: Buffer) => { width: number; height: number; data: Uint8Array } } } };
const FILE = path.resolve(process.cwd(), "assets/images/splash-logo-crop-v3.png");
const png = PNG.sync.read(readFileSync(FILE));
const alphaAt = (x: number, y: number) => png.data[(y * png.width + x) * 4 + 3];
const maxAlphaInRow = (y: number) => {
  let m = 0;
  for (let x = 0; x < png.width; x++) m = Math.max(m, alphaAt(x, y));
  return m;
};

describe("splash logo artwork", () => {
  it("matches the size the splash screen assumes", () => {
    expect(png.width).toBe(SPLASH_LOGO_WIDTH);
    expect(png.height).toBe(SPLASH_LOGO_HEIGHT);
  });

  it("fades out at the bottom instead of ending in a hard cut", () => {
    // The last rows must be (almost) fully transparent, and no row may jump in opacity by more than a small step from the one above it.
    expect(maxAlphaInRow(png.height - 1)).toBeLessThanOrEqual(8);
    for (let y = png.height - 30; y < png.height; y++) {
      expect(maxAlphaInRow(y - 1) - maxAlphaInRow(y)).toBeLessThanOrEqual(40);
    }
  });

  it("keeps the full logo: artwork reaches at least row 350", () => {
    expect(maxAlphaInRow(350)).toBeGreaterThan(200);
  });
});
