import { Terminal } from "@xterm/xterm";
import { type RefObject, useCallback, useEffect, useRef, useState } from "react";
import "@xterm/xterm/css/xterm.css";
import { minimumContrastFor } from "@/domains/appearance/contrast";
import { resolveTermScheme } from "@/domains/appearance/terminalSchemes";
import { terminalAppearance } from "@/domains/appearance/terminalTheme";
import { isBuiltinThemeId } from "@/domains/appearance/themes";
import type { ScreenSink } from "./screenFeed";
import type { ScreenStep } from "./screenSteps";

/** Lines kept above the screen: the transcript is for reading further back. */
const SCROLLBACK = 2000;

/** The desktop's look in the page's own theme, which here is only ever the document's. */
function look() {
  const shown = document.documentElement.dataset.theme;
  const page = isBuiltinThemeId(shown) ? shown : "charcoal";
  const { theme } = resolveTermScheme("match", page, []);
  return {
    ...terminalAppearance(),
    theme,
    minimumContrastRatio: minimumContrastFor(theme.background),
    scrollback: SCROLLBACK,
    cursorBlink: false,
  };
}

export interface RemoteTerm {
  /** Where it's drawn. */
  hostRef: RefObject<HTMLDivElement | null>;
  termRef: RefObject<Terminal | null>;
  sink: ScreenSink;
  /** What it measures at its own size, in px; 0 until drawn. */
  size: { width: number; height: number };
}

// A terminal that only shows: its computer decides its size, and nothing typed or
// answered here (a program asking what terminal this is) goes back. The one there does
// that already.
export function useRemoteTerm(): RemoteTerm {
  const hostRef = useRef<HTMLDivElement>(null);
  const termRef = useRef<Terminal | null>(null);
  const [size, setSize] = useState({ width: 0, height: 0 });

  useEffect(() => {
    const host = hostRef.current;
    if (!host) return;
    const term = new Terminal({ ...look(), disableStdin: true });
    term.open(host);
    termRef.current = term;
    const drawn = host.querySelector<HTMLElement>(".xterm-screen");
    const measure = () => {
      if (drawn) setSize({ width: drawn.offsetWidth, height: drawn.offsetHeight });
    };
    const ro = new ResizeObserver(measure);
    if (drawn) ro.observe(drawn);
    measure();
    return () => {
      ro.disconnect();
      termRef.current = null;
      term.dispose();
    };
  }, []);

  const sink = useCallback((step: ScreenStep) => {
    const term = termRef.current;
    if (!term) return;
    if (step.do === "write") {
      term.write(Uint8Array.from(atob(step.data), (c) => c.charCodeAt(0)));
      return;
    }
    // Queued behind what's still being drawn, which was painted for the screen as it was.
    term.write("", () => {
      if (step.do !== "size") term.reset();
      if (step.do !== "wipe") term.resize(step.cols, step.rows);
    });
  }, []);

  return { hostRef, termRef, sink, size };
}
