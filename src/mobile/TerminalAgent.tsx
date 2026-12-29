import { useMemo, useState } from "react";
import { toast } from "@/app/toast";
import { StatusLight } from "@/components/StatusLight";
import { ChatMarkdown } from "@/domains/agentChat/ChatMarkdown";
import { type ChatView, ChatViewContext } from "@/domains/agentChat/chatContext";
import { type AgentRef, mobileAsk } from "@/ipc/mobile";
import type { PhoneAgent, PhoneAsk } from "@/ipc/phones";
import { RemoteComposer } from "./RemoteComposer";
import { agentKey } from "./store";

interface TerminalAgentProps {
  agent: AgentRef;
  entry: PhoneAgent;
  isUp: boolean;
}

// An agent that runs in a terminal. Its screen isn't sent yet, so this shows what trace
// knows of it: what it asks, what it's doing and what it last said. A message is typed in.
export function TerminalAgent({ agent, entry, isUp }: TerminalAgentProps) {
  const key = agentKey(agent);
  const view = useMemo<ChatView>(
    () => ({ workspaceId: key, root: null, expandAll: false, remote: { openSubagent: () => {} } }),
    [key]
  );
  return (
    <ChatViewContext.Provider value={view}>
      <div className="ac-pane mo-chat">
        <div className="tx-scroll">
          <div className="tx-col ac-col">
            {entry.lastMessage && (
              <div className="ac-reply">
                <ChatMarkdown text={entry.lastMessage} />
              </div>
            )}
            {entry.update && <p className="mo-meta">{entry.update}</p>}
            {entry.ask && <AskCard key={entry.ask.id} agent={agent} ask={entry.ask} isUp={isUp} />}
            <div className="tx-notice">
              This agent runs in a terminal, whose screen only shows on the computer for now. What
              you send is typed into it.
            </div>
          </div>
        </div>
        <RemoteComposer
          agent={agent}
          isUp={isUp}
          isStopped={entry.light === "stopped"}
          isWorking={entry.light === "working"}
          isAsking={entry.light === "attention"}
        />
      </div>
    </ChatViewContext.Provider>
  );
}

function AskCard({ agent, ask, isUp }: { agent: AgentRef; ask: PhoneAsk; isUp: boolean }) {
  const [isBusy, setBusy] = useState(false);
  const choose = async (choice: string) => {
    setBusy(true);
    await mobileAsk(agent.address, {
      type: "choose",
      workspaceId: agent.workspaceId,
      askId: ask.id,
      choice,
    }).catch((e) => toast.error(String(e)));
    setBusy(false);
  };
  return (
    <div className="ac-card ac-ask">
      <div className="ac-card-head">
        <StatusLight light="attention" variant="pill" label={ask.label} />
      </div>
      {ask.detail && <pre className="tx-code ac-cmd">{ask.detail}</pre>}
      {ask.choices.length > 0 ? (
        <div className="ac-ask-actions">
          {ask.choices.map((choice, i) => (
            <button
              key={choice}
              type="button"
              className={i === 0 ? "btn primary-needs" : "btn"}
              disabled={isBusy || !isUp}
              onClick={() => void choose(choice)}
            >
              {choice}
            </button>
          ))}
        </div>
      ) : (
        <p className="mo-meta">Answer this one on the computer.</p>
      )}
    </div>
  );
}
