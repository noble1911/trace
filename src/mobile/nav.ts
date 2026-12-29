import { useSyncExternalStore } from "react";

// Where in the app you are. Each step forward is an entry in the page's own history, so
// Android's back button and gesture walk it back, and leave the app from the first screen.

export type Screen =
  | { name: "agents" }
  | { name: "boards" }
  | { name: "computers" }
  | { name: "newSession"; address: string }
  | { name: "agent"; address: string; workspaceId: string }
  | { name: "subagent"; address: string; workspaceId: string; callId: string }
  | { name: "board"; address: string; board: string }
  | { name: "card"; address: string; board: string; key: string }
  | { name: "addCard"; address: string; board: string; column: string };

const HOME: Screen = { name: "agents" };

/** What each screen needs beside its name. */
const NEEDS: { [N in Screen["name"]]: readonly string[] } = {
  agents: [],
  boards: [],
  computers: [],
  newSession: ["address"],
  agent: ["address", "workspaceId"],
  subagent: ["address", "workspaceId", "callId"],
  board: ["address", "board"],
  card: ["address", "board", "key"],
  addCard: ["address", "board", "column"],
};

/** The screen a history entry holds; the first one when it isn't one of ours. */
export function screenOf(state: unknown): Screen {
  if (!state || typeof state !== "object" || !("name" in state)) return HOME;
  const needs = NEEDS[state.name as Screen["name"]];
  const held = state as Record<string, unknown>;
  const isWhole = needs?.every((field) => typeof held[field] === "string");
  return isWhole ? (state as Screen) : HOME;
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
