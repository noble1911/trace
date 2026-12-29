import { useState } from "react";

/** How a terminal agent is shown: what was said, or its live screen. */
export type TerminalView = "transcript" | "screen";

const VIEW = "trace.terminalView";

/** The view last picked, for every terminal agent. */
export function useTerminalView(): [TerminalView, (view: TerminalView) => void] {
  const [view, setView] = useState<TerminalView>(() =>
    localStorage.getItem(VIEW) === "screen" ? "screen" : "transcript"
  );
  const pick = (next: TerminalView) => {
    localStorage.setItem(VIEW, next);
    setView(next);
  };
  return [view, pick];
}
