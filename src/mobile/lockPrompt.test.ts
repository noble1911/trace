import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { promptOnReturn } from "./lockPrompt.ts";

describe("asking to unlock without being told to", () => {
  it("asks when the app opens and each time it's back", () => {
    const prompt = promptOnReturn();
    assert.equal(prompt.shown(), true);
    prompt.hidden(false);
    assert.equal(prompt.shown(), true);
  });

  it("doesn't ask again after its own prompt was cancelled", () => {
    const prompt = promptOnReturn();
    assert.equal(prompt.shown(), true);
    prompt.hidden(true);
    assert.equal(prompt.shown(), false);
    // Leaving after that is an ordinary return.
    prompt.hidden(false);
    assert.equal(prompt.shown(), true);
  });
});
