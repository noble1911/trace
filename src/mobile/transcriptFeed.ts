import { useCallback, useEffect, useState } from "react";
import { create } from "zustand";
import { toast } from "@/app/toast";
import { type AgentRef, type MobileChatEvent, mobileAsk } from "@/ipc/mobile";
import { agentKey, useMachine, useMobile } from "./store";
import { type Held, joinItems } from "./transcriptItems";

// A terminal agent's transcript, from its computer. Followed only while it's on the
// screen, like a chat (`chatFeed`): opened again, it starts afresh with the latest items.

/** Items fetched at a time: a call and its result are two. */
const PAGE = 150;

const NONE: Held = { items: [], hasOlder: false };

const useHeld = create<Record<string, Held>>(() => ({}));

export function applyTranscript(address: string, event: MobileChatEvent): void {
  if (event.type !== "transcript") return;
  const key = agentKey({ address, workspaceId: event.workspaceId });
  useHeld.setState((s) => ({ [key]: joinItems(s[key] ?? NONE, event) }));
}

export interface RemoteTranscript extends Held {
  isLoaded: boolean;
  /** Why it couldn't be read. */
  error: string | null;
  /** Fetch older items; undefined when there are none. */
  loadOlder?: () => Promise<void>;
}

export function useRemoteTranscript(agent: AgentRef): RemoteTranscript {
  const { address, workspaceId } = agent;
  const key = agentKey(agent);
  const isUp = useMachine(address)?.status === "connected";
  const isVisible = useMobile((s) => s.isVisible);
  const isLive = isUp && isVisible;
  const held = useHeld((s) => s[key]);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (!isLive) return;
    let gone = false;
    mobileAsk(address, { type: "openTranscript", workspaceId, limit: PAGE }).then(
      () => !gone && setError(null),
      (e) => !gone && setError(String(e))
    );
    return () => {
      gone = true;
      void mobileAsk(address, { type: "closeTranscript", workspaceId }).catch(() => {});
    };
  }, [address, workspaceId, isLive]);

  const loadOlder = useCallback(async () => {
    const first = useHeld.getState()[key]?.items[0];
    if (!first) return;
    await mobileAsk(address, {
      type: "transcriptBefore",
      workspaceId,
      beforeId: first.id,
      limit: PAGE,
    }).catch((e) => toast.error(String(e)));
  }, [address, workspaceId, key]);

  const { items, hasOlder } = held ?? NONE;
  return {
    items,
    hasOlder,
    isLoaded: held !== undefined,
    error,
    loadOlder: isUp && hasOlder ? loadOlder : undefined,
  };
}

import.meta.hot?.accept(() => location.reload());
