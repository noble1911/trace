import { create } from "zustand";
import { withDismissed } from "./dismissed";
import { moveId, nudgeId } from "./order";
import { loadDismissed, loadManualOrder, saveDismissed, saveManualOrder } from "./prefs";
import type { AgentLight, LiveInfo } from "./types";

// Live state for every running agent (not shells), keyed by workspace id. The
// board store owns the raw signals (running set, activity, acknowledgements);
// `sync.ts` derives this from them plus the hooks' asks, so every surface reads
// one light per agent instead of re-deriving it.

interface LiveStore {
  info: Record<string, LiveInfo>;
  /** The user's dragged order; `null` = opened order. */
  manualOrder: string[] | null;
  /** Ready agents dismissed from the Inbox, by the `since` of that Ready (`dismissed.ts`). */
  dismissed: Record<string, number>;
  /** Take these Ready agents out of the Inbox's Ready tab until their next turn. */
  dismissReady: (ids: readonly string[]) => void;
  /** Replace the whole map — `sync.ts` only. */
  replace: (info: Record<string, LiveInfo>) => void;
  /** Patch one agent's entry — `sync.ts` only. */
  patch: (workspaceId: string, patch: Partial<LiveInfo>) => void;
  /** Drag `id` to just before `before` (null = the end), given the order on screen. */
  move: (shown: string[], id: string, before: string | null) => void;
  /** Keyboard reorder: one place up or down. */
  nudge: (shown: string[], id: string, by: -1 | 1) => void;
  /** Back to opened order. */
  resetOrder: () => void;
  /** Drop stopped agents from the dragged order — `sync.ts` only. */
  forget: (ids: string[]) => void;
}

const sameOrder = (a: string[], b: string[]) =>
  a.length === b.length && a.every((x, i) => x === b[i]);

export const useLiveStore = create<LiveStore>((set) => ({
  info: {},
  manualOrder: loadManualOrder(),
  dismissed: loadDismissed(),
  dismissReady(ids) {
    set((s) => {
      const dismissed = withDismissed(s.dismissed, ids, s.info);
      saveDismissed(dismissed);
      return { dismissed };
    });
  },
  replace(info) {
    set({ info });
  },
  patch(workspaceId, patch) {
    set((s) => {
      const prev = s.info[workspaceId];
      if (!prev) return {};
      // Unchanged stays the same object, so nothing subscribed to `info` wakes.
      const keys = Object.keys(patch) as (keyof LiveInfo)[];
      if (keys.every((k) => prev[k] === patch[k])) return {};
      return { info: { ...s.info, [workspaceId]: { ...prev, ...patch } } };
    });
  },
  move(shown, id, before) {
    // A drop back where it started isn't a reorder — don't pin opened order.
    const order = moveId(shown, id, before);
    if (sameOrder(order, shown)) return;
    saveManualOrder(order);
    set({ manualOrder: order });
  },
  nudge(shown, id, by) {
    const order = nudgeId(shown, id, by);
    if (sameOrder(order, shown)) return;
    saveManualOrder(order);
    set({ manualOrder: order });
  },
  forget(ids) {
    set((s) => {
      if (!s.manualOrder?.some((id) => ids.includes(id))) return {};
      const manualOrder = s.manualOrder.filter((id) => !ids.includes(id));
      saveManualOrder(manualOrder);
      return { manualOrder };
    });
  },
  resetOrder() {
    saveManualOrder(null);
    set({ manualOrder: null });
  },
}));

/** How many agents need you: a number, so a selector on it only wakes when it changes. */
export function attentionCount(info: Record<string, LiveInfo>): number {
  let n = 0;
  for (const i of Object.values(info)) if (i.light === "attention") n++;
  return n;
}

/** One agent's light — `stopped` when trace isn't running it. */
export function useAgentLight(workspaceId: string) {
  return useLiveStore((s) => s.info[workspaceId]?.light ?? "stopped");
}

/** Every live agent's light, keyed by workspace id. */
export function lightsOf(info: Record<string, LiveInfo>): Record<string, AgentLight> {
  return Object.fromEntries(Object.entries(info).map(([id, i]) => [id, i.light]));
}

/** The current lights, outside React (context builders, commands). */
export function liveLights(): Record<string, AgentLight> {
  return lightsOf(useLiveStore.getState().info);
}

// A hot update would leave subscribers on a stale copy of this state, so reload instead.
import.meta.hot?.accept(() => location.reload());
