import { useMemo } from "react";
import { Segmented } from "@/components/Segmented";
import { type ChatView, ChatViewContext } from "@/domains/agentChat/chatContext";
import type { AgentRef } from "@/ipc/mobile";
import type { PhoneAgent } from "@/ipc/phones";
import { AskCard } from "./AskCard";
import { RemoteComposer } from "./RemoteComposer";
import { agentKey } from "./store";
import { TerminalScreen } from "./TerminalScreen";
import { TerminalTranscript } from "./TerminalTranscript";
import { type TerminalView, useTerminalView } from "./terminalView";

interface TerminalAgentProps {
  agent: AgentRef;
  entry: PhoneAgent;
  isUp: boolean;
}

const VIEWS: { value: TerminalView; label: string }[] = [
  { value: "transcript", label: "Transcript" },
  { value: "screen", label: "Screen" },
];

// An agent that runs in a terminal: its transcript, or the terminal itself. What it asks
// and the message box are under both. A message is typed into the terminal.
export function TerminalAgent({ agent, entry, isUp }: TerminalAgentProps) {
  const key = agentKey(agent);
  const [picked, pick] = useTerminalView();
  const isCodex = /^codex\b/i.test(entry.agent ?? "");
  const view = isCodex ? "screen" : picked;
  const isStopped = entry.light === "stopped";
  const context = useMemo<ChatView>(
    () => ({ workspaceId: key, root: null, expandAll: false, remote: { openSubagent: () => {} } }),
    [key]
  );
  const ask = entry.ask && (
    <AskCard
      key={entry.ask.id}
      agent={agent}
      ask={entry.ask}
      isUp={isUp}
      onShowScreen={view === "screen" ? undefined : () => pick("screen")}
    />
  );
  return (
    <ChatViewContext.Provider value={context}>
      <div className="ac-pane mo-chat">
        <div className="mo-views">
          {isCodex ? (
            <p className="mo-meta">
              Codex has no transcript trace can read, so this is its screen.
            </p>
          ) : (
            <Segmented label="View" value={view} options={VIEWS} onChange={pick} />
          )}
        </div>
        {view === "screen" ? (
          <TerminalScreen agent={agent} isUp={isUp} isStopped={isStopped}>
            {ask}
          </TerminalScreen>
        ) : (
          <>
            <TerminalTranscript agent={agent} entry={entry} isUp={isUp} />
            {ask}
          </>
        )}
        <RemoteComposer
          agent={agent}
          isUp={isUp}
          isStopped={isStopped}
          isWorking={entry.light === "working"}
          isAsking={entry.light === "attention"}
          hint="Type to the terminal"
        />
      </div>
    </ChatViewContext.Provider>
  );
}
