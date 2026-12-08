import { useEffect } from "react";
import { useBoardStore } from "@/domains/board/store";
import { binnedWorkspaceIds } from "@/domains/sessions/agentRoster";
import { useSessionsStore } from "@/domains/sessions/store";
import type { AgentAsk, AgentTurn } from "@/ipc/events";
import { askFrom, askFromTool } from "./ask";
import { lightOf } from "./light";
import { loadOpenedAt, saveOpenedAt } from "./prefs";
import { noteHeard, watchQuiet } from "./quietStore";
import { useLiveStore } from "./store";
import type { LiveInfo } from "./types";
import { watchUnread } from "./unreadStore";

// Keeps `useLiveStore` in step with the board store's raw agent signals and the
// hooks' turn events. The board store import is circular by design (it reaches
// `clearAsk` through waitingNotify) — both sides only touch the other inside
// functions, never at module scope.

type BoardSignals = Pick<
  ReturnType<typeof useBoardStore.getState>,
  "runningAgents" | "agentActivity" | "ackedWaiting"
>;

const openedAt = loadOpenedAt();
const FORGET_AFTER_MS = 7 * 24 * 60 * 60 * 1000;

/**
 * An idle TUI repaints (opening a session sends a resize, which redraws it), and
 * any output reads as "working" until the quiet timer flips it back. A light that
 * returns this soon to what it was is a flicker, not a change — it keeps its age.
 */
const FLICKER_MS = 5000;
const settled = new Map<string, { light: LiveInfo["light"]; since: number; left: number }>();

/** When the light now showing really began, looking through a repaint flicker. */
function sinceFor(id: string, prev: LiveInfo | undefined, light: LiveInfo["light"], now: number) {
  const back = settled.get(id);
  if (prev) settled.set(id, { light: prev.light, since: prev.since, left: now });
  if (back && back.light === light && now - back.left < FLICKER_MS) return back.since;
  return now;
}

/** Shells have no agent in them, so no light. */
const isAgent = (id: string) => !id.startsWith("term:");

function recompute(board: BoardSignals) {
  const live = useLiveStore.getState();
  const now = Date.now();
  const next: Record<string, LiveInfo> = {};
  // A session in the recycle bin has no live agents: not in the Inbox, Fleet or alerts.
  const binned = binnedWorkspaceIds(useSessionsStore.getState().sessions);
  let changed = false;
  // Written only when it changed: this runs on every light change.
  let openedChanged = false;
  for (const id of board.runningAgents) {
    if (!isAgent(id) || binned.has(id)) continue;
    const prev = live.info[id];
    const ask = prev?.ask ?? null;
    const light = lightOf({
      running: true,
      activity: board.agentActivity[id],
      ask,
    });
    if (prev && prev.light === light) {
      next[id] = prev;
      continue;
    }
    changed = true;
    if (openedAt[id] === undefined) {
      openedAt[id] = now;
      openedChanged = true;
    }
    next[id] = {
      light,
      openedAt: openedAt[id],
      since: sinceFor(id, prev, light, now),
      ask,
      lastMessage: prev?.lastMessage ?? null,
      update: prev?.update ?? null,
    };
  }
  const gone = Object.keys(live.info).filter((id) => !(id in next));
  if (gone.length > 0) changed = true;
  if (!changed) return;
  live.replace(next);
  // Forget agents seen to stop, so restarting one counts as new — in opened
  // order and in a dragged one. Agents not re-adopted yet after a reload keep
  // their time; one gone for a week is long gone (a running one never expires).
  for (const id of gone) {
    if (id in openedAt) openedChanged = true;
    delete openedAt[id];
    settled.delete(id);
  }
  for (const [id, t] of Object.entries(openedAt)) {
    if (!(id in next) && now - t > FORGET_AFTER_MS) {
      delete openedAt[id];
      openedChanged = true;
    }
  }
  if (openedChanged) saveOpenedAt(openedAt);
  if (gone.length > 0) live.forget(gone);
}

function patchAndRecompute(workspaceId: string, patch: Partial<LiveInfo>) {
  // Recompute first so an event racing the agent's first update has an entry to land on.
  recompute(useBoardStore.getState());
  useLiveStore.getState().patch(workspaceId, patch);
  recompute(useBoardStore.getState());
}

/** An adopted agent's state from before a page reload, ending up as if it never left. */
export function restoreLive(
  workspaceId: string,
  saved: Pick<LiveInfo, "ask" | "lastMessage" | "update" | "since">
): void {
  const { since, ...rest } = saved;
  patchAndRecompute(workspaceId, rest);
  useLiveStore.getState().patch(workspaceId, { since });
}

/** A hook-reported turn: remember what the agent asks for, or what it said. */
export function noteLiveTurn(turn: AgentTurn): void {
  if (!isAgent(turn.workspaceId)) return;
  noteHeard(turn.workspaceId);
  if (turn.event === "needsInput") {
    // The PermissionRequest hook fires first and says far more; the generic
    // Notification that follows mustn't overwrite it.
    if (useLiveStore.getState().info[turn.workspaceId]?.ask) return;
    patchAndRecompute(turn.workspaceId, { ask: askFrom(turn.notificationType, turn.message) });
    return;
  }
  // A turn that ends has had its question answered one way or another.
  const prev = useLiveStore.getState().info[turn.workspaceId];
  patchAndRecompute(turn.workspaceId, {
    ask: null,
    lastMessage: turn.lastMessage ?? prev?.lastMessage ?? null,
  });
}

/** A permission dialog is about to show: what it's for (`claude::permission_ask`). */
export function noteLiveAsk(event: AgentAsk): void {
  if (!isAgent(event.workspaceId)) return;
  noteHeard(event.workspaceId);
  patchAndRecompute(event.workspaceId, { ask: askFromTool(event) });
}

/** An agent told the user how it's getting on (`update_user`). */
export function setLiveUpdate(workspaceId: string, update: string): void {
  patchAndRecompute(workspaceId, { update });
}

/** New work reached the agent, so its last update no longer describes what it's doing. */
export function clearLiveUpdate(workspaceId: string): void {
  if (!useLiveStore.getState().info[workspaceId]?.update) return;
  patchAndRecompute(workspaceId, { update: null });
}

/** The user gave the agent input — whatever it asked has been answered. */
export function clearAsk(workspaceId: string): void {
  if (!useLiveStore.getState().info[workspaceId]?.ask) return;
  patchAndRecompute(workspaceId, { ask: null });
}

/**
 * Mount once (App): derive lights now and whenever the board's signals change,
 * keep "new since you looked" in step with them (`unreadStore.ts`), and watch
 * working agents for going quiet (`quietStore.ts`).
 */
export function useLiveSync(): void {
  useEffect(() => watchUnread(), []);
  useEffect(() => watchQuiet(), []);
  useEffect(() => {
    recompute(useBoardStore.getState());
    return useBoardStore.subscribe((s, prev) => {
      if (
        s.runningAgents === prev.runningAgents &&
        s.agentActivity === prev.agentActivity &&
        s.ackedWaiting === prev.ackedWaiting
      ) {
        return;
      }
      recompute(s);
    });
  }, []);
  // Archiving or restoring a session changes which agents count as live.
  useEffect(
    () =>
      useSessionsStore.subscribe((s, prev) => {
        if (s.sessions !== prev.sessions) recompute(useBoardStore.getState());
      }),
    []
  );
}

// A hot update would leave subscribers on a stale copy of this state, so reload instead.
import.meta.hot?.accept(() => location.reload());
