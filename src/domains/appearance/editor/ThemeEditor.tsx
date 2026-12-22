import { useState } from "react";
import { createPortal } from "react-dom";
import { I } from "@/components/Icon";
import { ConfirmPrompt, InlineConfirm } from "@/components/InlineConfirm";
import { Modal } from "@/components/Modal";
import {
  COLOR_GROUPS,
  type CustomTheme,
  contrastWarnings,
  freeName,
  MAX_THEME_NAME,
  makeTheme,
  type ThemeColors,
} from "../customThemes";
import { activeTheme, useAppearance } from "../store";
import { isBuiltinThemeId, THEMES, type ThemeId } from "../themes";
import { builtinColors } from "./builtinColors";
import { ColorInput } from "./ColorInput";
import { ThemeSample } from "./ThemeSample";

interface ThemeEditorProps {
  /** The theme to change; leave out to make one. */
  theme?: CustomTheme;
  onClose: () => void;
}

type Draft = Pick<CustomTheme, "label" | "base" | "colors">;

/** A theme's colours and the built-in under it, to start another from. */
function startFrom(id: ThemeId, customs: readonly CustomTheme[]): Omit<Draft, "label"> {
  const custom = customs.find((t) => t.id === id);
  if (custom) return { base: custom.base, colors: custom.colors };
  const base = isBuiltinThemeId(id) ? id : "dark";
  return { base, colors: builtinColors(base) };
}

// Settings → Appearance → Add theme, and the pencil on a theme you made: its name and
// colours beside a live sample. Nothing changes in the app until Save. A new one starts
// as a copy of the theme on screen, so it's a matter of changing what you want changed.
export function ThemeEditor({ theme, onClose }: ThemeEditorProps) {
  const customs = useAppearance((s) => s.prefs.customThemes);
  const saveTheme = useAppearance((s) => s.saveTheme);
  const deleteTheme = useAppearance((s) => s.deleteTheme);
  const [from, setFrom] = useState<ThemeId>(() => activeTheme());
  const [initial] = useState<Draft>(
    () =>
      theme ?? {
        label: freeName(
          "My theme",
          customs.map((t) => t.label)
        ),
        ...startFrom(from, customs),
      }
  );
  const [draft, setDraft] = useState(initial);
  const [discarding, setDiscarding] = useState(false);
  const name = draft.label.trim();
  const warnings = contrastWarnings(draft.colors);

  const setColor = (patch: Partial<ThemeColors>) =>
    setDraft((d) => ({ ...d, colors: { ...d.colors, ...patch } }));
  const save = () => {
    const id = theme?.id ?? (`custom-${crypto.randomUUID()}` as const);
    saveTheme(makeTheme(id, name, draft.base, draft.colors));
    onClose();
  };
  // Escape, the × and a click outside ask first: closing the system's colour picker
  // is a click outside too, and shouldn't take the colours with it.
  const dismiss = () => (draft === initial ? onClose() : setDiscarding(true));

  const footer = discarding ? (
    <ConfirmPrompt
      message={theme ? "Discard your changes?" : "Discard this theme?"}
      confirmLabel="Discard"
      onCancel={() => setDiscarding(false)}
      onConfirm={onClose}
    />
  ) : (
    <>
      {theme && (
        <span className="te-delete">
          <InlineConfirm
            label="Delete"
            message={`Delete ${theme.label}?`}
            confirmLabel="Delete"
            onConfirm={() => {
              deleteTheme(theme.id);
              onClose();
            }}
          />
        </span>
      )}
      <button type="button" className="btn" onClick={onClose}>
        Cancel
      </button>
      <button type="button" className="btn primary" disabled={!name} onClick={save}>
        {theme ? "Save" : "Add theme"}
      </button>
    </>
  );

  return createPortal(
    <Modal
      title={theme ? "Edit theme" : "Add theme"}
      className="te-modal"
      onClose={dismiss}
      footer={footer}
    >
      <div className="te-form">
        <div className="te-top">
          <div className="field">
            <label htmlFor="te-name">Name</label>
            <input
              id="te-name"
              type="text"
              maxLength={MAX_THEME_NAME}
              value={draft.label}
              onChange={(e) => {
                const label = e.target.value;
                setDraft((d) => ({ ...d, label }));
              }}
            />
          </div>
          {!theme && (
            <div className="field">
              <label htmlFor="te-from">Start from</label>
              <select
                id="te-from"
                value={from}
                onChange={(e) => {
                  const id = e.target.value as ThemeId;
                  setFrom(id);
                  setDraft((d) => ({ ...d, ...startFrom(id, customs) }));
                }}
              >
                {[...THEMES, ...customs].map((t) => (
                  <option key={t.id} value={t.id}>
                    {t.label}
                  </option>
                ))}
              </select>
            </div>
          )}
        </div>
        <div className="te-groups">
          {COLOR_GROUPS.map((group) => (
            <fieldset key={group.title} className="te-group">
              <legend>{group.title}</legend>
              {group.fields.map((f) => (
                <ColorInput
                  key={f.key}
                  label={f.label}
                  value={draft.colors[f.key]}
                  onChange={(hex) => setColor({ [f.key]: hex })}
                />
              ))}
            </fieldset>
          ))}
          <Readability warnings={warnings} />
        </div>
      </div>
      <ThemeSample base={draft.base} colors={draft.colors} />
    </Modal>,
    document.body
  );
}

/** Whether the text can be read on the surfaces: advice, never a block on saving. */
function Readability({ warnings }: { warnings: string[] }) {
  return (
    <div className="te-read" aria-live="polite">
      <div className="te-read-title">Readability</div>
      {warnings.length === 0 ? (
        <div className="te-read-line">
          <I.Check size={12} /> Text is easy to read on every surface.
        </div>
      ) : (
        warnings.map((w) => (
          <div key={w} className="te-read-line">
            <I.Alert size={12} /> {w}
          </div>
        ))
      )}
    </div>
  );
}
