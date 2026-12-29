import { useSyncExternalStore } from "react";

// Where in the app you are. Each step forward is an entry in the page's own history, so
// Android's back button and gesture walk it back, and leave the app from the first screen.

export type Screen =
  | { name: "agents" }
  | { name: "computers" }
  | { name: "agent"; address: string; workspaceId: string }
  | { name: "subagent"; address: string; workspaceId: string; callId: string };

const HOME: Screen = { name: "agents" };

/** The screen a history entry holds; the first one when it isn't one of ours. */
export function screenOf(state: unknown): Screen {
  if (!state || typeof state !== "object" || !("name" in state)) return HOME;
  if (state.name === "computers") return { name: "computers" };
  if (!("address" in state) || !("workspaceId" in state)) return HOME;
  const address = String(state.address);
  const workspaceId = String(state.workspaceId);
  if (state.name === "agent") return { name: "agent", address, workspaceId };
  if (state.name === "subagent" && "callId" in state) {
    return { name: "subagent", address, workspaceId, callId: String(state.callId) };
  }
  return HOME;
}

let current = screenOf(window.history.state);
const listeners = new Set<() => void>();

function show(screen: Screen) {
  current = screen;
  for (const tell of listeners) tell();
}

window.addEventListener("popstate", (e) => show(screenOf(e.state)));

/** Go forward to `screen`. */
export function go(screen: Screen): void {
  if (JSON.stringify(screen) === JSON.stringify(current)) return;
  window.history.pushState(screen, "");
  show(screen);
}

export function goBack(): void {
  window.history.back();
}

export function useScreen(): Screen {
  return useSyncExternalStore(
    (tell) => {
      listeners.add(tell);
      return () => listeners.delete(tell);
    },
    () => current
  );
}

import.meta.hot?.accept(() => location.reload());
