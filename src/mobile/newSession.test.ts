import assert from "node:assert/strict";
import { test } from "node:test";
import type { PhonePlaces } from "../ipc/phoneBoards.ts";
import { agentFor, repoFor, sessionRequest } from "./newSession.ts";

const PLACES: PhonePlaces = {
  repos: ["trace", "site"],
  agents: ["claude", "codex"],
  defaultAgent: "claude",
};

test("starts in the repo used last until another is picked", () => {
  assert.equal(repoFor(PLACES, { text: "" }), "trace");
  assert.equal(repoFor(PLACES, { text: "", repo: "site" }), "site");
});

test("no repository is a choice, and the only one when there are none", () => {
  assert.equal(repoFor(PLACES, { text: "", repo: null }), null);
  assert.equal(repoFor({ ...PLACES, repos: [] }, { text: "" }), null);
});

test("a pick the computer no longer has falls back", () => {
  assert.equal(repoFor(PLACES, { text: "", repo: "gone" }), "trace");
  assert.equal(agentFor({ ...PLACES, agents: ["claude"] }, { text: "", agent: "codex" }), "claude");
});

test("the request has no repo when none is wanted, and a trimmed task", () => {
  const request = sessionRequest(PLACES, { text: "  Fix it\n", repo: null, agent: "codex" });
  assert.equal(request.repo, undefined);
  assert.equal(request.agent, "codex");
  assert.equal(request.prompt, "Fix it");
});
