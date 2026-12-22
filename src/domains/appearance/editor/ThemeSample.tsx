import { I } from "@/components/Icon";
import { cssTheme, schemeOfColors, type ThemeColors, themeVars } from "../customThemes";
import { AppWindow } from "../previews/AppPreview";
import { PreviewFrame } from "../previews/PreviewFrame";
import type { BuiltinThemeId } from "../themes";

interface ThemeSampleProps {
  base: BuiltinThemeId;
  colors: ThemeColors;
}

// The theme being edited, on a miniature trace window and a scrap of chat with a menu
// open, which between them use every colour in the editor.
export function ThemeSample({ base, colors }: ThemeSampleProps) {
  const theme = cssTheme({ base, scheme: schemeOfColors(colors) });
  const style = themeVars(colors);
  return (
    <div className="te-sample" aria-hidden="true">
      <PreviewFrame kind="theme" theme={theme} style={style}>
        <AppWindow />
      </PreviewFrame>
      <PreviewFrame kind="sample" theme={theme} style={style}>
        <div className="te-chat">
          <div className="tx-prompt">
            <div className="tx-bubble">Make the header calmer</div>
          </div>
          <div className="te-body">The lines are gone, so it reads as one band.</div>
          <div className="te-meta">Worked 48s · 12.4k in</div>
          <div className="te-menu">
            <span className="on">
              <I.Copy size={12} /> Copy message
            </span>
            <span>
              <I.Pencil size={12} /> Edit in composer
            </span>
            <span className="off">
              <I.External size={12} /> Open file
            </span>
          </div>
        </div>
      </PreviewFrame>
    </div>
  );
}
