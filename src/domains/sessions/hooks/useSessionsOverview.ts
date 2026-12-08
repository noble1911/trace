import { useEffect } from "react";
import { create } from "zustand";
import { type SessionOverview, sessionsOverview } from "@/ipc/workspace";

/** Re-read branches + PRs this often while anything shows them… */
const REFRESH_MS = 60_000;
/** …and on window focus, unless the last read is this recent. */
const FOCUS_COOLDOWN_MS = 15_000;

// One poller for every view that shows sessions' branches and PRs (the Sessions
// list, Fleet, the orchestrator, the Inbox's detail). Each used to poll on its own
// timer and on every focus, and each poll is a `gh pr list` per repo, so the same
// question went to GitHub several times a minute. Views register the ids they
// show; one timer reads them all, new ids are read at once, and a read already in
// flight is shared. Module-level, so returning to a page shows the last answer at
// once (no pop-in), then refreshes behind it.

const useOverviewStore = create<{ rows: Record<string, SessionOverview> }>(() => ({ rows: {} }));

/** How many mounted views want each id. */
const wanted = new Map<string, number>();
let timer: number | null = null;
let full: Promise<void> | null = null;
let lastFull = 0;

function read(ids: string[]): Promise<void> {
  return sessionsOverview(ids)
    .then((list) => {
      if (list.length === 0) return;
      const rows = { ...useOverviewStore.getState().rows };
      for (const r of list) rows[r.id] = r;
      useOverviewStore.setState({ rows });
    })
    .catch(() => {
      // Best-effort decoration — rows render fine without it.
    });
}

/** Every wanted id, once at a time: a second ask while one runs shares it. */
function refreshAll(): Promise<void> {
  if (full) return full;
  if (wanted.size === 0 || document.visibilityState !== "visible") return Promise.resolve();
  lastFull = Date.now();
  full = read([...wanted.keys()]).finally(() => {
    full = null;
  });
  return full;
}

const onFocus = () => {
  if (Date.now() - lastFull >= FOCUS_COOLDOWN_MS) void refreshAll();
};

function register(ids: string[]): void {
  const fresh = ids.filter((id) => !wanted.has(id));
  for (const id of ids) wanted.set(id, (wanted.get(id) ?? 0) + 1);
  if (timer === null) {
    timer = window.setInterval(() => void refreshAll(), REFRESH_MS);
    window.addEventListener("focus", onFocus);
  }
  // Ids nobody showed yet are read now; the rest wait for the timer.
  const unread = fresh.filter((id) => !(id in useOverviewStore.getState().rows));
  if (unread.length > 0) void read(unread);
}

function unregister(ids: string[]): void {
  for (const id of ids) {
    const n = (wanted.get(id) ?? 1) - 1;
    if (n > 0) wanted.set(id, n);
    else wanted.delete(id);
  }
  if (wanted.size === 0 && timer !== null) {
    window.clearInterval(timer);
    timer = null;
    window.removeEventListener("focus", onFocus);
  }
}

/** The last answer for every session asked about so far (the orchestrator's snapshot reads it). */
export function cachedSessionsOverview(): Record<string, SessionOverview> {
  return useOverviewStore.getState().rows;
}

/**
 * Branch + PR per session, for as long as the calling view is mounted: refreshed
 * every minute and on window focus, shared with every other view that asks.
 */
export function useSessionsOverview(ids: string[]): Record<string, SessionOverview> {
  const key = Array.from(new Set(ids)).sort().join(",");
  useEffect(() => {
    if (!key) return;
    const list = key.split(",");
    register(list);
    return () => unregister(list);
  }, [key]);
  return useOverviewStore((s) => s.rows);
}

// A hot update would leave subscribers on a stale copy of this state, so reload instead.
import.meta.hot?.accept(() => location.reload());
