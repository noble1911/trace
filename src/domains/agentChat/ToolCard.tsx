import { I } from "@/components/Icon";
import { StatusLight } from "@/components/StatusLight";
import { useAppearance } from "@/domains/appearance/store";
import { FileLink } from "@/domains/transcript/FileLink";
import { ApprovalCard } from "./ApprovalCard";
import { resolvePath, useChatView } from "./chatContext";
import { DiffCard } from "./DiffCard";
import { useDisclosure } from "./hooks/useDisclosure";
import type { ToolItem } from "./projection";
import { ToolBody } from "./ToolBody";
import { toolGlyph } from "./toolGlyph";
import { summarizeTool, type ToolPhase, verbAt } from "./toolSummary";

// One tool call as one quiet line ("Edited themes.css") that unfolds, in a card, to
// its input and output. Its permission request sits under the line, its file changes as
// diff cards below it. A call that starts a subagent is a `SubagentCard` instead.
export function ToolCard({ item }: { item: ToolItem }) {
  const { workspaceId, root } = useChatView();
  const tools = useAppearance((s) => s.prefs.chat.tools);
  const [open, toggle] = useDisclosure(tools === "expanded");
  const { call, approval, diffs } = item;
  const summary = summarizeTool(call.name, call.input);
  const Glyph = toolGlyph(call.name, summary.category);
  const verb = verbAt(summary, phaseOf(item));
  // An edit that went through is its diffs' own lines ("Edited themes.css +24 −3").
  if (summary.category === "edit" && call.state === "completed" && !approval && diffs.length > 0) {
    return diffs.map((d) => <DiffCard key={d.row.id} diff={d.diff} />);
  }
  return (
    <div className={`ac-tool${open ? " open" : ""}${call.state === "failed" ? " failed" : ""}`}>
      <div className="tx-tool-line">
        <button type="button" className="tx-tool-toggle" aria-expanded={open} onClick={toggle}>
          <span className="tx-chev">
            <I.Chevron size={12} />
          </span>
          <Glyph size={12} />
          {verb && <span className="tx-tool-name">{verb}</span>}
          {!summary.path && summary.target && (
            <span className={`tx-tool-target${summary.isCode ? " code" : ""}`}>
              {summary.target}
            </span>
          )}
        </button>
        {summary.path && (
          <FileLink
            workspaceId={workspaceId}
            path={resolvePath(summary.path, root)}
            root={root}
            nameOnly={!open}
          />
        )}
        <ToolState item={item} />
      </div>
      {open && <ToolBody call={call} hasDiff={diffs.length > 0} />}
      {approval && (
        <div className="ac-tool-attached">
          <ApprovalCard approval={approval.approval} attached />
        </div>
      )}
      {diffs.length > 0 && (
        <div className="ac-tool-attached">
          {diffs.map((d) => (
            <DiffCard key={d.row.id} diff={d.diff} />
          ))}
        </div>
      )}
    </div>
  );
}

function phaseOf({ call, approval }: ToolItem): ToolPhase {
  if (call.state !== "running") return "done";
  return approval && !approval.approval.resolution ? "asks" : "running";
}

/**
 * A call's state after its line: "Needs you" while it asks, "Failed" if it failed, and
 * only the spinner while it runs (the line already says "Running").
 */
function ToolState({ item }: { item: ToolItem }) {
  if (item.call.state === "failed") return <span className="tx-tool-state error">Failed</span>;
  const phase = phaseOf(item);
  if (phase === "done") return null;
  return (
    <span className="tx-tool-state">
      {phase === "asks" ? (
        <StatusLight light="attention" variant="word" />
      ) : (
        <StatusLight light="working" />
      )}
    </span>
  );
}
