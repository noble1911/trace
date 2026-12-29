// Run: `npm test`.
import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { isAtDesk } from "./desk.ts";
import { phoneWord, timeLeft } from "./phoneWords.ts";

describe("Mobile control's words", () => {
  it("counts a code down in minutes and seconds", () => {
    assert.equal(timeLeft(300), "5:00");
    assert.equal(timeLeft(66.2), "1:07");
    assert.equal(timeLeft(-3), "0:00");
  });

  it("says where a phone is", () => {
    const ago = () => "3h ago";
    assert.equal(phoneWord({ connected: true, lastSeen: 5 }, ago), "Connected");
    assert.equal(phoneWord({ connected: false, lastSeen: 5 }, ago), "Seen 3h ago");
    assert.equal(phoneWord({ connected: false, lastSeen: null }, ago), "Not connected yet");
  });
});

describe("someone at the desk", () => {
  it("is a key or pointer move in the last minute", () => {
    assert.equal(isAtDesk(100_000, 0), false);
    assert.equal(isAtDesk(100_000, 70_000), true);
    assert.equal(isAtDesk(100_000, 30_000), false);
  });
});
