// Run: `npm test` (node's own runner; Node strips the types).
import assert from "node:assert/strict";
import { describe, it } from "node:test";
import type { AgentLight, LiveInfo } from "./types.ts";
import { nextForYou, unseenReady } from "./unseen.ts";

const info = (light: AgentLight): LiveInfo => ({
  light,
  openedAt: 0,
  since: 0,
  ask: null,
  lastMessage: null,
  update: null,
});
const never = () => false;
const scheduled = (id: string) => id.startsWith("sched:");

describe("unseenReady", () => {
  const live = {
    "PM-1": info("ready"),
    "PM-2": info("ready"),
    "session-a": info("ready"),
    "PM-3": info("working"),
    "PM-4": info("attention"),
    "sched:run-1": info("ready"),
  };
  const order = Object.keys(live);

  it("lists ready agents not looked at, tickets and sessions, in order", () =>
    assert.deepEqual(unseenReady(order, live, new Set(["PM-2"]), scheduled), [
      "PM-1",
      "session-a",
    ]));

  it("leaves out working and needs-you agents", () =>
    assert.ok(
      !unseenReady(order, live, new Set(), never).some((id) => id === "PM-3" || id === "PM-4")
    ));

  it("leaves out scheduled runs", () => {
    assert.deepEqual(unseenReady(order, live, new Set(), scheduled), ["PM-1", "PM-2", "session-a"]);
    assert.ok(unseenReady(order, live, new Set(), never).includes("sched:run-1"));
  });
});

describe("nextForYou", () => {
  const order = ["a", "b", "c", "d"];

  it("goes to whatever needs you before anything that finished", () =>
    assert.equal(nextForYou(order, ["d"], ["a", "b"], null), "d"));

  it("goes to an unseen finished turn when nothing needs you", () =>
    assert.equal(nextForYou(order, [], ["b", "c"], null), "b"));

  it("steps on from the one open, wrapping round", () => {
    assert.equal(nextForYou(order, [], ["b", "c"], "b"), "c");
    assert.equal(nextForYou(order, [], ["b", "c"], "c"), "b");
  });

  it("is null with neither", () => assert.equal(nextForYou(order, [], [], "a"), null));
});
