import type { MobileScreenEvent } from "@/ipc/mobile";

// What a terminal on the phone does with each thing its computer sends. Pure, so the
// awkward parts (a restart, a second replay) are tested without a terminal.

export type ScreenStep =
  /** Start on a blank screen of this size. */
  | { do: "clear"; cols: number; rows: number }
  | { do: "size"; cols: number; rows: number }
  /** Blank, the size it is. */
  | { do: "wipe" }
  /** Base64. */
  | { do: "write"; data: string };

/** `last` is the highest `seq` drawn; 0 on a blank screen. */
export function screenSteps(
  last: number,
  event: MobileScreenEvent
): { last: number; steps: ScreenStep[] } {
  switch (event.type) {
    case "attached": {
      // The screen is always asked for from the start (`screenFeed`), so this is all of it.
      const { cols, rows } = event;
      return { last: 0, steps: [{ do: "clear", cols, rows }] };
    }
    case "screen": {
      const { cols, rows } = event;
      if (event.fresh) return { last: 0, steps: [{ do: "clear", cols, rows }] };
      return { last, steps: [{ do: "size", cols, rows }] };
    }
    case "output": {
      const write: ScreenStep = { do: "write", data: event.data };
      // Counting from the start again: a new run, from a trace that doesn't say so.
      const isNewRun = event.seq <= last;
      return { last: event.seq, steps: isNewRun ? [{ do: "wipe" }, write] : [write] };
    }
  }
}

/** The largest a terminal is drawn, against its own size. */
const MAX_ZOOM = 2;

/** The scale that shows a terminal's whole width. */
export function fitZoom(paneWidth: number, width: number): number {
  return paneWidth > 0 && width > 0 ? Math.min(1, paneWidth / width) : 1;
}

/**
 * The scale a terminal opens at: as tall as the pane, so it can be read, with the rest of
 * its width a swipe away. The whole width if that's already larger.
 */
export function openZoom(paneHeight: number, height: number, fit: number): number {
  return paneHeight > 0 && height > 0 ? Math.max(fit, Math.min(1, paneHeight / height)) : fit;
}

/** `zoom` kept between the whole width and the largest. */
export function keepZoom(zoom: number, fit: number): number {
  return Math.min(MAX_ZOOM, Math.max(fit, zoom));
}
