import { useEffect, useState } from "react";
import { type AgentRef, type MobileChatEvent, mobileAsk } from "@/ipc/mobile";
import { type ScreenStep, screenSteps } from "./screenSteps";
import { agentKey, useMachine, useMobile } from "./store";

// A terminal's live screen, from its computer to the terminal drawn here. Only an open one
// is sent. It's asked for from the start each time: what was drawn before a drop may be
// another run's, and what's sent is capped (`phones/screen.rs`).

/** Draws what a screen does. */
export type ScreenSink = (step: ScreenStep) => void;

/** The open screens, by agent, with the last `seq` each has drawn. */
const open = new Map<string, { sink: ScreenSink; last: number }>();

export function applyScreen(address: string, event: MobileChatEvent): void {
  if (event.type !== "attached" && event.type !== "output" && event.type !== "screen") return;
  const shown = open.get(agentKey({ address, workspaceId: event.workspaceId }));
  if (!shown) return;
  const { last, steps } = screenSteps(shown.last, event);
  shown.last = last;
  for (const step of steps) shown.sink(step);
}

export interface ScreenFeed {
  /** Something has been drawn since this was mounted. */
  isShown: boolean;
  error: string | null;
}

/** Draw `agent`'s screen through `sink` while this is mounted, connected and in sight. */
export function useScreenFeed(agent: AgentRef, isRunning: boolean, sink: ScreenSink): ScreenFeed {
  const { address, workspaceId } = agent;
  const key = agentKey(agent);
  const isUp = useMachine(address)?.status === "connected";
  const isVisible = useMobile((s) => s.isVisible);
  const isLive = isUp && isVisible;
  const [isShown, setShown] = useState(false);
  const [error, setError] = useState<string | null>(null);

  // biome-ignore lint/correctness/useExhaustiveDependencies: opened again when it starts, since one that has never run has no screen to follow
  useEffect(() => {
    if (!isLive) return;
    let gone = false;
    const mine = { sink, last: 0 };
    open.set(key, mine);
    mobileAsk(address, { type: "attach", workspaceId, fromSeq: 0 }).then(
      () => {
        if (gone) return;
        setShown(true);
        setError(null);
      },
      (e) => !gone && setError(String(e))
    );
    return () => {
      gone = true;
      if (open.get(key) === mine) open.delete(key);
      void mobileAsk(address, { type: "detach", workspaceId }).catch(() => {});
    };
  }, [address, workspaceId, key, isLive, isRunning, sink]);

  return { isShown, error };
}

import.meta.hot?.accept(() => location.reload());
