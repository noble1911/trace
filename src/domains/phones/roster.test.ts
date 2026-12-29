// Run: `npm test`.
import assert from "node:assert/strict";
import { describe, it } from "node:test";
import type { Ask, LiveInfo } from "@/domains/live/types";
import type { ScratchSession } from "@/domains/sessions/types";
import { askId, buildRoster, prWords, type RosterInput } from "./roster.ts";

const session = (id: string, more: Partial<ScratchSession> = {}): ScratchSession => ({
  id,
  title: `Title ${id}`,
  cli: "claude",
  createdAt: 10,
  ...more,
});

const live = (more: Partial<LiveInfo> = {}): LiveInfo => ({
  light: "working",
  openedAt: 1,
  since: 5,
  ask: null,
  lastMessage: null,
  update: null,
  ...more,
});

const ask: Ask = {
  kind: "permission",
  label: "Permission · Bash",
  tool: "Bash",
  detail: "ls",
  options: [],
  canAlways: false,
};

const input = (more: Partial<RosterInput> = {}): RosterInput => ({
  sessions: [],
  agentsOf: (s) => [
    { workspaceId: s.id, cli: s.cli, label: "Claude", companion: false },
    ...(s.agents ?? []).map((a) => ({
      workspaceId: a.id,
      cli: a.cli,
      label: "Codex",
      companion: true,
    })),
  ],
  info: {},
  tickets: {},
  scheduledTitle: (id) => (id.startsWith("sched:") ? "Nightly" : null),
  transportOf: () => "terminal",
  choicesFor: (a) => (a ? [{ label: "Allow once", keys: [] }] : []),
  statusOf: () => null,
  subagentsOf: () => 0,
  prOf: () => null,
  ...more,
});

describe("a phone's list of agents", () => {
  it("has a ticket's status, and any agent's subagents and pull request", () => {
    const [a, t] = buildRoster(
      input({
        sessions: [session("a")],
        info: { "PM-1": live() },
        tickets: { "PM-1": "Export" },
        statusOf: () => "In progress",
        subagentsOf: (id) => (id === "a" ? 2 : 0),
        prOf: (id) => (id === "a" ? { number: "42", url: "", state: "merged", title: "" } : null),
      })
    );
    assert.deepEqual([a.status, a.subagents, a.pr], [null, 2, "PR #42 merged"]);
    assert.deepEqual([t.status, t.subagents, t.pr], ["In progress", 0, null]);
    assert.equal(prWords({ number: "7", url: "", state: "open", title: "" }), "PR #7");
  });

  it("has every session's agents, running or not, and none from the recycle bin", () => {
    const rows = buildRoster(
      input({
        sessions: [
          session("a", { repo: "C:\\src\\trace", agents: [{ id: "a2", cli: "codex" }] }),
          session("b", { folder: "/home/me/notes" }),
          session("bin", { archivedAt: 1 }),
        ],
        info: { a2: live(), bin: live() },
      })
    );
    assert.deepEqual(
      rows.map((r) => [r.workspaceId, r.sessionId, r.agent, r.repo, r.light]),
      [
        ["a", "a", "Claude", "trace", "stopped"],
        ["a2", "a", "Codex", "trace", "working"],
        ["b", "b", "Claude", "notes", "stopped"],
      ]
    );
    assert.equal(rows[0].createdAt, 10_000);
  });

  it("never sends a folder's path", () => {
    const rows = buildRoster(input({ sessions: [session("a", { repo: "/Users/me/src/app" })] }));
    assert.ok(!JSON.stringify(rows).includes("Users"));
  });

  it("has running tickets, stopped ones that still have a workspace, and running schedules", () => {
    const rows = buildRoster(
      input({
        info: { "PM-1": live(), "PM-9": live(), "sched:7": live() },
        tickets: { "PM-1": "One", "PM-2": "Two", "PM-3": "Cleaned up" },
        transportOf: (id) => (id === "PM-3" ? null : "chat"),
      })
    );
    assert.deepEqual(
      rows.map((r) => [r.workspaceId, r.kind, r.title, r.light]),
      [
        ["PM-1", "ticket", "One", "working"],
        ["PM-9", "ticket", "PM-9", "working"],
        ["sched:7", "scheduled", "Nightly", "working"],
        ["PM-2", "ticket", "Two", "stopped"],
      ]
    );
  });

  it("offers a terminal's answers, and leaves a chat's to its conversation", () => {
    const info = { a: live({ light: "attention", ask }) };
    const of = (transport: string) =>
      buildRoster(input({ sessions: [session("a")], info, transportOf: () => transport }))[0].ask;
    assert.deepEqual(of("terminal")?.choices, ["Allow once"]);
    assert.deepEqual(of("chat")?.choices, []);
    assert.equal(of("chat")?.label, "Permission · Bash");
  });

  it("names each ask apart, even for the same tool", () => {
    const first = askId(live({ ask }));
    assert.notEqual(first, askId(live({ ask: { ...ask, detail: "rm x" } })));
    assert.notEqual(first, askId(live({ ask, since: 6 })));
    assert.equal(askId(live()), "");
  });
});
