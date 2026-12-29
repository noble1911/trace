import { type ReactNode, useEffect, useMemo } from "react";
import { ChatMarkdown } from "@/domains/agentChat/ChatMarkdown";
import { ChatViewContext, useChatView } from "@/domains/agentChat/chatContext";
import { useFollowScroll } from "@/domains/agentChat/hooks/useFollowScroll";
import { LatestButton } from "@/domains/agentChat/LatestButton";
import { OlderButton } from "@/domains/agentChat/OlderButton";
import { TurnEnd, WorkingRow } from "@/domains/agentChat/TurnBits";
import type { TranscriptItem } from "@/ipc/transcript";
import { type Block, toBlocks, turnStartedAt } from "./blocks";
import { PromptBubble } from "./PromptBubble";
import { ToolRun } from "./ToolRun";

interface TranscriptListProps {
  workspaceId: string;
  items: readonly TranscriptItem[];
  /** Where the agent ran: paths inside it show relative to it. */
  root: string | null;
  /** The agent is mid-turn. */
  working: boolean;
  /** A quiet line after the last message. */
  foot?: ReactNode;
  /** Fetch items older than the first held, where they arrive in pages (the phone). */
  onOlder?: () => Promise<void>;
}

// A conversation read from Claude Code's own file, laid out as the chat is: an
// agent's Transcript view and a scheduled run's Conversation. Mounted once there is
// something to show, so the scroller exists when the follow-scroll hook and the jump
// button measure it.
export function TranscriptList({
  workspaceId,
  items,
  root,
  working,
  foot,
  onOlder,
}: TranscriptListProps) {
  const { remote } = useChatView();
  const blocks = useMemo(() => toBlocks(items), [items]);
  const view = useMemo(
    () => ({ workspaceId, root, expandAll: false, remote }),
    [workspaceId, root, remote]
  );
  // Follows new blocks (and the Working line coming and going) while at the bottom.
  const { scrollRef, following, onScroll, jumpToLatest } = useFollowScroll(blocks, working);

  // The cover holds focus while this loads; once there's something to scroll,
  // the scroller takes it, so arrows and Page keys move it.
  useEffect(() => {
    const el = scrollRef.current;
    if (el && document.activeElement === el.closest(".tx-cover")) el.focus();
  }, [scrollRef]);

  return (
    <ChatViewContext.Provider value={view}>
      <div className="tx-wrap">
        <div className="tx-scroll" ref={scrollRef} onScroll={onScroll} tabIndex={-1}>
          <div className="tx-col">
            {onOlder && <OlderButton scrollRef={scrollRef} onOlder={onOlder} />}
            {blocks.map((block, i) => (
              <BlockView
                key={blockKey(block)}
                block={block}
                workspaceId={workspaceId}
                root={root}
                isCurrent={working && i === blocks.length - 1}
              />
            ))}
            {working && <WorkingRow since={turnStartedAt(items)} subagents={0} />}
            {foot && <div className="tx-foot">{foot}</div>}
          </div>
        </div>
        <LatestButton scrollRef={scrollRef} show={!following} onJump={jumpToLatest} />
      </div>
    </ChatViewContext.Provider>
  );
}

function blockKey(block: Block): string {
  return block.type === "tools" ? block.id : block.item.id;
}

interface BlockViewProps {
  block: Block;
  workspaceId: string;
  root: string | null;
  isCurrent: boolean;
}

// A reply's Markdown parse is the costly part of a render; text never changes
// once written, so each new item re-renders the list without re-parsing them
// (ChatMarkdown is memoised on its text). It's the chat view's renderer, so
// file paths link to the editor here too.
function Reply({ text }: { text: string }) {
  return (
    <div className="tx-reply">
      <ChatMarkdown text={text} />
    </div>
  );
}

function BlockView({ block, workspaceId, root, isCurrent }: BlockViewProps) {
  switch (block.type) {
    case "prompt":
      return (
        <PromptBubble>
          <ChatMarkdown text={block.item.text} />
        </PromptBubble>
      );
    case "reply":
      return <Reply text={block.item.text} />;
    case "command":
      return <PromptBubble command>{block.item.text}</PromptBubble>;
    case "notice":
      return <div className="tx-notice">{block.item.text}</div>;
    case "turnEnd":
      return <TurnEnd state="completed" durationMs={block.item.durationMs} />;
    case "tools":
      return (
        <ToolRun steps={block.steps} workspaceId={workspaceId} root={root} isCurrent={isCurrent} />
      );
  }
}
