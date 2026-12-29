// Run: `npm test`.
import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { phoneOf } from "../activity/phone.ts";
import { phoneEntry } from "./phoneLog.ts";

describe("phoneEntry", () => {
  it("names the phone and the agent, never what was typed", () => {
    const secret = "the password is hunter2";
    const sent = phoneEntry("w", { kind: "send", text: secret, attachments: ["/a.jpg"] }, "Pixel");
    assert.equal(sent?.title, "sent a message with a photo");
    assert.equal(sent?.workspaceId, "w");
    assert.equal(sent && phoneOf(sent), "Pixel");
    const answered = phoneEntry(
      "w",
      {
        kind: "answer",
        requestId: "r",
        answer: { kind: "questions", answers: { q: [secret] } },
      },
      "Pixel"
    );
    assert.equal(answered?.kind, "agent-answered");
    assert.ok(!JSON.stringify([sent, answered]).includes("hunter2"));
  });

  it("counts photos sent on their own", () => {
    const title = (attachments: string[]) =>
      phoneEntry("w", { kind: "send", text: " ", attachments }, "Pixel")?.title;
    assert.equal(title(["a"]), "sent a photo");
    assert.equal(title(["a", "b"]), "sent 2 photos");
  });

  it("leaves reading, and what logs itself, alone", () => {
    assert.equal(phoneEntry("w", { kind: "start" }, "Pixel"), null);
    assert.equal(phoneEntry("", { kind: "boards" }, "Pixel"), null);
  });
});

describe("phoneOf", () => {
  it("is null for anything done here", () => {
    assert.equal(phoneOf({}), null);
    assert.equal(phoneOf({ data: { phone: 3 } }), null);
  });
});
