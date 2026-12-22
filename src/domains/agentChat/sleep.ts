import { useEffect } from "react";
import { chatSleepMinutes } from "@/domains/agent/defaults";
import { useLiveStore } from "@/domains/live/store";
import { hibernateChatAgent } from "@/ipc/agentChat";
import { sleepers } from "./sleepers";

// Idle chat agents put to sleep, to give back their memory (~180 MB each). An
// agent Ready for longer than Settings' "Put idle chat agents to sleep" is
// asked to sleep; the backend says no unless it's a local chat agent with
// nothing at work or in the background (`agent_session::sleep`). Asleep it's
// still Ready everywhere, and the next message wakes it. A ticket's agent asleep
// once its ticket is done is ended (`agent_session::finished`).

const SWEEP_MS = 60_000;

const asked = new Map<string, number>();

function sweep() {
  const info = useLiveStore.getState().info;
  for (const id of asked.keys()) if (!info[id]) asked.delete(id);
  for (const id of sleepers(info, asked, Date.now(), chatSleepMinutes())) {
    asked.set(id, info[id].since);
    hibernateChatAgent(id).catch(() => {});
  }
}

/** Puts idle chat agents to sleep for as long as the window is open. */
export function useChatSleep() {
  useEffect(() => {
    const timer = setInterval(sweep, SWEEP_MS);
    return () => clearInterval(timer);
  }, []);
}

import.meta.hot?.accept(() => location.reload());
