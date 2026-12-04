import { useEffect } from "react";
import { showView, toggleFrontView } from "@/components/useSidePanel";
import { zoomBy } from "@/domains/appearance/store";
import { useIssuesStore } from "@/domains/issues/store";
import { nextAgentForYou } from "@/domains/live/useUnseen";
import { isNextAgentKey, isOrchestratorKey, zoomKey } from "@/platform/shortcuts";
import { landingNav, type NavId } from "./nav";
import { openWorkspace } from "./openWorkspace";

/**
 * App-wide shortcuts: ⌘J orchestrator, ⌘⇧N jump to the next agent needing you (or,
 * with none, one that finished a turn you haven't seen), ⌘= / ⌘− / ⌘0 zoom.
 */
export function useGlobalKeys(setNav: (nav: NavId) => void): void {
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (isOrchestratorKey(e)) {
        e.preventDefault();
        // The orchestrator lives in the right-edge panel of whatever's in front;
        // a page without one (Inbox, Fleet, …) hands over to a board's, or to Sessions'
        // when no tracker is connected.
        if (!toggleFrontView("orchestrator")) {
          const page = landingNav(useIssuesStore.getState().sessions);
          showView(page === "sessions" ? "sessions" : "board", "orchestrator");
          setNav(page);
        }
      } else if (isNextAgentKey(e)) {
        e.preventDefault();
        const next = nextAgentForYou();
        if (next) openWorkspace(next, setNav);
      } else {
        const zoom = zoomKey(e);
        if (zoom) {
          e.preventDefault();
          zoomBy(zoom);
        }
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [setNav]);
}
