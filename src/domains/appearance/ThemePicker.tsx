import { type CSSProperties, useState } from "react";
import { I } from "@/components/Icon";
import { IconButton } from "@/components/IconButton";
import { type CustomTheme, cssTheme, themeVars } from "./customThemes";
import { ThemeEditor } from "./editor/ThemeEditor";
import { useAppearance } from "./store";
import { ACCENTS, isBuiltinThemeId, THEMES, type ThemeChoice, type ThemeId } from "./themes";

// The theme cards and accent swatches. Each card's preview carries its own
// data-theme, so it is drawn with that theme's real tokens, not a screenshot
// or a copied palette — a token change shows up here for free. Themes the user
// made follow the built-in ones, each with a pencil that opens the editor.

function Preview({ theme }: { theme: ThemeId }) {
  const custom = useAppearance((s) => s.prefs.customThemes.find((t) => t.id === theme));
  const base = custom ? cssTheme(custom) : isBuiltinThemeId(theme) ? theme : "dark";
  return (
    <span className="ap-pv" data-theme={base} style={custom && themeVars(custom.colors)}>
      <span className="ap-pv-rail" />
      <span className="ap-pv-main">
        <span className="ap-pv-card">
          <i className="ap-pv-dot needs" />
          <b />
        </span>
        <span className="ap-pv-card">
          <i className="ap-pv-dot ready" />
          <b className="short" />
        </span>
        <span className="ap-pv-accent" />
      </span>
    </span>
  );
}

interface CardProps {
  id: ThemeChoice;
  label: string;
  blurb: string;
}

const CHOICES: CardProps[] = [
  { id: "system", label: "System", blurb: "Follows the OS, with your light and dark picks." },
  ...THEMES,
];

function ThemeCard({ id, label, blurb }: CardProps) {
  const isOn = useAppearance((s) => s.prefs.theme === id);
  const update = useAppearance((s) => s.update);
  return (
    <button
      type="button"
      aria-pressed={isOn}
      className={`ap-theme${isOn ? " on" : ""}`}
      onClick={() => update({ theme: id })}
    >
      <span className="ap-theme-pic" aria-hidden="true">
        {id === "system" ? <SystemPreview /> : <Preview theme={id} />}
      </span>
      <span className="ap-theme-name">{label}</span>
      <span className="ap-theme-blurb">{blurb}</span>
    </button>
  );
}

export function ThemePicker() {
  const customs = useAppearance((s) => s.prefs.customThemes);
  const [editing, setEditing] = useState<CustomTheme | null>(null);
  return (
    <fieldset className="ap-themes" aria-label="Theme">
      {CHOICES.map((c) => (
        <ThemeCard key={c.id} {...c} />
      ))}
      {customs.map((t) => (
        <div key={t.id} className="ap-theme-own">
          <ThemeCard id={t.id} label={t.label} blurb={`Yours, ${t.scheme}.`} />
          <IconButton
            size="xs"
            className="ghost ap-theme-edit"
            label={`Edit ${t.label}`}
            onClick={() => setEditing(t)}
          >
            <I.Pencil size={12} />
          </IconButton>
        </div>
      ))}
      {editing && <ThemeEditor theme={editing} onClose={() => setEditing(null)} />}
    </fieldset>
  );
}

/** Opens the editor on a new theme. */
export function AddThemeButton() {
  const [open, setOpen] = useState(false);
  return (
    <>
      <button type="button" className="btn" onClick={() => setOpen(true)}>
        <I.Plus size={14} /> Add theme…
      </button>
      {open && <ThemeEditor onClose={() => setOpen(false)} />}
    </>
  );
}

/** System's card: its light pick beside its dark pick. */
function SystemPreview() {
  const light = useAppearance((s) => s.prefs.lightTheme);
  const dark = useAppearance((s) => s.prefs.darkTheme);
  return (
    <span className="ap-pv-split">
      <Preview theme={dark} />
      <Preview theme={light} />
    </span>
  );
}

export function AccentPicker() {
  const accent = useAppearance((s) => s.prefs.accent);
  const update = useAppearance((s) => s.update);
  return (
    <fieldset className="ap-swatches" aria-label="Accent colour">
      {ACCENTS.map((a) => (
        <button
          key={a.id}
          type="button"
          aria-pressed={accent === a.id}
          aria-label={a.label}
          title={a.label}
          className={`ap-swatch${accent === a.id ? " on" : ""}`}
          // The hue is data; lightness and chroma come from the theme (--accent-l/-c).
          style={{ "--swatch-h": a.hue, "--swatch-sat": a.sat } as CSSProperties}
          onClick={() => update({ accent: a.id })}
        />
      ))}
    </fieldset>
  );
}
