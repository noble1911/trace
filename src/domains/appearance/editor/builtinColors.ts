import { COLOR_FIELDS, type ThemeColors } from "../customThemes";
import type { BuiltinThemeId } from "../themes";

/**
 * A built-in theme's colours, to start a new theme from. Read off an element wearing
 * that theme, so the stylesheets stay the only place they're written.
 */
export function builtinColors(id: BuiltinThemeId): ThemeColors {
  const probe = document.createElement("span");
  probe.dataset.theme = id;
  probe.hidden = true;
  document.body.append(probe);
  const style = getComputedStyle(probe);
  const colors = Object.fromEntries(
    COLOR_FIELDS.map((f) => [f.key, style.getPropertyValue(f.cssVar).trim().toLowerCase()])
  ) as ThemeColors;
  probe.remove();
  return colors;
}
