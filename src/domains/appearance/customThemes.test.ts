// Run: `npm test` (node's own runner; Node strips the types).
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, it } from "node:test";
import {
  COLOR_FIELDS,
  contrastWarnings,
  cssTheme,
  freeName,
  makeTheme,
  parseCustomThemes,
  parseHex,
  THEME_VARS,
  type ThemeColors,
  themeVars,
} from "./customThemes.ts";
import { DEFAULT_PREFS, parsePrefs, withoutTheme, withTheme } from "./prefs.ts";
import { resolveTermScheme } from "./terminalSchemes.ts";
import { type BuiltinThemeId, THEMES } from "./themes.ts";

const STYLES = join(import.meta.dirname, "../../styles");
const CSS = ["tokens.css", "themes.css"].map((f) => readFileSync(join(STYLES, f), "utf8")).join("");

/** A built-in's colours as the stylesheets have them: later blocks win, as in the cascade. */
function builtin(id: BuiltinThemeId): ThemeColors {
  const colors: Record<string, string> = {};
  for (const [, selector, body] of CSS.matchAll(/([^{}]*)\{([^{}]*)\}/g)) {
    if (!selector.includes(`[data-theme="${id}"]`)) continue;
    for (const f of COLOR_FIELDS) {
      const m = new RegExp(`${f.cssVar}: ([^;]+);`).exec(body);
      if (m) colors[f.key] = m[1];
    }
  }
  return colors as ThemeColors;
}

const dusk = makeTheme("custom-a", "Dusk", "charcoal", builtin("charcoal"));
const chalk = makeTheme("custom-b", "Chalk", "charcoal", builtin("light"));

describe("the built-in themes", () => {
  for (const { id, scheme } of THEMES) {
    it(`${id} sets every colour, reads well, and is the scheme it says`, () => {
      const colors = builtin(id);
      for (const f of COLOR_FIELDS) assert.match(colors[f.key], /^#[0-9a-f]{6}$/, f.cssVar);
      assert.deepEqual(contrastWarnings(colors), []);
      assert.equal(makeTheme("custom-x", "X", id, colors).scheme, scheme);
    });
  }
});

describe("a theme the user made", () => {
  it("is drawn over the built-in it started from, until its page crosses to the other scheme", () => {
    assert.equal(dusk.scheme, "dark");
    assert.equal(cssTheme(dusk), "charcoal");
    assert.equal(chalk.scheme, "light");
    assert.equal(cssTheme(chalk), "light");
  });

  it("sets only properties that are cleared again for a built-in", () => {
    assert.deepEqual(Object.keys(themeVars(dusk.colors)).sort(), [...THEME_VARS].sort());
  });

  it("gives Match theme its own background and text", () => {
    const customs = [dusk, chalk];
    assert.equal(resolveTermScheme("match", dusk.id, customs).theme.background, dusk.colors.bg0);
    assert.equal(resolveTermScheme("match", chalk.id, customs).theme.background, chalk.colors.bg2);
    assert.equal(resolveTermScheme("paper", dusk.id, customs).id, "paper");
    assert.equal(resolveTermScheme("match", "midnight", customs).id, "midnight");
  });

  it("says which text is hard to read, and where", () => {
    const colors = { ...dusk.colors, fg2: "#444444" };
    assert.deepEqual(contrastWarnings(colors), [
      "Secondary on Cards and inputs is 1.5 : 1 (needs 4.5)",
    ]);
  });
});

describe("saved themes", () => {
  it("come back as they were, their scheme worked out again", () => {
    const stored = JSON.parse(JSON.stringify([{ ...chalk, scheme: "dark" }]));
    assert.deepEqual(parseCustomThemes(stored), [chalk]);
  });

  it("are dropped when broken: no name, a missing or bad colour, a bad or repeated id", () => {
    const { bg0: _, ...missing } = dusk.colors;
    const bad = [
      { ...dusk, label: "  " },
      { ...dusk, colors: missing },
      { ...dusk, colors: { ...dusk.colors, bg0: "red; }" } },
      { ...dusk, id: "dark" },
      null,
    ];
    assert.deepEqual(parseCustomThemes([...bad, dusk, dusk]), [dusk]);
    assert.deepEqual(parseCustomThemes("nope"), []);
  });
});

describe("adding, changing and deleting", () => {
  const withDusk = withTheme(DEFAULT_PREFS, dusk);

  it("uses a new theme at once, and it survives a reload", () => {
    assert.equal(withDusk.theme, dusk.id);
    assert.deepEqual(parsePrefs(JSON.parse(JSON.stringify(withDusk))), withDusk);
  });

  it("leaves the choice alone when changing one", () => {
    const edited = withTheme({ ...withDusk, theme: "paper" }, { ...dusk, label: "Night" });
    assert.equal(edited.theme, "paper");
    assert.deepEqual(
      edited.customThemes.map((t) => t.label),
      ["Night"]
    );
  });

  it("can be System's pick for its scheme, and stops being it once it's the other", () => {
    const picked = parsePrefs({ ...withDusk, darkTheme: dusk.id, lightTheme: dusk.id });
    assert.equal(picked.darkTheme, dusk.id);
    assert.equal(picked.lightTheme, "light");
    const lightened = withTheme(picked, { ...chalk, id: dusk.id });
    assert.equal(lightened.darkTheme, "dark");
  });

  it("falls back to the built-in under a deleted theme in use", () => {
    const gone = withoutTheme(parsePrefs({ ...withDusk, darkTheme: dusk.id }), dusk.id);
    assert.equal(gone.theme, "charcoal");
    assert.equal(gone.darkTheme, "dark");
    assert.deepEqual(gone.customThemes, []);
  });
});

describe("typed values", () => {
  it("reads a hex however it's written", () => {
    assert.equal(parseHex(" #ABC "), "#aabbcc");
    assert.equal(parseHex("1B1026"), "#1b1026");
    for (const bad of ["", "#12", "#12345", "purple", "#gggggg"]) assert.equal(parseHex(bad), null);
  });

  it("finds a free name", () => {
    assert.equal(freeName("My theme", []), "My theme");
    assert.equal(freeName("My theme", ["My theme", "My theme 2"]), "My theme 3");
  });
});
