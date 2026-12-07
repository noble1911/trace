import assert from "node:assert/strict";
import { test } from "node:test";
import { repoName } from "./sessionRepo.ts";
import type { ScratchSession } from "./types.ts";

const session = (extra: Partial<ScratchSession> = {}): ScratchSession =>
  ({ id: "s", title: "t", cli: "claude", createdAt: 0, ...extra }) as ScratchSession;

test("the repo the backend resolved wins, by its folder name", () => {
  assert.equal(repoName(session({ repo: "/a/old" }), "/Users/me/code/trace/"), "trace");
});

test("until it's read, the session's own repo stands in", () => {
  assert.equal(repoName(session({ repo: "C:\\code\\terminal" })), "terminal");
  assert.equal(repoName(session()), null);
});

test("a plain folder has no repo", () => {
  assert.equal(repoName(session({ folder: "/tmp/x" }), "/tmp/x"), null);
});

test("a sandbox or another computer names its own", () => {
  const vercel = { kind: "vercel", sandbox: "sb", remote: "owner/infra" } as const;
  assert.equal(repoName(session({ host: vercel })), "infra");
  const peer = { kind: "peer", peer: "p", repo: null, remoteId: "r" } as const;
  assert.equal(repoName(session({ host: peer })), null);
});
