import { useCallback, useEffect, useState } from "react";
import { create } from "zustand";
import { flushRows, queueRows } from "@/domains/agentChat/journalBatch";
import { useAgentChatStore } from "@/domains/agentChat/store";
import type { JournalRow, SessionInfo } from "@/domains/agentChat/types";
import { type AgentRef, type MobileChatEvent, mobileAsk } from "@/ipc/mobile";
import { agentKey, useMachine, useMobile } from "./store";

// An agent's conversation, from its computer into the store the chat components read.
// It's followed only while it's on the screen: opened again after a drop or a break, it
// starts afresh with the latest rows.

/** Rows fetched at a time. */
const PAGE = 80;

/** Whether each open conversation has rows older than those held. */
const useOlder = create<Record<string, boolean>>(() => ({}));

function isRow(row: unknown): row is JournalRow {
  return (
    !!row &&
    typeof row === "object" &&
    "id" in row &&
    "seq" in row &&
    typeof row.seq === "number" &&
    "body" in row &&
    !!row.body &&
    typeof row.body === "object" &&
    "kind" in row.body
  );
}

function isInfo(info: unknown): info is SessionInfo {
  return !!info && typeof info === "object" && "busy" in info && "agent" in info;
}

/** Put what a computer sent into the chat store. */
export function applyChat(address: string, event: MobileChatEvent): void {
  const key = agentKey({ address, workspaceId: event.workspaceId });
  const store = useAgentChatStore.getState();
  if (event.type === "chatInfo") {
    flushRows();
    if (isInfo(event.info)) store.setInfo(key, event.info);
    return;
  }
  if (event.type !== "chat") return;
  const rows = event.rows.filter(isRow);
  if (event.reset) {
    flushRows();
    store.resetRows(key, rows);
    store.markLoaded(key);
  } else {
    queueRows(key, rows);
  }
  if (event.more !== undefined) useOlder.setState({ [key]: event.more });
}

export interface ChatFeed {
  /** Why the conversation couldn't be read. */
  error: string | null;
  /** Fetch older rows; undefined when there are none. */
  loadOlder?: () => Promise<void>;
}

/** Follow `agent`'s conversation while this is mounted, connected and on the screen. */
export function useChatFeed(agent: AgentRef, isChat: boolean): ChatFeed {
  const { address, workspaceId } = agent;
  const key = agentKey(agent);
  const isUp = useMachine(address)?.status === "connected";
  const isVisible = useMobile((s) => s.isVisible);
  const isLive = isChat && isUp && isVisible;
  const hasOlder = useOlder((s) => s[key] ?? false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (!isLive) return;
    let gone = false;
    mobileAsk(address, { type: "openChat", workspaceId, limit: PAGE }).then(
      () => !gone && setError(null),
      (e) => !gone && setError(String(e))
    );
    return () => {
      gone = true;
      void mobileAsk(address, { type: "closeChat", workspaceId }).catch(() => {});
    };
  }, [address, workspaceId, isLive]);

  const loadOlder = useCallback(async () => {
    const first = useAgentChatStore.getState().journals[key]?.rows[0];
    if (!first) return;
    await mobileAsk(address, {
      type: "chatBefore",
      workspaceId,
      beforeSeq: first.seq,
      limit: PAGE,
    });
    flushRows();
  }, [address, workspaceId, key]);

  return { error, loadOlder: isUp && hasOlder ? loadOlder : undefined };
}

import.meta.hot?.accept(() => location.reload());
