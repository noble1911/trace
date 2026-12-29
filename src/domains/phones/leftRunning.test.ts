// Run: `npm test`.
import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { isFinishedForPhones, stillRunning } from "./leftRunning.ts";

describe("isFinishedForPhones", () => {
  it("is once per turn somebody asked for, with only shells left", () => {
    assert.equal(isFinishedForPhones(["npm run dev"], true, false), true);
    assert.equal(isFinishedForPhones(["npm run dev"], true, true), false);
    assert.equal(isFinishedForPhones(["npm run dev"], false, false), false);
  });

  it("waits for work that wakes the agent, and for what it can't tell", () => {
    assert.equal(isFinishedForPhones(null, true, false), false);
    assert.equal(isFinishedForPhones(undefined, true, false), false);
    assert.equal(isFinishedForPhones([], true, false), false);
  });
});

describe("stillRunning", () => {
  it("names what's running", () => {
    assert.equal(stillRunning([]), null);
    assert.equal(stillRunning(["npm run dev"]), "Still running in the background: npm run dev");
    assert.equal(
      stillRunning(["a", "b", "c", ""]),
      "Still running in the background: a, b and 2 more"
    );
  });

  it("says so when it has no name, and keeps a long one short", () => {
    assert.equal(stillRunning([" "]), "Still running something in the background.");
    const line = stillRunning([`run\n  ${"x".repeat(200)}`]) ?? "";
    assert.ok(line.length < 100 && line.endsWith("…") && !line.includes("\n"));
  });
});
