import { contrastRatio, luminance } from "./contrast.ts";
import {
  type BuiltinThemeId,
  type ColorScheme,
  type CustomThemeId,
  isBuiltinThemeId,
  THEMES,
  type ThemeInfo,
} from "./themes.ts";

// Themes the user makes (Settings → Appearance → Add theme): a name and the thirteen
// base colours a built-in theme sets in CSS. One is drawn as a built-in's `data-theme`
// with these colours inline over it, so the state and diff hues (which mean something,
// and are tuned for a light or a dark background) come from that built-in, and the
// derived tokens (tints, shadows, the accent) work themselves out in tokens.css.

export interface ColorField {
  key: string;
  /** The token it sets. */
  cssVar: `--${string}`;
  label: string;
}

export const COLOR_GROUPS = [
  {
    title: "Surfaces",
    fields: [
      { key: "bg0", cssVar: "--bg-0", label: "Page" },
      { key: "bg1", cssVar: "--bg-1", label: "Panels" },
      { key: "bg2", cssVar: "--bg-2", label: "Cards and inputs" },
      { key: "bg3", cssVar: "--bg-3", label: "Hover" },
      { key: "elev", cssVar: "--bg-elev", label: "Menus" },
    ],
  },
  {
    title: "Text",
    fields: [
      { key: "fg0", cssVar: "--fg-0", label: "Titles" },
      { key: "fg1", cssVar: "--fg-1", label: "Body" },
      { key: "fg2", cssVar: "--fg-2", label: "Secondary" },
      { key: "fg3", cssVar: "--fg-3", label: "Details" },
      { key: "fg4", cssVar: "--fg-4", label: "Disabled" },
    ],
  },
  {
    title: "Lines",
    fields: [
      { key: "borderFaint", cssVar: "--border-faint", label: "Faint" },
      { key: "border", cssVar: "--border", label: "Standard" },
      { key: "borderStrong", cssVar: "--border-strong", label: "Strong" },
    ],
  },
] as const satisfies readonly { title: string; fields: readonly ColorField[] }[];

export type ColorKey = (typeof COLOR_GROUPS)[number]["fields"][number]["key"];
export type ThemeColors = Record<ColorKey, string>;

export const COLOR_FIELDS = COLOR_GROUPS.flatMap((g) => [...g.fields]);

export interface CustomTheme extends ThemeInfo {
  id: CustomThemeId;
  /** The built-in it started from. */
  base: BuiltinThemeId;
  colors: ThemeColors;
}

export const MAX_THEME_NAME = 40;

/** Above this luminance black text reads better than white: the page is a light one. */
const LIGHT_FROM = 0.179;

/** Whether these colours make a light or a dark theme, by the page's own colour. */
export function schemeOfColors(colors: ThemeColors): ColorScheme {
  return (luminance(colors.bg0) ?? 0) > LIGHT_FROM ? "light" : "dark";
}

/** A theme from its parts; its scheme always follows its colours. */
export function makeTheme(
  id: CustomThemeId,
  label: string,
  base: BuiltinThemeId,
  colors: ThemeColors
): CustomTheme {
  return { id, label, base, colors, scheme: schemeOfColors(colors) };
}

/** The built-in it's drawn over: the one it started from, unless its colours crossed to the other scheme. */
export function cssTheme(t: Pick<CustomTheme, "base" | "scheme">): BuiltinThemeId {
  return THEMES.find((b) => b.id === t.base)?.scheme === t.scheme ? t.base : t.scheme;
}

/** Every property `themeVars` sets, to clear them for a built-in theme. */
export const THEME_VARS: readonly string[] = [
  ...COLOR_FIELDS.map((f) => f.cssVar),
  "--scrollbar",
  "--scrollbar-hover",
];

/** The colours as custom properties, for <html> or a preview's own `style`. */
export function themeVars(colors: ThemeColors): Record<string, string> {
  return {
    ...Object.fromEntries(COLOR_FIELDS.map((f) => [f.cssVar, colors[f.key]])),
    "--scrollbar": colors.border,
    "--scrollbar-hover": colors.borderStrong,
  };
}

/** A typed colour as `#rrggbb`: "#abc", "AABBCC" and "#AABBCC" all do. Null if it isn't one. */
export function parseHex(raw: string): string | null {
  const m = /^#?([0-9a-f]{6}|[0-9a-f]{3})$/i.exec(raw.trim());
  if (!m) return null;
  const hex = m[1].toLowerCase();
  return `#${hex.length === 3 ? [...hex].map((c) => c + c).join("") : hex}`;
}

/** `name`, or "name 2", "name 3"… until it isn't one of `taken`. */
export function freeName(name: string, taken: readonly string[]): string {
  let free = name;
  for (let n = 2; taken.includes(free); n++) free = `${name} ${n}`;
  return free;
}

/** Text that has to be readable, and the least contrast it needs (as the built-ins hold to). */
const TEXT_NEEDS: [ColorKey, number][] = [
  ["fg0", 4.5],
  ["fg1", 4.5],
  ["fg2", 4.5],
  ["fg3", 3],
];
const TEXT_ON: ColorKey[] = ["bg0", "bg1", "bg2"];

const labelOf = (key: ColorKey) => COLOR_FIELDS.find((f) => f.key === key)?.label ?? key;

/** Each text colour that's hard to read, at its worst surface, as a sentence. */
export function contrastWarnings(colors: ThemeColors): string[] {
  return TEXT_NEEDS.flatMap(([text, least]) => {
    const [worst] = TEXT_ON.map((on) => ({ on, ratio: contrastRatio(colors[text], colors[on]) }))
      .sort((a, b) => a.ratio - b.ratio)
      .filter((p) => p.ratio < least);
    if (!worst) return [];
    // Rounded down, so one just short never reads as meeting it.
    const ratio = (Math.floor(worst.ratio * 10) / 10).toFixed(1);
    return [`${labelOf(text)} on ${labelOf(worst.on)} is ${ratio} : 1 (needs ${least})`];
  });
}

function parseCustomTheme(raw: unknown): CustomTheme | null {
  if (!raw || typeof raw !== "object") return null;
  const o = raw as Record<string, unknown>;
  if (typeof o.id !== "string" || !/^custom-[\w-]{1,64}$/.test(o.id)) return null;
  const label = typeof o.label === "string" ? o.label.trim().slice(0, MAX_THEME_NAME) : "";
  if (!label || !o.colors || typeof o.colors !== "object") return null;
  const stored = o.colors as Record<string, unknown>;
  const colors: Partial<ThemeColors> = {};
  for (const { key } of COLOR_FIELDS) {
    const value = stored[key];
    const hex = typeof value === "string" ? parseHex(value) : null;
    if (!hex) return null;
    colors[key] = hex;
  }
  const base = isBuiltinThemeId(o.base) ? o.base : "dark";
  return makeTheme(o.id as CustomThemeId, label, base, colors as ThemeColors);
}

/** The saved themes; one missing a name or a colour is dropped, as is a repeated id. */
export function parseCustomThemes(raw: unknown): CustomTheme[] {
  if (!Array.isArray(raw)) return [];
  const seen = new Set<string>();
  return raw.flatMap((r) => {
    const theme = parseCustomTheme(r);
    if (!theme || seen.has(theme.id)) return [];
    seen.add(theme.id);
    return [theme];
  });
}
