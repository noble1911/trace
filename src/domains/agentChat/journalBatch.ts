import { useAgentChatStore } from "./store";
import type { JournalRow } from "./types";

// `agent-journal` events, gathered and applied together. A streaming answer sends
// its row up to 20 times a second, per agent; applied one by one, every event was a
// store update that woke every chat subscriber. Gathered for one short interval,
// all agents' rows land in one update, each row at its latest revision.

/** How long rows wait to be applied together: about the backend's own pacing (50ms). */
const GATHER_MS = 40;

const pending = new Map<string, JournalRow[]>();
let timer: ReturnType<typeof setTimeout> | null = null;

/** Queue `rows` for `workspaceId`, to land with the rest within `GATHER_MS`. */
export function queueRows(workspaceId: string, rows: readonly JournalRow[]): void {
  const list = pending.get(workspaceId);
  if (list) list.push(...rows);
  else pending.set(workspaceId, [...rows]);
  timer ??= setTimeout(flushRows, GATHER_MS);
}

/** Apply everything queued now: on the timer, or before something that must follow it. */
export function flushRows(): void {
  if (timer !== null) clearTimeout(timer);
  timer = null;
  if (pending.size === 0) return;
  const batch = new Map(pending);
  pending.clear();
  useAgentChatStore.getState().applyBatch(batch);
}
