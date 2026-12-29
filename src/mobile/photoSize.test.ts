// Run: `npm test`.
import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { firstThatFits, fitWithin, MAX_EDGE } from "./photoSize.ts";

describe("fitWithin", () => {
  it("brings the longest side down and keeps the shape", () => {
    assert.deepEqual(fitWithin(4000, 3000, 1000), [1000, 750]);
    assert.deepEqual(fitWithin(3000, 4000, 1000), [750, 1000]);
  });

  it("never enlarges, or loses a side altogether", () => {
    assert.deepEqual(fitWithin(300, 200, 1000), [300, 200]);
    assert.deepEqual(fitWithin(10_000, 2, 1000), [1000, 1]);
  });
});

describe("firstThatFits", () => {
  it("gives up as little as it has to", () => {
    const tried: [number, number][] = [];
    const data = firstThatFits((edge, quality) => {
      tried.push([edge, quality]);
      return "x".repeat(edge);
    }, 1300);
    assert.equal(data?.length, 1280);
    assert.equal(tried[0][0], MAX_EDGE);
    assert.equal(tried.length, 3);
  });

  it("is null when nothing fits or nothing could be made", () => {
    assert.equal(
      firstThatFits(() => "xxx", 2),
      null
    );
    assert.equal(
      firstThatFits(() => ""),
      null
    );
  });
});
