import { useState } from "react";
import { parseHex } from "../customThemes";

interface ColorInputProps {
  label: string;
  /** `#rrggbb`. */
  value: string;
  onChange: (hex: string) => void;
}

// One colour of a theme: a swatch that opens the system's picker (live as you drag)
// and its hex, typed or pasted. Like the page's other typed values, the hex applies on
// Enter or blur, and Escape puts back the colour in use.
export function ColorInput({ label, value, onChange }: ColorInputProps) {
  const [draft, setDraft] = useState<string | null>(null);
  const isInvalid = draft !== null && parseHex(draft) === null;
  const commit = (typed: string) => {
    const hex = parseHex(typed);
    if (hex && hex !== value) onChange(hex);
    setDraft(null);
  };
  return (
    <div className="te-color">
      <input
        type="color"
        className="te-swatch"
        aria-label={`${label} colour`}
        value={value}
        onChange={(e) => {
          setDraft(null);
          onChange(e.target.value);
        }}
      />
      <span className="te-color-name">{label}</span>
      <input
        type="text"
        className="te-hex"
        aria-label={`${label} hex`}
        aria-invalid={isInvalid || undefined}
        spellCheck={false}
        maxLength={7}
        value={draft ?? value}
        onChange={(e) => setDraft(e.target.value)}
        onBlur={(e) => commit(e.target.value)}
        onKeyDown={(e) => {
          if (e.key === "Enter") commit(e.currentTarget.value);
          if (e.key === "Escape" && draft !== null) {
            // Undoes the typing; the next Escape is the dialog's.
            e.stopPropagation();
            setDraft(null);
          }
        }}
      />
    </div>
  );
}
