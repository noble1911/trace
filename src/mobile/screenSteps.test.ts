import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { keyBytes } from "./keyBytes.ts";
import { fitZoom, keepZoom, openZoom, screenSteps } from "./screenSteps.ts";

const at = { workspaceId: "a" };
const output = (seq: number) => ({ type: "output" as const, ...at, seq, data: "eA==" });
const kinds = (steps: { do: string }[]) => steps.map((s) => s.do);

describe("screenSteps", () => {
  it("starts on a blank screen of the computer's size, then draws", () => {
    const opened = screenSteps(9, { type: "attached", ...at, reset: false, cols: 120, rows: 40 });
    assert.deepEqual(opened, { last: 0, steps: [{ do: "clear", cols: 120, rows: 40 }] });
    const drawn = screenSteps(opened.last, output(7));
    assert.equal(drawn.last, 7);
    assert.deepEqual(kinds(drawn.steps), ["write"]);
  });

  it("keeps what's drawn when the size changes, but not when a new run begins", () => {
    const size = { type: "screen" as const, ...at, cols: 90, rows: 30 };
    const resized = screenSteps(7, size);
    assert.equal(resized.last, 7);
    assert.deepEqual(kinds(resized.steps), ["size"]);
    const fresh = screenSteps(7, { ...size, fresh: true });
    assert.equal(fresh.last, 0);
    assert.deepEqual(kinds(fresh.steps), ["clear"]);
  });

  it("notices a restart an older trace doesn't mention", () => {
    const again = screenSteps(40, output(1));
    assert.equal(again.last, 1);
    assert.deepEqual(kinds(again.steps), ["wipe", "write"]);
  });
});

describe("zoom", () => {
  it("fits a wide terminal, never enlarges a narrow one, and stays in range", () => {
    assert.equal(fitZoom(400, 1000), 0.4);
    assert.equal(fitZoom(400, 200), 1);
    assert.equal(fitZoom(0, 1000), 1);
    assert.equal(keepZoom(0.1, 0.4), 0.4);
    assert.equal(keepZoom(0.7, 0.4), 0.7);
    assert.equal(keepZoom(9, 0.4), 2);
    assert.equal(openZoom(430, 860, 0.4), 0.5);
    assert.equal(openZoom(430, 4300, 0.4), 0.4);
    assert.equal(openZoom(430, 200, 0.4), 1);
    assert.equal(openZoom(0, 0, 0.4), 0.4);
  });
});

describe("keyBytes", () => {
  it("sends arrows the way the program on screen reads them", () => {
    assert.equal(keyBytes("up", false), "\x1b[A");
    assert.equal(keyBytes("up", true), "\x1bOA");
    assert.equal(keyBytes("ctrlC", true), "\x03");
    assert.equal(keyBytes("enter", false), "\r");
  });
});
