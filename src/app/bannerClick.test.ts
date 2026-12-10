// Run: `npm test`.
import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { bannerZone, looksLikeBannerClick } from "./bannerClick.ts";

// A 1512×982-point Retina laptop (2 pixels per point).
const laptop = { rect: { x: 0, y: 0, width: 3024, height: 1964 }, scale: 2 };
const maximized = { x: 0, y: 0, width: 3024, height: 1964 };
const leftHalf = { x: 0, y: 0, width: 1512, height: 1964 };

describe("looksLikeBannerClick", () => {
  it("is a click into trace when the pointer is on its window, away from the banner corner", () => {
    assert.equal(looksLikeBannerClick({ x: 800, y: 1200 }, maximized, [laptop]), false);
  });

  it("counts the banner corner even when trace's window covers it", () => {
    assert.equal(looksLikeBannerClick({ x: 2900, y: 120 }, maximized, [laptop]), true);
  });

  it("counts a pointer off trace's window (a banner, the Dock, ⌘Tab)", () => {
    assert.equal(looksLikeBannerClick({ x: 2900, y: 120 }, leftHalf, [laptop]), true);
    assert.equal(looksLikeBannerClick({ x: 2000, y: 1900 }, leftHalf, [laptop]), true);
  });

  it("finds the banner corner on any display", () => {
    const external = { rect: { x: 3024, y: 0, width: 2560, height: 1440 }, scale: 1 };
    const across = { x: 0, y: 0, width: 5584, height: 1964 };
    assert.equal(looksLikeBannerClick({ x: 5400, y: 60 }, across, [laptop, external]), true);
    assert.equal(looksLikeBannerClick({ x: 4000, y: 700 }, across, [laptop, external]), false);
  });
});

describe("bannerZone", () => {
  it("is the display's top-right corner, scaled to its pixels", () => {
    assert.deepEqual(bannerZone(laptop), { x: 2184, y: 0, width: 840, height: 320 });
  });
});
