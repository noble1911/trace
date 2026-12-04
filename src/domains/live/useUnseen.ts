import { useMemo } from "react";
import { useBoardStore } from "@/domains/board/store";
import { isScheduledRun } from "@/domains/schedules/ids";
import { useSessionsStore } from "@/domains/sessions/store";
import { orderIds } from "./order";
import { useLiveStore } from "./store";
import type { LiveInfo } from "./types";
import { nextForYou, unseenReady } from "./unseen";

// `unseen.ts` wired to the stores: the Inbox's rail dot and bold rows, and ⌘⇧N.

function liveOrder(info: Record<string, LiveInfo>, manual: string[] | null): string[] {
  return orderIds(Object.keys(info), (id) => info[id].openedAt, manual);
}

/** Agents with a finished turn you haven't looked at, in the live lists' order. */
export function useUnseenReady(): readonly string[] {
  const info = useLiveStore((s) => s.info);
  const manual = useLiveStore((s) => s.manualOrder);
  const acked = useBoardStore((s) => s.ackedWaiting);
  return useMemo(
    () => unseenReady(liveOrder(info, manual), info, acked, isScheduledRun),
    [info, manual, acked]
  );
}

/** The same, read once (for a key press or a page's first tab). */
export function unseenReadyNow(): string[] {
  const { info, manualOrder } = useLiveStore.getState();
  const acked = useBoardStore.getState().ackedWaiting;
  return unseenReady(liveOrder(info, manualOrder), info, acked, isScheduledRun);
}

/**
 * Where ⌘⇧N goes: the next agent that needs you after the one open now, else the
 * next with an unseen finished turn, or null when there's neither.
 */
export function nextAgentForYou(): string | null {
  const { info, manualOrder } = useLiveStore.getState();
  const order = liveOrder(info, manualOrder);
  const needs = order.filter((id) => info[id].light === "attention");
  const current =
    useBoardStore.getState().selectedIssueKey ?? useSessionsStore.getState().selectedAgentId;
  return nextForYou(order, needs, unseenReadyNow(), current);
}
