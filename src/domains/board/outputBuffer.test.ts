// Run: `npm test` (node's own runner; Node strips the types).
import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { appendChunk, appendChunks, OUTPUT_BUFFER_CAP, withOutput } from "./outputBuffer.ts";

describe("appendChunks", () => {
  it("adds a burst in order, with rising ids and running totals", () => {
    const buf = appendChunks(appendChunk([], 1, "ab"), [
      { seq: 2, data: "cd" },
      { seq: 3, data: "e" },
    ]);
    assert.deepEqual(
      buf.map((c) => [c.seq, c.data, c.total]),
      [
        [1, "ab", 2],
        [2, "cd", 4],
        [3, "e", 5],
      ]
    );
    assert.ok(buf[0].id < buf[1].id && buf[1].id < buf[2].id);
  });

  it("leaves the buffer as it was for nothing", () => {
    const buf = appendChunk([], 1, "x");
    assert.equal(appendChunks(buf, []), buf);
  });

  it("drops the oldest once over budget, keeping the newest", () => {
    const big = "x".repeat(OUTPUT_BUFFER_CAP / 2);
    const buf = appendChunks(
      [],
      [
        { seq: 1, data: big },
        { seq: 2, data: big },
        { seq: 3, data: big },
      ]
    );
    assert.ok(buf.length < 3);
    assert.equal(buf[buf.length - 1].seq, 3);
    const held = buf.reduce((n, c) => n + c.data.length, 0);
    assert.ok(held <= OUTPUT_BUFFER_CAP);
  });
});

describe("withOutput", () => {
  it("appends each workspace's chunks and marks only the idle ones working", () => {
    const buffers = { a: appendChunk([], 1, "x") };
    const batch = new Map([
      ["a", [{ seq: 2, data: "y" }]],
      ["b", [{ seq: 1, data: "z" }]],
    ]);
    const out = withOutput(buffers, { a: "working", b: "waiting" }, batch);
    assert.deepEqual(
      out.outputBuffers.a.map((c) => c.data),
      ["x", "y"]
    );
    assert.deepEqual(
      out.outputBuffers.b.map((c) => c.data),
      ["z"]
    );
    assert.deepEqual(out.agentActivity, { a: "working", b: "working" });
  });

  it("leaves activity alone when every agent was already working", () => {
    const out = withOutput({}, { a: "working" }, new Map([["a", [{ seq: 1, data: "x" }]]]));
    assert.equal(out.agentActivity, undefined);
  });
});
