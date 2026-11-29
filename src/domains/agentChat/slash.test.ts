// Run: `npm test`.
import assert from "node:assert/strict";
import { describe, it } from "node:test";
import {
  builtinFor,
  CHAT_BUILTINS,
  expandSaved,
  type SlashPrompt,
  slashEntries,
  slashMatches,
} from "./slash.ts";

const prompt = (name: string, body = `${name} body`): SlashPrompt => ({
  name,
  title: `${name} title`,
  body,
});

const labels = (text: string, commands: string[], prompts: SlashPrompt[]) =>
  slashMatches(text, slashEntries(commands, prompts))?.map((e) => e.label) ?? null;

describe("slashEntries", () => {
  it("lists saved prompts first, then the agent's commands without their slash", () => {
    const entries = slashEntries(["/compact", "clear"], [prompt("pr")]);
    assert.deepEqual(
      entries.map((e) => e.label),
      ["pr", "compact", "clear"]
    );
    assert.equal(entries[0].saved?.body, "pr body");
    assert.equal(entries[1].saved, undefined);
  });

  it("gives way to an agent command of the same name", () => {
    const entries = slashEntries(["review"], [prompt("Review"), prompt("pr")]);
    assert.deepEqual(
      entries.map((e) => e.label),
      ["saved:Review", "pr", "review"]
    );
  });
});

describe("slashMatches", () => {
  it("shows nothing without a lone /word or with nothing to offer", () => {
    assert.equal(labels("hello", ["compact"], []), null);
    assert.equal(labels("/compact now", ["compact"], []), null);
    assert.equal(labels("/", [], []), null);
    assert.equal(labels("/zzz", ["compact"], [prompt("pr")]), null);
  });

  it("matches by prefix, case-insensitively", () => {
    assert.deepEqual(labels("/C", ["compact", "clear", "pr-comments"], []), ["compact", "clear"]);
  });

  it("matches a renamed saved prompt by its bare name or its label", () => {
    assert.deepEqual(labels("/rev", ["review"], [prompt("review")]), ["saved:review", "review"]);
    assert.deepEqual(labels("/saved:", ["review"], [prompt("review")]), ["saved:review"]);
  });

  it("puts an exact match first", () => {
    assert.deepEqual(labels("/pr", ["pr-comments"], [prompt("pr")]), ["pr", "pr-comments"]);
    assert.deepEqual(labels("/review", ["review", "review-all"], [prompt("review")]), [
      "review",
      "saved:review",
      "review-all",
    ]);
  });

  it("closes on a command typed in full, but keeps a saved prompt's row", () => {
    assert.equal(labels("/compact", ["compact"], []), null);
    assert.deepEqual(labels("/pr", [], [prompt("pr")]), ["pr"]);
  });

  it("lists every match, so `/` alone shows them all", () => {
    const many = Array.from({ length: 40 }, (_, i) => `cmd${i}`);
    assert.equal(labels("/", many, [])?.length, 40);
  });

  it("describes the commands Claude Code describes", () => {
    const details = [{ name: "compact", description: "Keep a summary", argumentHint: "[how]" }];
    const entries = slashEntries(["compact", "mine"], [], details);
    assert.equal(entries[0].detail?.description, "Keep a summary");
    assert.equal(entries[1].detail, undefined);
  });

  it("offers Claude Code's commands until the agent lists its own", () => {
    const details = [{ name: "mcp", description: "Manage MCP servers", argumentHint: "" }];
    assert.deepEqual(
      slashEntries([], [], details).map((e) => e.label),
      ["mcp"]
    );
    assert.deepEqual(
      slashEntries(["own"], [], details).map((e) => e.label),
      ["own"]
    );
  });
});

describe("expandSaved", () => {
  const entries = slashEntries(["review"], [prompt("review", "Look hard."), prompt("pr", "Ship")]);

  it("expands a saved prompt's exact label, trimmed and any case", () => {
    assert.equal(expandSaved("/pr", entries), "Ship");
    assert.equal(expandSaved("  /PR \n", entries), "Ship");
    assert.equal(expandSaved("/saved:review", entries), "Look hard.");
  });

  it("leaves the agent's commands, prefixes and other text alone", () => {
    assert.equal(expandSaved("/review", entries), null);
    assert.equal(expandSaved("/p", entries), null);
    assert.equal(expandSaved("/pr now", entries), null);
    assert.equal(expandSaved("pr", entries), null);
  });
});

describe("trace's own commands", () => {
  const entries = slashEntries(["compact", "mcp"], [prompt("login", "Mine")], [], CHAT_BUILTINS);

  it("are listed after saved prompts and before the agent's, with what they do", () => {
    assert.deepEqual(
      entries.map((e) => e.label),
      ["saved:login", "mcp", "login", "exit", "compact"]
    );
    assert.match(entries[1].builtin?.description ?? "", /MCP servers/);
  });

  it("take their name from the agent's command and a saved prompt", () => {
    assert.equal(entries.filter((e) => e.label === "mcp").length, 1);
    assert.equal(entries.find((e) => e.label === "mcp")?.builtin?.name, "mcp");
    assert.equal(expandSaved("/saved:login", entries), "Mine");
  });

  it("stand in for Claude Code's own description of them while it's stopped", () => {
    const details = [{ name: "mcp", description: "Manage MCP servers", argumentHint: "" }];
    const stopped = slashEntries([], [], details, CHAT_BUILTINS);
    assert.deepEqual(
      stopped.map((e) => e.label),
      ["mcp", "login", "exit"]
    );
    assert.equal(stopped[0].detail, undefined);
  });

  it("are found by prefix like any command", () => {
    assert.deepEqual(
      slashMatches("/l", entries)?.map((e) => e.label),
      ["saved:login", "login"]
    );
    assert.deepEqual(
      slashMatches("/ex", entries)?.map((e) => e.label),
      ["exit"]
    );
  });

  it("run when typed in full, trimmed and any case, and never otherwise", () => {
    assert.equal(builtinFor("/mcp", entries), "mcp");
    assert.equal(builtinFor("  /LOGIN \n", entries), "login");
    assert.equal(builtinFor("/exit", entries), "exit");
    assert.equal(builtinFor("/mc", entries), null);
    assert.equal(builtinFor("/mcp list", entries), null);
    assert.equal(builtinFor("/compact", entries), null);
    assert.equal(builtinFor("/saved:login", entries), null);
    assert.equal(builtinFor("please /exit", entries), null);
  });

  it("aren't offered where nobody asked for them", () => {
    const plain = slashEntries(["compact"], [], []);
    assert.equal(builtinFor("/mcp", plain), null);
    assert.deepEqual(
      plain.map((e) => e.label),
      ["compact"]
    );
  });
});
