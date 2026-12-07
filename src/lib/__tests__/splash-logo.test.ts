// @ts-nocheck -- reads the PNG with Node fs; the app tsconfig has no Node types. It runs under vitest (Node), not in the app.
import { readFileSync } from "node:fs";
import { createRequire } from "node:module";
import path from "node:path";

import { describe, expect, it } from "vitest";

import { SPLASH_LOGO_HEIGHT, SPLASH_LOGO_WIDTH } from "../splash-logo";

const { PNG } = createRequire(import.meta.url)("pngjs");
const png = PNG.sync.read(readFileSync(path.resolve(process.cwd(), "assets/images/splash-logo-crop.png")));
const alphaAt = (x: number, y: number) => png.data[(y * png.width + x) * 4 + 3];
const maxAlpha = (pts: [number, number][]) => Math.max(...pts.map(([x, y]) => alphaAt(x, y)));

describe("splash logo artwork", () => {
  it("matches the size the splash screen assumes", () => {
    expect(png.width).toBe(SPLASH_LOGO_WIDTH);
    expect(png.height).toBe(SPLASH_LOGO_HEIGHT);
  });

  it("has clear space on every side, so the logo can never look cut off", () => {
    const top = Array.from({ length: png.width }, (_, x) => [x, 0] as [number, number]);
    const bottom = Array.from({ length: png.width }, (_, x) => [x, png.height - 1] as [number, number]);
    const left = Array.from({ length: png.height }, (_, y) => [0, y] as [number, number]);
    const right = Array.from({ length: png.height }, (_, y) => [png.width - 1, y] as [number, number]);
    for (const edge of [top, bottom, left, right]) expect(maxAlpha(edge)).toBeLessThanOrEqual(8);
  });
});
