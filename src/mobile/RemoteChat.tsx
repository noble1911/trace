import { useMemo } from "react";
import { ChatActionsContext } from "@/domains/agentChat/actions";
import { ChatList } from "@/domains/agentChat/ChatList";
import { type ChatView, ChatViewContext } from "@/domains/agentChat/chatContext";
import { useAgentWorking, useChat } from "@/domains/agentChat/hooks/useChat";
import { isTurnLive } from "@/domains/agentChat/projection";
import { useAgentChatStore, useJournal } from "@/domains/agentChat/store";
import { isWaitingOnYou } from "@/domains/agentChat/waiting";
import type { AgentRef } from "@/ipc/mobile";
import { remoteChatActions } from "./actions";
import { useChatFeed } from "./chatFeed";
import { go } from "./nav";
import { RemoteComposer } from "./RemoteComposer";
import { agentKey } from "./store";

interface RemoteChatProps {
  agent: AgentRef;
  isUp: boolean;
  isStopped: boolean;
}

/** A chat agent's conversation: the desktop's own rows and cards, over the connection. */
export function RemoteChat({ agent, isUp, isStopped }: RemoteChatProps) {
  const { address, workspaceId } = agent;
  const key = agentKey(agent);
  const { error, loadOlder } = useChatFeed(agent, true);
  const { turns, subagents } = useChat(key);
  const rows = useJournal(key).rows;
  const info = useAgentChatStore((s) => s.info[key]);
  const isLoaded = useAgentChatStore((s) => s.loaded[key] ?? false);
  const last = turns[turns.length - 1];
  const isBusy = info?.busy ?? isTurnLive(last);
  const isWorking = useAgentWorking(key) && !isStopped;
  const isAsking = useMemo(() => isWaitingOnYou(rows), [rows]) && !isStopped;
  const running = subagents.filter((s) => s.status === "running").length;
  const actions = useMemo(
    () => remoteChatActions({ address, workspaceId }),
    [address, workspaceId]
  );
  const view = useMemo<ChatView>(
    () => ({
      workspaceId: key,
      root: null,
      expandAll: false,
      remote: {
        openSubagent: (callId) => go({ name: "subagent", address, workspaceId, callId }),
      },
    }),
    [key, address, workspaceId]
  );
  const since =
    isBusy && last && isTurnLive(last) ? (last.prompts[0]?.row.at ?? last.startedAt) : null;
  return (
    <ChatActionsContext.Provider value={actions}>
      <ChatViewContext.Provider value={view}>
        <div className="ac-pane mo-chat">
          {turns.length === 0 ? (
            <div className="tx-empty">
              <div className="ib-empty">
                {error ?? (isLoaded ? "Nothing said yet." : "Reading the conversation…")}
              </div>
            </div>
          ) : (
            <ChatList
              turns={turns}
              working={isWorking && !isAsking}
              since={since}
              subagents={running}
              onOlder={loadOlder}
            />
          )}
          <RemoteComposer
            agent={agent}
            isUp={isUp}
            isStopped={isStopped}
            isWorking={isWorking}
            isAsking={isAsking}
            takesPhotos
          />
        </div>
      </ChatViewContext.Provider>
    </ChatActionsContext.Provider>
  );
}
