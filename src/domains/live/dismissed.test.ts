import assert from "node:assert/strict";
import { test } from "node:test";
import { isDismissed, withDismissed } from "./dismissed.ts";
import type { LiveInfo } from "./types.ts";

const info = (light: LiveInfo["light"], since: number): LiveInfo => ({
  light,
  since,
  openedAt: 0,
  ask: null,
  lastMessage: null,
  update: null,
});

test("a dismissed agent stays dismissed while it sits on the same Ready", () => {
  const live = { a: info("ready", 10) };
  const d = withDismissed({}, ["a"], live);
  assert.equal(isDismissed("a", live.a, d), true);
});

test("its next turn brings it back", () => {
  const d = withDismissed({}, ["a"], { a: info("ready", 10) });
  assert.equal(isDismissed("a", info("working", 20), d), false);
  assert.equal(isDismissed("a", info("ready", 30), d), false);
});

test("only Ready agents are dismissed, and stale entries are dropped", () => {
  const live = { a: info("attention", 10), b: info("ready", 5) };
  const d = withDismissed({ b: 1, gone: 3 }, ["a", "b"], live);
  assert.deepEqual(d, { b: 5 });
});
