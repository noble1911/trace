// Run: `npm test` (node's own runner; Node strips the types).
import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { canFilterByAssignee, effectiveAssignee } from "../board/assignee.ts";
import { agentsOnBoard } from "./boardAgents.ts";
import { normalizeKey } from "./boardRef.ts";

describe("normalizeKey with a Jira project keyed LOCAL", () => {
  const seen = new Set(["LOCAL-12"]);
  const isTrackerKey = (key: string) => seen.has(key);
  it("keeps a LOCAL ticket trace has seen on a tracker", () => {
    assert.equal(normalizeKey("LOCAL-12", isTrackerKey), "LOCAL-12");
    assert.equal(normalizeKey(" Local-12 ", isTrackerKey), "LOCAL-12");
  });
  it("reads an exact local-12 as the trace card, even then", () =>
    assert.equal(normalizeKey("local-12", isTrackerKey), "local-12"));
  it("reads one it hasn't seen as a trace card", () => {
    assert.equal(normalizeKey("LOCAL-13", isTrackerKey), "local-13");
    assert.equal(normalizeKey("LOCAL-12"), "local-12");
  });
  it("leaves other keys as before", () => {
    assert.equal(normalizeKey("localx-1", isTrackerKey), "LOCALX-1");
    assert.equal(normalizeKey("#7", isTrackerKey), "#7");
  });
});

const who = (accountId: string | null) => ({
  assignee: accountId ? { accountId, displayName: accountId } : null,
});

describe("effectiveAssignee", () => {
  const onBoard = [who("me"), who("acc-1"), who(null)];
  it("shows everyone on a trace board, whatever was saved", () => {
    assert.equal(effectiveAssignee("custom", "acc-1", "me", onBoard), null);
    assert.equal(effectiveAssignee("custom", undefined, "me", onBoard), null);
  });
  it("defaults a tracker's board to the user until they pick", () => {
    assert.equal(effectiveAssignee("jira", undefined, "me", onBoard), "me");
    assert.equal(effectiveAssignee("pylon", undefined, null, onBoard), null);
  });
  it("keeps a pick: everyone or one person", () => {
    assert.equal(effectiveAssignee("jira", null, "me", onBoard), null);
    assert.equal(effectiveAssignee("jira", "acc-1", "me", onBoard), "acc-1");
  });
  it("shows everyone when the user has nothing on the board (a mostly unassigned Pylon)", () => {
    const pylon = [who(null), who(null), who("agent-7")];
    assert.equal(effectiveAssignee("pylon", undefined, "me", pylon), null);
  });
  it("shows everyone when the pick isn't on this board (saved on another tracker's)", () =>
    assert.equal(effectiveAssignee("pylon", "jira-acc", "me", onBoard), null));
});

describe("canFilterByAssignee", () => {
  it("offers the row for one person beside unassigned tickets", () =>
    assert.equal(canFilterByAssignee([who("me"), who(null)], ["me"], null), true));
  it("offers it for two people", () =>
    assert.equal(canFilterByAssignee([who("a"), who("b")], ["a", "b"], null), true));
  it("hides it when no one is assigned, or one person has every ticket", () => {
    assert.equal(canFilterByAssignee([who(null)], [], null), false);
    assert.equal(canFilterByAssignee([who("me"), who("me")], ["me"], null), false);
  });
  it("keeps it while a filter is on, so it can be cleared", () =>
    assert.equal(canFilterByAssignee([who("me")], ["me"], "me"), true));
});

describe("agentsOnBoard", () => {
  it("keeps only the agents of the board's tickets", () => {
    const running = new Set(["PM-1", "PM-9", "session-abc", "term:PM-1", "local-3"]);
    const issues = [{ key: "PM-1" }, { key: "PM-2" }, { key: "local-3" }];
    assert.deepEqual([...agentsOnBoard(running, issues)].sort(), ["PM-1", "local-3"]);
  });
  it("is empty for a board with none running", () =>
    assert.equal(agentsOnBoard(new Set(["X-1"]), [{ key: "Y-1" }]).size, 0));
});
