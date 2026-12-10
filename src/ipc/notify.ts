import { availableMonitors, cursorPosition, getCurrentWindow } from "@tauri-apps/api/window";
import {
  isPermissionGranted,
  requestPermission,
  sendNotification,
} from "@tauri-apps/plugin-notification";
import type { Display, Point, Rect } from "@/app/bannerClick";

// Native notifications + Dock badge. Permission is requested lazily on the
// first notification; a denial just makes notify() a silent no-op.

// Desktop notification plugins DON'T deliver click callbacks — the plugin's
// `onAction`/`actionPerformed` event is emitted only on iOS/Android; on macOS
// it just shows the notification and never reports the click. So we approximate
// "the user clicked the notification": trace's window came to the front soon
// after one was shown, and the pointer wasn't on the window (`app/bannerClick.ts`;
// the focus handler is `app/useFocusRefresh.ts`). Only a notification posted
// while trace was behind another app is armed: with trace in front, the user is
// already here, and the alert's toast has Open. Getting this wrong is costly —
// a stray focus used to throw the user onto another agent mid-task — so every
// doubt resolves to staying put. (Note: in `tauri dev` macOS attributes the
// notification to Terminal, so clicking focuses Terminal, not trace — this only
// works in a packaged build.)
let pendingClick: { workspaceId: string; at: number } | null = null;
/** A banner is on screen ~5s; a click on it comes well inside this. */
const CLICK_WINDOW_MS = 10_000;

export async function notify(title: string, body: string, workspaceId?: string): Promise<void> {
  try {
    let granted = await isPermissionGranted();
    if (!granted) granted = (await requestPermission()) === "granted";
    if (!granted) return;
    const inFront = await getCurrentWindow()
      .isFocused()
      .catch(() => true);
    pendingClick = workspaceId && !inFront ? { workspaceId, at: Date.now() } : null;
    sendNotification({ title, body });
  } catch {
    // Notifications are best-effort — never let them break the caller.
  }
}

/**
 * The workspace whose notification the user most likely just clicked, or null.
 * "Likely clicked" = one was shown in the last few seconds while trace was in
 * the background, and its window just came to the front. Consumes the pending
 * target either way, so a later unrelated focus doesn't re-trigger navigation.
 */
export function consumeNotificationClick(): string | null {
  const p = pendingClick;
  pendingClick = null;
  return p && Date.now() - p.at < CLICK_WINDOW_MS ? p.workspaceId : null;
}

/**
 * Where the pointer, trace's window and the displays are, in desktop pixels: what
 * `looksLikeBannerClick` decides from. Null when any can't be read.
 */
export async function focusGeometry(): Promise<{
  cursor: Point;
  window: Rect;
  displays: Display[];
} | null> {
  try {
    const win = getCurrentWindow();
    const [cursor, pos, size, monitors] = await Promise.all([
      cursorPosition(),
      win.outerPosition(),
      win.outerSize(),
      availableMonitors(),
    ]);
    return {
      cursor: { x: cursor.x, y: cursor.y },
      window: { x: pos.x, y: pos.y, width: size.width, height: size.height },
      displays: monitors.map((m) => ({
        rect: { x: m.position.x, y: m.position.y, width: m.size.width, height: m.size.height },
        scale: m.scaleFactor,
      })),
    };
  } catch {
    return null;
  }
}

/** Run `f` each time trace's window comes to the front (not on focus moving within it). */
export function onWindowFocused(f: () => void): () => void {
  let unlisten: (() => void) | null = null;
  let done = false;
  void getCurrentWindow()
    .onFocusChanged(({ payload: focused }) => {
      if (focused) f();
    })
    .then((u) => {
      if (done) u();
      else unlisten = u;
    })
    .catch(() => {});
  return () => {
    done = true;
    unlisten?.();
  };
}

/**
 * What a notification was about has been dealt with, so the next time the app regains
 * focus shouldn't jump to that agent as if the notification had been clicked.
 */
export function forgetNotificationTarget(workspaceId: string): void {
  if (pendingClick?.workspaceId === workspaceId) pendingClick = null;
}

/** Show `count` on the Dock icon; 0 clears it. */
export function setDockBadge(count: number): void {
  void getCurrentWindow()
    .setBadgeCount(count > 0 ? count : undefined)
    .catch(() => {});
}
