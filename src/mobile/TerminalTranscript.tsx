import { ChatMarkdown } from "@/domains/agentChat/ChatMarkdown";
import { TranscriptList } from "@/domains/transcript/TranscriptList";
import type { AgentRef } from "@/ipc/mobile";
import type { PhoneAgent } from "@/ipc/phones";
import { agentKey } from "./store";
import { useRemoteTranscript } from "./transcriptFeed";

interface TerminalTranscriptProps {
  agent: AgentRef;
  entry: PhoneAgent;
  isUp: boolean;
}

// What a terminal agent and you have said, and what it did: the desktop's Transcript
// view. Without one (an older trace on the computer, nothing written yet), what trace
// knows of the agent stands in for it.
export function TerminalTranscript({ agent, entry, isUp }: TerminalTranscriptProps) {
  const { items, isLoaded, error, loadOlder } = useRemoteTranscript(agent);
  if (items.length > 0) {
    return (
      <TranscriptList
        workspaceId={agentKey(agent)}
        items={items}
        root={null}
        working={entry.light === "working"}
        foot={entry.update}
        onOlder={loadOlder}
      />
    );
  }
  if (error) return <LastWords entry={entry} note={`Its transcript can't be shown. ${error}`} />;
  if (isLoaded) return <LastWords entry={entry} note="No transcript of it yet." />;
  return (
    <LastWords
      entry={entry}
      note={isUp ? "Reading the conversation…" : "The rest shows once that computer is connected."}
    />
  );
}

function LastWords({ entry, note }: { entry: PhoneAgent; note: string }) {
  return (
    <div className="tx-scroll">
      <div className="tx-col ac-col">
        {entry.lastMessage && (
          <div className="ac-reply">
            <ChatMarkdown text={entry.lastMessage} />
          </div>
        )}
        {entry.update && <p className="mo-meta">{entry.update}</p>}
        <div className="tx-notice">{note}</div>
      </div>
    </div>
  );
}
