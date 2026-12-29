import { create } from "zustand";
import type { AgentRef } from "@/ipc/mobile";
import { agentKey, useMobile } from "./store";

// Agents just started from here. A computer answers with the agent before it lists it,
// so until then its screen says it's starting rather than gone.

/** Longer than a listing takes: past this it isn't coming. */
const GIVE_UP_MS = 60_000;

const useStarting = create<Record<string, true>>(() => ({}));

function forget(key: string): void {
  useStarting.setState(({ [key]: _, ...rest }) => rest, true);
}

export function markStarting(agent: AgentRef): void {
  const key = agentKey(agent);
  useStarting.setState({ [key]: true });
  setTimeout(() => forget(key), GIVE_UP_MS);
}

export function useIsStarting(agent: AgentRef): boolean {
  return useStarting((s) => s[agentKey(agent)] ?? false);
}

// Once listed it has started: if it goes after that, it's gone.
useMobile.subscribe(({ machines }) => {
  const waiting = useStarting.getState();
  if (Object.keys(waiting).length === 0) return;
  for (const { address, agents } of machines) {
    for (const { workspaceId } of agents) {
      const key = agentKey({ address, workspaceId });
      if (waiting[key]) forget(key);
    }
  }
});

import.meta.hot?.accept(() => location.reload());
