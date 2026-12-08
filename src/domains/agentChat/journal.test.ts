// Run: `npm test` (node's own runner; Node strips the types).
import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { EMPTY_JOURNAL, upsertRows } from "./journal.ts";
import type { JournalRow } from "./types.ts";

const msg = (id: string, seq: number, revision: number, text: string): JournalRow => ({
  id,
  seq,
  revision,
  at: seq,
  body: { kind: "message", role: "assistant", text, streaming: revision < 2 },
});

describe("upsertRows", () => {
  it("adds rows in seq order", () => {
    const j = upsertRows(EMPTY_JOURNAL, [msg("b", 2, 0, "b"), msg("a", 1, 0, "a")]);
    assert.deepEqual(
      j.rows.map((r) => r.id),
      ["a", "b"]
    );
  });

  it("keeps the highest revision whatever the arrival order", () => {
    let j = upsertRows(EMPTY_JOURNAL, [msg("a", 1, 2, "final")]);
    j = upsertRows(j, [msg("a", 1, 1, "stale")]);
    const body = j.rows[0].body;
    assert.equal(body.kind === "message" && body.text, "final");
    j = upsertRows(j, [msg("a", 1, 3, "newer")]);
    assert.equal(j.rows.length, 1);
    assert.equal(j.byKey["1:a"].revision, 3);
  });

  it("moves `structure` for other rows, not for a streaming message's revisions", () => {
    const status = (id: string, seq: number): JournalRow => ({
      id,
      seq,
      revision: 0,
      at: seq,
      body: { kind: "status", text: "x", tone: "info" },
    });
    let j = upsertRows(EMPTY_JOURNAL, [status("s", 1)]);
    const after = j.structure;
    assert.notEqual(after, EMPTY_JOURNAL.structure);
    j = upsertRows(j, [msg("a", 2, 0, "h"), msg("a", 2, 1, "hi")]);
    assert.equal(j.structure, after);
    j = upsertRows(j, [status("t", 3)]);
    assert.notEqual(j.structure, after);
  });

  it("returns the same journal when nothing changed", () => {
    const j = upsertRows(EMPTY_JOURNAL, [msg("a", 1, 1, "x")]);
    assert.equal(upsertRows(j, [msg("a", 1, 1, "x"), msg("a", 1, 0, "y")]), j);
  });

  it("takes a repeated new id once, at its latest revision", () => {
    const j = upsertRows(EMPTY_JOURNAL, [msg("a", 1, 0, "x"), msg("a", 1, 1, "xy")]);
    assert.equal(j.rows.length, 1);
    assert.equal(j.rows[0].revision, 1);
  });

  it("takes a retired id back as a new row, not a stale revision", () => {
    // An adapter whose stream gives no message id puts every message on the
    // same id, each starting at revision 0: the second must still show.
    let j = upsertRows(EMPTY_JOURNAL, [msg("msg::1", 1, 250, "the long answer")]);
    j = upsertRows(j, [msg("msg::1", 2, 0, "I"), msg("msg::1", 2, 3, "I'm here.")]);
    assert.deepEqual(
      j.rows.map((r) => (r.body.kind === "message" ? r.body.text : "")),
      ["the long answer", "I'm here."]
    );
  });

  it("keeps a replaced row in place", () => {
    let j = upsertRows(EMPTY_JOURNAL, [msg("a", 1, 0, "a"), msg("b", 2, 0, "b")]);
    j = upsertRows(j, [msg("a", 1, 1, "a2"), msg("c", 3, 0, "c")]);
    assert.deepEqual(
      j.rows.map((r) => `${r.id}${r.revision}`),
      ["a1", "b0", "c0"]
    );
  });
});
