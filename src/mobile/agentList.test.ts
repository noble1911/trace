import assert from "node:assert/strict";
import { test } from "node:test";
import type { PhoneAgent } from "../ipc/phones.ts";
import { countOf, lineOf, sectionsOf } from "./agentList.ts";

const agent = (workspaceId: string, light: string, rest: Partial<PhoneAgent> = {}): PhoneAgent => ({
  workspaceId,
  kind: "session",
  title: workspaceId,
  sessionId: null,
  agent: "Claude",
  transport: "chat",
  repo: "trace",
  light,
  since: null,
  createdAt: null,
  ask: null,
  lastMessage: null,
  update: null,
  ...rest,
});

const LIST = [
  agent("old", "ready", { createdAt: 1 }),
  agent("asks", "attention", { createdAt: 2 }),
  agent("new", "working", { createdAt: 3 }),
  agent("local-4", "stopped", { kind: "ticket", title: "Fix the login" }),
];
const ids = (list: PhoneAgent[]) => list.map((a) => a.workspaceId);

test("running agents come first, newest at the top, whatever they're doing", () => {
  const { running, stopped } = sectionsOf(LIST, "all", "");
  assert.deepEqual(ids(running), ["new", "asks", "old"]);
  assert.deepEqual(ids(stopped), ["local-4"]);
});

test("the filters say how many they'd show", () => {
  assert.equal(countOf(LIST, "attention"), 1);
  assert.equal(countOf(LIST, "running"), 3);
  assert.deepEqual(ids(sectionsOf(LIST, "attention", "").running), ["asks"]);
});

test("search takes every word, and a ticket's key", () => {
  assert.deepEqual(ids(sectionsOf(LIST, "all", "LOGIN fix").stopped), ["local-4"]);
  assert.deepEqual(ids(sectionsOf(LIST, "all", "local-4").stopped), ["local-4"]);
  assert.equal(sectionsOf(LIST, "all", "login nothing").stopped.length, 0);
});

test("a row's line is what matters in its state", () => {
  const ask = {
    id: "1",
    kind: "permission",
    label: "Permission",
    detail: "rm -r build",
    choices: [],
  };
  const said = { lastMessage: "All\ndone", update: "Running tests" };
  assert.equal(lineOf(agent("a", "attention", { ask, ...said })), "rm -r build");
  assert.equal(lineOf(agent("a", "working", said)), "Running tests");
  assert.equal(lineOf(agent("a", "ready", said)), "All done");
  assert.equal(lineOf(agent("a", "ready")), null);
});
