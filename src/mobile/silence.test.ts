import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { spell } from "./silence.ts";

describe("spelling a silence", () => {
  it("uses the units that matter", () => {
    assert.equal(spell(12_400), "12s");
    assert.equal(spell(60_000), "1m");
    assert.equal(spell(250_000), "4m 10s");
    assert.equal(spell(7_200_000), "2h");
    assert.equal(spell(7_500_000), "2h 5m");
  });
});
