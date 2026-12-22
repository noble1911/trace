import { useEffect, useState } from "react";
import { useAgentLight } from "@/domains/live/store";
import { TranscriptList } from "@/domains/transcript/TranscriptList";
import { type RunConversation as Conversation, runConversation } from "@/ipc/schedules";
import { runWorkspaceId } from "./ids";
import type { ScheduleRun } from "./types";

// A run's turns, read from Claude's own conversation file and drawn as the Transcript
// view draws an agent's. This is the readable view: the PTY recording can only replay
// the TUI's final screen (its alternate screen has no scrollback), so long runs were
// unreadable there.
export function RunConversation({ run }: { run: ScheduleRun }) {
  const ws = runWorkspaceId(run.id);
  const [conversation, setConversation] = useState<Conversation | null>(null);
  const [error, setError] = useState<string | null>(null);
  const working = useAgentLight(ws) === "working" && run.status === "running";
  // Re-read as a live run progresses: each turn (and its background tasks
  // reporting back) appends to the file.
  const revision = `${run.status}:${run.backgroundTasks}:${run.wakesAt}:${run.summary.length}`;

  // `revision` isn't read in the body — it's the trigger: a live run's file grows
  // with every turn.
  // biome-ignore lint/correctness/useExhaustiveDependencies: re-read whenever the run moves on
  useEffect(() => {
    let cancelled = false;
    runConversation(run.id)
      .then((loaded) => {
        if (cancelled) return;
        setConversation(loaded);
        setError(null);
      })
      .catch((err) => {
        if (!cancelled) setError(String(err));
      });
    return () => {
      cancelled = true;
    };
  }, [run.id, revision]);

  if (error) {
    return (
      <div className="empty-state">
        <div className="inner">
          <div className="title">Conversation unavailable</div>
          <div className="hint">{error} The Terminal tab still has the recorded output.</div>
        </div>
      </div>
    );
  }
  if (!conversation) return <div className="sched-log-loading">Reading the conversation…</div>;
  return (
    <TranscriptList
      workspaceId={ws}
      items={conversation.items}
      root={conversation.cwd}
      working={working}
    />
  );
}
