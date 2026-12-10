import { useEffect } from "react";
import { useBoardStore } from "@/domains/board/store";
import { consumeNotificationClick, focusGeometry, onWindowFocused } from "@/ipc/notify";
import { looksLikeBannerClick } from "./bannerClick";
import type { NavId } from "./nav";
import { openWorkspace } from "./openWorkspace";

/** What the app does when its window regains focus. */
export function useFocusRefresh(setNav: (nav: NavId) => void): void {
  const refreshAllPrs = useBoardStore((s) => s.refreshAllPrs);

  // Trace's window coming to the front just after a notification ≈ the user
  // clicked it: open that workspace. The native window's focus, not the page's,
  // so moving between the chat and a Browser tab's page never counts; and only
  // when the pointer says it wasn't a click into the window (`bannerClick.ts`).
  useEffect(
    () =>
      onWindowFocused(() => {
        const target = consumeNotificationClick();
        if (!target) return;
        void focusGeometry().then((g) => {
          if (g && looksLikeBannerClick(g.cursor, g.window, g.displays)) {
            openWorkspace(target, setNav);
          }
        });
      }),
    [setNav]
  );

  useEffect(() => {
    let lastPrRefresh = 0;
    const onFocus = () => {
      // PR statuses change outside the app (agents run gh; merges happen in
      // the browser) — re-check on focus, at most once a minute.
      if (Date.now() - lastPrRefresh >= 60_000) {
        lastPrRefresh = Date.now();
        refreshAllPrs();
      }
    };
    window.addEventListener("focus", onFocus);
    return () => window.removeEventListener("focus", onFocus);
  }, [refreshAllPrs]);
}
