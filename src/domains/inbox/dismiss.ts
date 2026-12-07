import { dismissAsk } from "@/domains/board/waitingNotify";
import { useLiveStore } from "@/domains/live/store";

// The Inbox's Dismiss (its ×, E, Dismiss all). From Needs you, the ask is waved away
// and the agent moves to Ready (`dismissAsk`: it doesn't answer anything). From
// Ready, it also leaves Ready until it next finishes a turn (`live/dismissed.ts`).
// Either way it counts as seen: its alert toast goes, and its row isn't bold.

/** Dismiss these agents, each from the tab it's in. */
export function dismissFromInbox(ids: readonly string[]): void {
  const { info, dismissReady } = useLiveStore.getState();
  const ready = ids.filter((id) => info[id]?.light === "ready");
  for (const id of ids) dismissAsk(id);
  dismissReady(ready);
}
