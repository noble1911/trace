// Run: `npm test`.
import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { nameRepos, repoNamesByUse, repoPath } from "./repoNames.ts";

const names = (paths: string[]) => nameRepos(paths).map((r) => r.name);

describe("nameRepos", () => {
  it("uses the folder's name", () => {
    assert.deepEqual(names(["/home/dev/trace", "C:\\src\\api"]), ["trace", "api"]);
  });

  it("adds the parent when two folders share a name, whatever its case", () => {
    assert.deepEqual(names(["/work/api", "/home/API", "/work/web"]), [
      "work/api",
      "home/API",
      "web",
    ]);
  });

  it("numbers what the parent can't tell apart", () => {
    assert.deepEqual(names(["/a/work/api", "/b/work/api"]), ["work/api", "work/api (2)"]);
  });

  it("never shows a drive or a whole path", () => {
    assert.deepEqual(names(["C:\\api", "D:\\api", "/api"]), ["api", "api (2)", "api (3)"]);
  });
});

describe("repoPath", () => {
  const paths = ["/a/work/api", "/b/work/api", "/a/web"];

  it("finds every repo by the name it was given", () => {
    for (const { name, path } of nameRepos(paths)) assert.equal(repoPath(paths, name), path);
  });

  it("refuses a name it never gave, a path included", () => {
    assert.throws(() => repoPath(paths, "/a/web"), /no repository called/);
    assert.throws(() => repoPath(paths, "gone"), /no repository called “gone”/);
  });
});

describe("repoNamesByUse", () => {
  it("puts the last used first and keeps the rest in order", () => {
    assert.deepEqual(repoNamesByUse(["/a/x", "/a/y", "/a/z"], "/a/z"), ["z", "x", "y"]);
  });

  it("ignores a last place that isn't a repo", () => {
    assert.deepEqual(repoNamesByUse(["/a/x", "/a/y"], "scratch"), ["x", "y"]);
    assert.deepEqual(repoNamesByUse(["/a/x", "/a/y"], null), ["x", "y"]);
  });
});
