import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { type Held, joinItems } from "./transcriptItems.ts";

const notice = (id: string) => ({ kind: "notice", id, text: id });
const event = (ids: string[], more?: Partial<Parameters<typeof joinItems>[1]>) => ({
  type: "transcript" as const,
  workspaceId: "a",
  items: ids.map(notice) as unknown[],
  ...more,
});
const none: Held = { items: [], hasOlder: false };
const ids = (held: Held) => held.items.map((i) => i.id);

describe("joinItems", () => {
  it("opens on the end, scrolls back and follows on", () => {
    const opened = joinItems(none, event(["c", "d"], { reset: true, more: true }));
    assert.equal(opened.hasOlder, true);
    const back = joinItems(opened, event(["a", "b"], { older: true, more: false }));
    assert.deepEqual(ids(back), ["a", "b", "c", "d"]);
    assert.equal(back.hasOlder, false);
    const live = joinItems(back, event(["e"]));
    assert.deepEqual(ids(live), ["a", "b", "c", "d", "e"]);
    assert.equal(live.hasOlder, false);
  });

  it("holds an item once, and starts over when the conversation is another one", () => {
    const held = joinItems(none, event(["a", "b"], { reset: true }));
    assert.deepEqual(ids(joinItems(held, event(["b", "c"]))), ["a", "b", "c"]);
    assert.deepEqual(ids(joinItems(held, event(["z"], { reset: true }))), ["z"]);
  });

  it("leaves out what it can't draw", () => {
    const odd = [null, { kind: "somethingNew", id: "x" }, { kind: "reply", id: "y" }, notice("ok")];
    assert.deepEqual(ids(joinItems(none, { ...event([]), items: odd })), ["ok"]);
  });
});
