import { useMemo } from "react";
import { ChatActionsContext } from "@/domains/agentChat/actions";
import { type ChatView, ChatViewContext } from "@/domains/agentChat/chatContext";
import { useChat } from "@/domains/agentChat/hooks/useChat";
import { SubagentStatusWord } from "@/domains/agentChat/SubagentBits";
import { SubagentThreadList } from "@/domains/agentChat/SubagentView";
import type { AgentRef } from "@/ipc/mobile";
import { remoteChatActions } from "./actions";
import { Bar } from "./Bar";
import { useChatFeed } from "./chatFeed";
import { go } from "./nav";
import { agentKey } from "./store";

/** One subagent's own conversation, to read. */
export function SubagentScreen({ agent, callId }: { agent: AgentRef; callId: string }) {
  const { address, workspaceId } = agent;
  const key = agentKey(agent);
  useChatFeed(agent, true);
  const thread = useChat(key).subagents.find((s) => s.callId === callId);
  const actions = useMemo(
    () => remoteChatActions({ address, workspaceId }),
    [address, workspaceId]
  );
  const view = useMemo<ChatView>(
    () => ({
      workspaceId: key,
      root: null,
      expandAll: false,
      remote: { openSubagent: (id) => go({ name: "subagent", address, workspaceId, callId: id }) },
    }),
    [key, address, workspaceId]
  );
  return (
    <div className="mo-screen">
      <Bar
        title={thread?.label ?? "Subagent"}
        detail={thread && <SubagentStatusWord thread={thread} />}
      />
      <ChatActionsContext.Provider value={actions}>
        <ChatViewContext.Provider value={view}>
          <div className="ac-pane mo-chat">
            {thread ? (
              <SubagentThreadList thread={thread} />
            ) : (
              <div className="tx-empty">
                <div className="ib-empty">
                  This subagent is further back in the conversation. Load earlier messages first.
                </div>
              </div>
            )}
          </div>
        </ChatViewContext.Provider>
      </ChatActionsContext.Provider>
    </div>
  );
}
