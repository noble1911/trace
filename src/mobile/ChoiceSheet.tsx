import { useId } from "react";
import { I } from "@/components/Icon";

export interface Choice {
  id: string;
  label: string;
  /** A second, quieter line. */
  detail?: string;
}

interface ChoiceSheetProps {
  title: string;
  choices: readonly Choice[];
  /** The one it is now, which picking again changes nothing. */
  current?: string;
  disabled?: boolean;
  onPick: (id: string) => void;
  onCancel: () => void;
}

/** Pick one, at the foot of the screen where a thumb is: a menu's place on a phone. */
export function ChoiceSheet({
  title,
  choices,
  current,
  disabled,
  onPick,
  onCancel,
}: ChoiceSheetProps) {
  const id = useId();
  return (
    <div className="mo-sheet-back">
      {/* Outside it cancels too; Cancel below is the way for a keyboard or a screen reader. */}
      <button
        type="button"
        className="mo-sheet-out"
        aria-hidden="true"
        tabIndex={-1}
        onClick={onCancel}
      />
      <section
        className="mo-sheet"
        role="dialog"
        aria-modal="true"
        aria-labelledby={id}
        onKeyDown={(e) => e.key === "Escape" && onCancel()}
      >
        <h2 id={id} className="mo-sheet-title">
          {title}
        </h2>
        <div className="mo-sheet-list">
          {choices.map((c) => (
            <button
              key={c.id}
              type="button"
              className="mo-choice"
              aria-current={c.id === current || undefined}
              disabled={disabled}
              onClick={() => (c.id === current ? onCancel() : onPick(c.id))}
            >
              <span className="mo-grow">
                {c.label}
                {c.detail && <span className="mo-meta mo-block">{c.detail}</span>}
              </span>
              {c.id === current && <I.Check size={16} />}
            </button>
          ))}
        </div>
        {/* Nearest the thumb, so a second tap on what opened this picks nothing. */}
        <button type="button" className="btn mo-wide" onClick={onCancel}>
          Cancel
        </button>
      </section>
    </div>
  );
}
