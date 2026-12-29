// Whether someone is at this computer, so a phone isn't told about an agent they're
// looking at. Focus alone can't say: trace often stays in front of an empty chair.

const AT_DESK_FOR_MS = 60_000;

let lastTouch = 0;

/** Whether the last key or pointer move in trace was recent enough. */
export function isAtDesk(now: number, touched: number): boolean {
  return touched > 0 && now - touched < AT_DESK_FOR_MS;
}

/** Whether they're here, watching trace itself. */
export function isSomeoneHere(): boolean {
  return document.hasFocus() && isAtDesk(Date.now(), lastTouch);
}

/** Note every key and pointer move in trace. Returns the undo. */
export function watchDesk(): () => void {
  const touch = () => {
    lastTouch = Date.now();
  };
  const events = ["pointermove", "pointerdown", "keydown", "wheel"] as const;
  for (const e of events) window.addEventListener(e, touch, { passive: true, capture: true });
  return () => {
    for (const e of events) window.removeEventListener(e, touch, { capture: true });
  };
}
