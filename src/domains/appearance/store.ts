import { create } from "zustand";
import type { ChatStyle } from "./chatStyle";
import type { CustomTheme } from "./customThemes";
import {
  type AppearancePrefs,
  DEFAULT_PREFS,
  loadPrefs,
  savePrefs,
  systemThemes,
  withoutTheme,
  withTheme,
} from "./prefs";
import {
  type ColorScheme,
  type CustomThemeId,
  resolveTheme,
  type ThemeId,
  type ThemeInfo,
  themeOf,
} from "./themes";
import { stepScale, type ZoomStep } from "./zoom";

// Appearance state: the user's persisted prefs plus the two OS preferences
// they can follow (light/dark, reduce motion), which apply.ts keeps current.
// Loaded once, written by `update` — no effect pairs.

function media(query: string): boolean {
  try {
    return window.matchMedia(query).matches;
  } catch {
    return false;
  }
}

interface AppearanceStore {
  prefs: AppearancePrefs;
  systemScheme: ColorScheme;
  systemReducedMotion: boolean;
  /**
   * The interface zoom actually on screen (percent). It trails `prefs.uiScale`
   * until the webview's async setZoom lands; terminals size their font by it.
   */
  appliedScale: number;
  update: (patch: Partial<AppearancePrefs>) => void;
  /** Change some of the Chat & transcript settings. */
  updateChat: (patch: Partial<ChatStyle>) => void;
  /** Add a theme the user made and use it, or save changes to one. */
  saveTheme: (theme: CustomTheme) => void;
  deleteTheme: (id: CustomThemeId) => void;
  /**
   * Back to the defaults: every pref, or only the `keys` given (one group's). The
   * themes the user made are theirs, not a setting: a reset keeps them.
   */
  reset: (keys?: readonly (keyof AppearancePrefs)[]) => void;
  setSystem: (scheme: ColorScheme, reducedMotion: boolean) => void;
  setAppliedScale: (scale: number) => void;
}

function pickDefaults(keys: readonly (keyof AppearancePrefs)[]): Partial<AppearancePrefs> {
  return Object.fromEntries(keys.map((k) => [k, DEFAULT_PREFS[k]]));
}

export const useAppearance = create<AppearanceStore>((set, get) => ({
  prefs: loadPrefs(),
  systemScheme: media("(prefers-color-scheme: light)") ? "light" : "dark",
  systemReducedMotion: media("(prefers-reduced-motion: reduce)"),
  // The webview starts at 100%; apply.ts raises it to the saved scale.
  appliedScale: 100,
  update(patch) {
    const prefs = { ...get().prefs, ...patch };
    savePrefs(prefs);
    set({ prefs });
  },
  updateChat(patch) {
    get().update({ chat: { ...get().prefs.chat, ...patch } });
  },
  saveTheme(theme) {
    const prefs = withTheme(get().prefs, theme);
    savePrefs(prefs);
    set({ prefs });
  },
  deleteTheme(id) {
    const prefs = withoutTheme(get().prefs, id);
    savePrefs(prefs);
    set({ prefs });
  },
  reset(keys) {
    const was = get().prefs;
    const prefs = keys
      ? { ...was, ...pickDefaults(keys) }
      : { ...DEFAULT_PREFS, customThemes: was.customThemes };
    savePrefs(prefs);
    set({ prefs });
  },
  setSystem(systemScheme, systemReducedMotion) {
    set({ systemScheme, systemReducedMotion });
  },
  setAppliedScale(appliedScale) {
    set({ appliedScale });
  },
}));

/** The theme in effect now ("system" resolved against the OS). */
export function activeTheme(s: AppearanceStore = useAppearance.getState()): ThemeId {
  return resolveTheme(s.prefs.theme, s.systemScheme, systemThemes(s.prefs));
}

/** The theme in effect, whoever made it. Stable between changes, so it can be a selector. */
export function activeThemeInfo(s: AppearanceStore = useAppearance.getState()): ThemeInfo {
  return themeOf(activeTheme(s), s.prefs.customThemes);
}

/** The theme in effect as one the user made, or undefined for a built-in. */
export function activeCustomTheme(
  s: AppearanceStore = useAppearance.getState()
): CustomTheme | undefined {
  const id = activeTheme(s);
  return s.prefs.customThemes.find((t) => t.id === id);
}

/** Changes whenever the active theme's colours do, an edit to the same theme included. */
export function themePaintKey(s: AppearanceStore = useAppearance.getState()): string {
  const custom = activeCustomTheme(s);
  return custom ? [custom.id, ...Object.values(custom.colors)].join(",") : activeTheme(s);
}

/** The zoom shortcuts: step Interface size the way its control would. */
export function zoomBy(step: ZoomStep): void {
  const s = useAppearance.getState();
  const uiScale = stepScale(s.prefs.uiScale, step);
  if (uiScale !== s.prefs.uiScale) s.update({ uiScale });
}

/** Whether motion should be reduced now (forced, or the OS asks for it). */
export function isMotionReduced(s: AppearanceStore = useAppearance.getState()): boolean {
  return s.prefs.motion === "reduce" || s.systemReducedMotion;
}

// A hot update would leave subscribers on a stale copy of this state, so reload instead.
import.meta.hot?.accept(() => location.reload());
