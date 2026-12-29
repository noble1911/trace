import type { Terminal } from "@xterm/xterm";
import { type RefObject, useEffect, useLayoutEffect, useRef, useState } from "react";
import { fitZoom, keepZoom, openZoom } from "./screenSteps";

// Reading a computer's terminal with a finger. It opens as tall as the space for
// it and scrolls both ways like any page; a pinch takes it from its whole width up. A drag that has nowhere left
// to scroll goes through the terminal's own lines instead, which are never in the page.

interface Pinch {
  /** Between the fingers at the start, in px. */
  gap: number;
  zoom: number;
}

/** What was between the fingers, in the terminal's own px, and where they are on the pane. */
interface Focus {
  x: number;
  y: number;
  paneX: number;
  paneY: number;
}

interface Drag {
  y: number;
  /** It moves the terminal's lines; null until the first move says which way it goes. */
  isLines: boolean | null;
  x: number;
}

const gapOf = ([a, b]: TouchList) => Math.hypot(a.clientX - b.clientX, a.clientY - b.clientY);

/** Whether the terminal has lines further that way: `down` is a finger going down. */
function hasLines(term: Terminal, isDown: boolean): boolean {
  const { viewportY, baseY } = term.buffer.active;
  return isDown ? viewportY > 0 : viewportY < baseY;
}

export function usePanZoom(
  termRef: RefObject<Terminal | null>,
  size: { width: number; height: number }
): { paneRef: RefObject<HTMLDivElement | null>; zoom: number } {
  const paneRef = useRef<HTMLDivElement>(null);
  /** The tallest it's been: the keyboard opening mustn't shrink what's being read. */
  const [pane, setPane] = useState({ width: 0, height: 0 });
  /** Null until it's pinched. */
  const [picked, setPicked] = useState<number | null>(null);
  const fit = fitZoom(pane.width, size.width);
  const zoom = keepZoom(picked ?? openZoom(pane.height, size.height, fit), fit);
  const now = useRef({ zoom, fit, height: size.height });
  now.current = { zoom, fit, height: size.height };
  const focus = useRef<Focus | null>(null);

  // The newest lines are the lowest: kept in view as the keyboard comes and goes.
  useEffect(() => {
    const pane = paneRef.current;
    if (!pane) return;
    const ro = new ResizeObserver(() => {
      const { clientWidth: width, clientHeight: height } = pane;
      // Turned on its side it's another pane: measured afresh.
      setPane((p) => ({ width, height: p.width === width ? Math.max(p.height, height) : height }));
      pane.scrollTop = pane.scrollHeight;
    });
    ro.observe(pane);
    return () => ro.disconnect();
  }, []);

  // The same once its size is known, and when the computer changes it.
  // biome-ignore lint/correctness/useExhaustiveDependencies: scrolled whenever the size changes
  useLayoutEffect(() => {
    const pane = paneRef.current;
    if (pane) pane.scrollTop = pane.scrollHeight;
  }, [size.width, size.height]);

  // What's under the fingers stays under them.
  useLayoutEffect(() => {
    const pane = paneRef.current;
    const held = focus.current;
    if (!pane || !held) return;
    pane.scrollLeft = held.x * zoom - held.paneX;
    pane.scrollTop = held.y * zoom - held.paneY;
  }, [zoom]);

  useEffect(() => {
    const pane = paneRef.current;
    if (!pane) return;
    let pinch: Pinch | null = null;
    let drag: Drag | null = null;

    const start = (e: TouchEvent) => {
      drag = null;
      if (e.touches.length === 2) {
        const { zoom } = now.current;
        const box = pane.getBoundingClientRect();
        const paneX = (e.touches[0].clientX + e.touches[1].clientX) / 2 - box.left;
        const paneY = (e.touches[0].clientY + e.touches[1].clientY) / 2 - box.top;
        pinch = { gap: gapOf(e.touches), zoom };
        focus.current = {
          x: (pane.scrollLeft + paneX) / zoom,
          y: (pane.scrollTop + paneY) / zoom,
          paneX,
          paneY,
        };
      } else if (e.touches.length === 1) {
        drag = { x: e.touches[0].clientX, y: e.touches[0].clientY, isLines: null };
      }
    };

    const move = (e: TouchEvent) => {
      if (pinch && e.touches.length === 2) {
        e.preventDefault();
        setPicked(keepZoom((pinch.zoom * gapOf(e.touches)) / pinch.gap, now.current.fit));
        return;
      }
      const term = termRef.current;
      if (!drag || !term || e.touches.length !== 1) return;
      const { clientX, clientY } = e.touches[0];
      const dy = clientY - drag.y;
      if (drag.isLines === null) {
        // Decided once, at the first move: after it the browser is scrolling the page.
        const isUpright = Math.abs(dy) > Math.abs(clientX - drag.x);
        const isAtTop = pane.scrollTop <= 0;
        drag.isLines = isUpright && hasLines(term, dy > 0) && (dy < 0 || isAtTop);
      }
      if (!drag.isLines) return;
      e.preventDefault();
      const line = (now.current.height / term.rows) * now.current.zoom;
      const lines = line > 0 ? Math.trunc(dy / line) : 0;
      if (lines === 0) return;
      term.scrollLines(-lines);
      drag.y += lines * line;
    };

    const end = (e: TouchEvent) => {
      if (e.touches.length < 2) {
        pinch = null;
        focus.current = null;
      }
      drag = null;
    };

    // Not passive: a pinch or a drag through the lines is taken from the browser.
    pane.addEventListener("touchstart", start, { passive: true });
    pane.addEventListener("touchmove", move, { passive: false });
    pane.addEventListener("touchend", end);
    pane.addEventListener("touchcancel", end);
    return () => {
      pane.removeEventListener("touchstart", start);
      pane.removeEventListener("touchmove", move);
      pane.removeEventListener("touchend", end);
      pane.removeEventListener("touchcancel", end);
    };
  }, [termRef]);

  return { paneRef, zoom };
}
