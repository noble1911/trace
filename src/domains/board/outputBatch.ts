import { useBoardStore } from "./store";

// `pty-output` chunks, gathered and applied together. The backend sends one event
// per read of the PTY, so a redrawing TUI arrives as many small chunks, and each
// one used to be a store update that copied its buffer, woke every board
// subscriber and re-armed two timers. Gathered for about a frame, every agent's
// chunks land in one update.

/** About one frame: the terminal draws no faster than this anyway. */
const GATHER_MS = 16;

const pending = new Map<string, { seq: number; data: string }[]>();
let timer: ReturnType<typeof setTimeout> | null = null;

/** Queue a chunk for `workspaceId`, to land with the rest within `GATHER_MS`. */
export function queueOutput(workspaceId: string, data: string, seq: number): void {
  const list = pending.get(workspaceId);
  if (list) list.push({ seq, data });
  else pending.set(workspaceId, [{ seq, data }]);
  timer ??= setTimeout(flushOutput, GATHER_MS);
}

/** Apply everything queued now: on the timer, or before an event that must follow it. */
export function flushOutput(): void {
  if (timer !== null) clearTimeout(timer);
  timer = null;
  if (pending.size === 0) return;
  const batch = new Map(pending);
  pending.clear();
  useBoardStore.getState().appendOutputBatch(batch);
}

/** Forget what's queued for `workspaceId`: its buffer is being cleared for a new run. */
export function dropQueuedOutput(workspaceId: string): void {
  pending.delete(workspaceId);
}
