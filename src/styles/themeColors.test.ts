// Run: `npm test`.
// Colours follow the theme, the user's own included (trace-ui, Themes): a stylesheet
// takes them from tokens, never a literal. A literal looks right in the theme it was
// picked in and wrong in the rest.
import assert from "node:assert/strict";
import { readdirSync, readFileSync } from "node:fs";
import { join, relative } from "node:path";
import { describe, it } from "node:test";

const SRC = join(import.meta.dirname, "..");

/** Where the colours are defined. */
const DEFINES = new Set(["styles/tokens.css", "styles/themes.css", "styles/code-themes.css"]);

/** A hex colour, a colour function given numbers, or black / white by name (but not in a mask,
 *  where only the alpha counts). */
const LITERAL =
  /#[0-9a-f]{3,8}\b|\b(?:rgba?|hsla?|hwb|lab|lch|oklab|oklch)\(\s*[\d.]|(?:color|background|border|outline|shadow|fill|stroke)[\w-]*:[^;]*\b(?:white|black)\b/i;

/** Comments blanked, keeping line numbers. */
const withoutComments = (css: string) =>
  css.replace(/\/\*[\s\S]*?\*\//g, (c) => c.replace(/[^\n]/g, " "));

function literals(css: string): number[] {
  return withoutComments(css)
    .split("\n")
    .flatMap((line, i) => (LITERAL.test(line) ? [i + 1] : []));
}

describe("theme colours", () => {
  it("are never literals in a stylesheet", () => {
    const found = readdirSync(SRC, { recursive: true, encoding: "utf8" })
      .filter((f) => f.endsWith(".css"))
      .map((f) => relative(SRC, join(SRC, f)).split("\\").join("/"))
      .filter((f) => !DEFINES.has(f))
      .flatMap((f) => literals(readFileSync(join(SRC, f), "utf8")).map((n) => `${f}:${n}`));
    assert.deepEqual(found, []);
  });

  it("are told apart from tokens, comments and masks", () => {
    assert.deepEqual(literals("a { color: #fff; }\nb { background: rgb(0 0 0 / 0.5); }"), [1, 2]);
    assert.deepEqual(literals("a {\n  border: 1px solid white;\n}"), [2]);
    assert.deepEqual(literals("/* #fff */\na { color: var(--fg-0); }"), []);
    assert.deepEqual(
      literals("a { background: color-mix(in oklch, var(--fg-0) 7%, transparent); }"),
      []
    );
    assert.deepEqual(literals("a { mask-image: linear-gradient(black, transparent); }"), []);
  });
});
