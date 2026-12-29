import { memo } from "react";
import { toast } from "@/app/toast";
import { I } from "@/components/Icon";
import { IconButton } from "@/components/IconButton";
import { ApprovalCard } from "./ApprovalCard";
import { useChatActions } from "./actions";
import { useChatView } from "./chatContext";
import type { ToolItem } from "./projection";
import { QuestionCard } from "./QuestionCard";
import { plainLine, SubagentStatusWord, useElapsed } from "./SubagentBits";
import { openSubagentBeside, showSubagentTab } from "./subagentPanel";
import { openAsks, type SubagentThread } from "./subagents";

// A subagent in the main timeline: one card that stays where its call was and
// changes in place (status, time, calls, its latest step, then its report)
// however many rows the subagent adds. Its rows are in its own pane tab; clicking
// the card shows it (bringing it back if it was closed). What it waits on you for, or
// a subagent it started does, is answered here too.

function CardBody({ item }: { item: ToolItem }) {
  const thread = item.subagent as SubagentThread;
  const { workspaceId, remote } = useChatView();
  const actions = useChatActions();
  const elapsed = useElapsed(thread);
  const open = () =>
    remote ? remote.openSubagent(thread.callId) : showSubagentTab(workspaceId, thread.callId);
  const stop = () =>
    void actions
      .stopSubagent(workspaceId, thread.callId)
      .catch((e) => toast.error(`Couldn't stop the subagent: ${String(e)}`));
  const running = thread.status === "running";
  const asks = openAsks(thread);
  const line = plainLine(running ? thread.activity : (thread.result ?? thread.activity));
  return (
    <div className={`ac-agent ${thread.status}${thread.pending ? " pending" : ""}`}>
      <div className="ac-agent-top">
        <button
          type="button"
          className="ac-agent-open"
          onClick={open}
          title={remote ? undefined : "Show its conversation in its tab"}
        >
          <I.Sparkles size={14} />
          {thread.agentType && <span className="ac-agent-type">{thread.agentType}</span>}
          <span className="ac-agent-desc">
            {thread.description ?? (thread.agentType ? "" : thread.label)}
          </span>
          <span className="ac-agent-facts">
            <SubagentStatusWord thread={thread} />
            {elapsed && <span>{elapsed}</span>}
            <span>
              {thread.toolCount} {thread.toolCount === 1 ? "call" : "calls"}
            </span>
            {thread.background && <span>Background</span>}
          </span>
          <span className="ac-agent-go" aria-hidden>
            <I.Chevron size={12} />
          </span>
        </button>
        {!remote && (
          <IconButton
            size="sm"
            className="ac-agent-beside"
            onClick={() => openSubagentBeside(workspaceId, thread.callId)}
            title="Open beside: its conversation in a pane next to the agent's"
            label="Open beside"
          >
            <I.SplitRight size={14} />
          </IconButton>
        )}
        {running && !remote && (
          <button type="button" className="btn ac-agent-stop" onClick={stop}>
            <I.Stop size={14} /> Stop subagent
          </button>
        )}
      </div>
      {line && <div className={`ac-agent-line${running ? "" : " result"}`}>{line}</div>}
      {asks.map((a) =>
        a.kind === "approval" ? (
          <div key={a.approval.requestId} className="ac-tool-attached">
            <ApprovalCard approval={a.approval} />
          </div>
        ) : (
          <div key={a.questions.requestId} className="ac-tool-attached">
            <QuestionCard questions={a.questions} />
          </div>
        )
      )}
    </div>
  );
}

/** Re-renders only when the subagent's rows change (see `ToolItem.version`). */
export const SubagentCard = memo(
  CardBody,
  (a, b) => a.item.row.id === b.item.row.id && a.item.version === b.item.version
);
