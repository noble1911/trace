// The app themes and accent colours offered in Settings → Appearance. A built-in's
// colours live in CSS (tokens.css for Dark, themes.css for the rest), keyed by
// `data-theme`; this module only names them and says which are light. Themes the
// user made carry their own colours (customThemes.ts), so anything that looks a
// theme up takes the list of those too.

export type BuiltinThemeId = "dark" | "light" | "midnight" | "paper" | "charcoal";
export type CustomThemeId = `custom-${string}`;
export type ThemeId = BuiltinThemeId | CustomThemeId;
/** What the user picked: a theme, or "system" to follow the OS light/dark. */
export type ThemeChoice = ThemeId | "system";
export type ColorScheme = "dark" | "light";

/** What any theme, built in or made by the user, is known by. */
export interface ThemeInfo {
  id: ThemeId;
  label: string;
  scheme: ColorScheme;
}

export interface BuiltinTheme extends ThemeInfo {
  id: BuiltinThemeId;
  blurb: string;
}

export const THEMES: BuiltinTheme[] = [
  { id: "dark", label: "Dark", scheme: "dark", blurb: "trace's original near-black." },
  { id: "light", label: "Light", scheme: "light", blurb: "Neutral greys on white." },
  { id: "midnight", label: "Midnight", scheme: "dark", blurb: "Deep navy, softer than black." },
  { id: "paper", label: "Paper", scheme: "light", blurb: "Warm and low-glare." },
  { id: "charcoal", label: "Charcoal", scheme: "dark", blurb: "Flat neutral greys, few lines." },
];

/** Which theme "System" uses for each OS mode (Settings → Appearance → Theme). */
export type SystemThemes = Record<ColorScheme, ThemeId>;

/** The picks before anyone chose: what "System" always meant. */
export const DEFAULT_SYSTEM_THEMES: SystemThemes = { light: "light", dark: "dark" };

export function isBuiltinThemeId(v: unknown): v is BuiltinThemeId {
  return THEMES.some((t) => t.id === v);
}

/** The theme called `id`, or Dark for one that's gone. */
export function themeOf(id: ThemeId, customs: readonly ThemeInfo[]): ThemeInfo {
  return THEMES.find((t) => t.id === id) ?? customs.find((t) => t.id === id) ?? THEMES[0];
}

/** The theme on screen: a picked theme, or "System"'s pick for the OS's mode now. */
export function resolveTheme(
  choice: ThemeChoice,
  system: ColorScheme,
  picks: SystemThemes = DEFAULT_SYSTEM_THEMES
): ThemeId {
  return choice === "system" ? picks[system] : choice;
}

/**
 * Accent hues. Amber, blue and green are left out on purpose: colour means
 * agent state in trace (trace-ui §2), so the brand accent must never read as it.
 * Lightness and chroma come from the theme, so each stays legible on it;
 * `sat` scales the chroma (Graphite is the theme's accent with no colour).
 */
export const ACCENTS = [
  { id: "violet", label: "Violet", hue: 290, sat: 1 },
  { id: "orchid", label: "Orchid", hue: 318, sat: 1 },
  { id: "rose", label: "Rose", hue: 350, sat: 1 },
  { id: "graphite", label: "Graphite", hue: 290, sat: 0 },
] as const;

export type AccentId = (typeof ACCENTS)[number]["id"];

export const DEFAULT_ACCENT: AccentId = "violet";

export function isAccentId(v: unknown): v is AccentId {
  return ACCENTS.some((a) => a.id === v);
}

export function accentOf(id: AccentId): (typeof ACCENTS)[number] {
  return ACCENTS.find((a) => a.id === id) ?? ACCENTS[0];
}
