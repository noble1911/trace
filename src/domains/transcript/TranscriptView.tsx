import { useEffect, useState } from "react";
import { useBoardStore } from "@/domains/board/store";
import { useAgentLight } from "@/domains/live/store";
import type { AgentCli } from "@/ipc/agent";
import { workspaceInfo } from "@/ipc/workspace";
import { TranscriptList } from "./TranscriptList";
import { useTranscriptFeed } from "./useTranscriptFeed";

interface TranscriptViewProps {
  workspaceId: string;
  cli: AgentCli;
}

function Empty({ text }: { text: string }) {
  return (
    <div className="tx-empty">
      <div className="ib-empty">{text}</div>
    </div>
  );
}

// The agent's conversation, formatted: your prompts, its replies as Markdown, and
// what it did as folded tool runs — read from Claude Code's own transcript, so
// none of the terminal's status lines or redraws. Follows the newest message
// while you're at the bottom, and stays put while you read further up.
export function TranscriptView({ workspaceId, cli }: TranscriptViewProps) {
  if (cli === "codex") {
    return (
      <Empty text="Codex has no transcript trace can read yet, so its agents show the terminal." />
    );
  }
  return <ClaudeTranscript workspaceId={workspaceId} />;
}

function ClaudeTranscript({ workspaceId }: { workspaceId: string }) {
  const feed = useTranscriptFeed(workspaceId);
  const working = useAgentLight(workspaceId) === "working";
  const running = useBoardStore((s) => s.runningAgents.has(workspaceId));
  const [root, setRoot] = useState<string | null>(null);

  // Paths inside the workspace read better relative to it.
  useEffect(() => {
    let cancelled = false;
    void workspaceInfo(workspaceId)
      .then((info) => {
        if (!cancelled) setRoot(info?.cwd ?? null);
      })
      .catch(() => {});
    return () => {
      cancelled = true;
    };
  }, [workspaceId]);

  if (!feed.loaded) return <Empty text="Reading the conversation…" />;
  if (feed.items.length === 0) {
    return (
      <Empty text="Nothing here yet. The transcript fills in as soon as the agent's first message lands." />
    );
  }
  return (
    <TranscriptList
      workspaceId={workspaceId}
      items={feed.items}
      root={root}
      working={working}
      foot={running ? "Reply in the terminal" : "Stopped — Start it from the header to carry on"}
    />
  );
}
