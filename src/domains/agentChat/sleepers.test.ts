// Run: `npm test`.
import assert from "node:assert/strict";
import { describe, it } from "node:test";
import type { LiveInfo } from "../live/types.ts";
import { sleepers } from "./sleepers.ts";

const MIN = 60_000;
const live = (light: LiveInfo["light"], since: number): LiveInfo => ({
  light,
  since,
  openedAt: 0,
  ask: null,
  lastMessage: null,
  update: null,
});

describe("sleepers", () => {
  const now = 100 * MIN;

  it("picks agents Ready for at least the threshold", () => {
    const info = {
      old: live("ready", now - 31 * MIN),
      fresh: live("ready", now - 5 * MIN),
      busy: live("working", now - 90 * MIN),
      needs: live("attention", now - 90 * MIN),
    };
    assert.deepEqual(sleepers(info, new Map(), now, 30), ["old"]);
  });

  it("asks each agent once per Ready spell", () => {
    const info = { a: live("ready", now - 40 * MIN) };
    assert.deepEqual(sleepers(info, new Map([["a", now - 40 * MIN]]), now, 30), []);
    // Its light changed since: a new spell, asked again.
    assert.deepEqual(sleepers(info, new Map([["a", now - 80 * MIN]]), now, 30), ["a"]);
  });

  it("does nothing when switched off", () => {
    const info = { a: live("ready", 0) };
    assert.deepEqual(sleepers(info, new Map(), now, 0), []);
  });
});
