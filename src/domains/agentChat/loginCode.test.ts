// Run: `npm test`.
import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { splitCode } from "./loginCode.ts";

const page = "https://claude.com/cai/oauth/authorize?code=true&state=FROM_PAGE&scope=x";

describe("splitCode", () => {
  it("reads the page's code#state, trimmed", () => {
    assert.deepEqual(splitCode("  abc#xyz\n", page), { authorizationCode: "abc", state: "xyz" });
  });

  it("takes the state from the sign-in page when only the code was pasted", () => {
    assert.deepEqual(splitCode("abc", page), { authorizationCode: "abc", state: "FROM_PAGE" });
  });

  it("leaves the state empty when there's nowhere to find it", () => {
    assert.deepEqual(splitCode("abc", "not a url"), { authorizationCode: "abc", state: "" });
  });
});
