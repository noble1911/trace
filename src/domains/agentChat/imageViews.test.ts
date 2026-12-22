// Run: `npm test`.
import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { imageTurn } from "./dev/fixtureImages.ts";
import { type Drawn, imageOpened, uniqueImages, withImageRuns } from "./imageViews.ts";
import { buildTurns } from "./projection.ts";
import type { JournalRow } from "./types.ts";

const names = (d: Drawn) =>
  d.type === "images" ? d.images.map((i) => i.path.split("/").pop()) : d.item.type;

describe("images an agent looked at", () => {
  it("knows an image read from any other call", () => {
    assert.equal(imageOpened("Read", { file_path: "/a/shot.PNG" }), "/a/shot.PNG");
    assert.equal(imageOpened("view_image", { path: "out.webp" }), "out.webp");
    assert.equal(imageOpened("Read", { file_path: "/a/icon.svg" }), null);
    assert.equal(imageOpened("Write", { file_path: "/a/shot.png" }), null);
    assert.equal(imageOpened("Bash", { command: "open a.png" }), null);
  });

  it("gathers the ones next to each other, and all of them once the turn folds", () => {
    const [turn] = buildTurns(imageTurn());
    assert.deepEqual(withImageRuns(turn.items).map(names), [
      "tool",
      ["board.png", "inbox.png", "fleet.png", "sessions.png", "settings.png"],
      "message",
      ["inbox.png", "plan.png"],
      "message",
    ]);
    const folded = withImageRuns(turn.shown);
    assert.equal(folded.length, 2);
    const strip = folded[0];
    assert.ok(strip.type === "images");
    assert.equal(strip.images.length, 7);
    // The one looked at twice shows once, as it was last seen.
    const unique = uniqueImages(strip.images);
    assert.equal(unique.length, 6);
    assert.equal(unique[1].at, strip.images[5].at);
  });

  it("leaves a read that failed as a line", () => {
    const rows = imageTurn().map(
      (r): JournalRow =>
        r.id === "tool-img3" && r.body.kind === "tool"
          ? { ...r, body: { ...r.body, state: "failed" } }
          : r
    );
    const [turn] = buildTurns(rows);
    assert.equal(withImageRuns(turn.items).filter((d) => d.type === "images").length, 3);
  });
});
