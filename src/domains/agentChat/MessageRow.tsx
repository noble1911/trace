import { type MouseEvent, type ReactNode, useRef } from "react";
import { ContextMenu } from "@/components/ContextMenu";
import { I } from "@/components/Icon";
import { IconButton } from "@/components/IconButton";
import { CopyButton } from "@/components/markdown/CodeBlock";
import { useContextMenuAt } from "@/components/useContextMenuAt";
import { PromptBubble } from "@/domains/transcript/PromptBubble";
import { ChatMarkdown } from "./ChatMarkdown";
import { useChatView } from "./chatContext";
import { messageHtml, rangeHtml } from "./clipboardHtml";
import { useDisclosure } from "./hooks/useDisclosure";
import { type Copied, editInComposer, messageMenu } from "./messageMenu";
import { messageTime, messageTimeFull } from "./messageText";
import type { Message } from "./types";

// Words in the conversation: yours as a bubble on the right, the agent's as
// prose (both Markdown), a system note as a quiet centred line, and its
// reasoning as a folded "Thinking" row. Yours and its replies have a bar under
// them: when it was said, always shown, and Copy (Edit on yours), quiet until the
// message is hovered or holds focus; right-click lists the same and the plain-text copies.

interface MessageRowProps {
  message: Message;
  /** When it was sent or received (the journal row's time), shown under it. */
  at?: number;
}

export function MessageRow({ message, at }: MessageRowProps) {
  switch (message.role) {
    case "user":
      return (
        <MessageShell message={message} at={at} mine>
          {/* A message of only files has no text to draw or copy. */}
          <PromptBubble attachments={message.attachments}>
            {message.text.trim() && <ChatMarkdown text={message.text} />}
          </PromptBubble>
        </MessageShell>
      );
    case "assistant":
      return (
        <MessageShell message={message} at={at}>
          <div className={`ac-reply${message.streaming ? " streaming" : ""}`}>
            <ChatMarkdown text={message.text} />
          </div>
        </MessageShell>
      );
    case "system":
      return <div className="tx-notice">{message.text}</div>;
    case "reasoning":
      return <ReasoningRow message={message} />;
  }
}

interface ShellProps extends MessageRowProps {
  mine?: boolean;
  children: ReactNode;
}

/** A message with its hover bar and right-click menu. */
function MessageShell({ message, at, mine = false, children }: ShellProps) {
  const { workspaceId } = useChatView();
  const ref = useRef<HTMLDivElement>(null);
  const { menu, openAt, close } = useContextMenuAt<Copied | undefined>();
  // Nothing to act on while it's still being written, or for a message of only files.
  const text = !message.streaming && message.text.trim() ? message.text : null;
  // Only what you wrote goes back in your composer (not a subagent's brief from its parent).
  const edit =
    mine && text && workspaceId && !message.parentCallId
      ? () => editInComposer(workspaceId, text)
      : undefined;
  const onContextMenu = (e: MouseEvent<HTMLDivElement>) => openAt(selectionIn(ref.current))(e);
  // The message as drawn, read when it's copied (it may have re-rendered since).
  const html = () => (ref.current ? messageHtml(ref.current) : null);
  // Yours from the moment it's sent; a reply from its first words, streaming or not.
  const said = mine || message.text.trim() !== "";
  const time = said && at !== undefined ? <MessageTime at={at} /> : null;
  return (
    <>
      {/* biome-ignore lint/a11y/noStaticElementInteractions: the menu's keyboard path is its bar's buttons (the context-menu key on one bubbles here) */}
      <div
        ref={ref}
        className={`ac-msg${mine ? " mine" : ""}${menu ? " menu-open" : ""}`}
        onContextMenu={text ? onContextMenu : undefined}
      >
        {children}
        {/* The bar is there while a reply streams too, so finishing doesn't shift the chat.
            Its time is always shown, at the bar's outer edge; its buttons wait for a hover. */}
        <div className="ac-msg-actions">
          {!mine && time}
          {edit && (
            <IconButton
              size="xs"
              className="ghost ac-msg-btn"
              label="Edit in composer"
              onClick={edit}
            >
              <I.Pencil size={12} />
            </IconButton>
          )}
          {text && (
            <CopyButton text={text} html={html} label="Copy message" className="ac-msg-btn" />
          )}
          {mine && time}
        </div>
      </div>
      {menu && text && (
        <ContextMenu
          x={menu.x}
          y={menu.y}
          sections={messageMenu({ text, html, edit, selection: menu.target })}
          onClose={close}
        />
      )}
    </>
  );
}

function MessageTime({ at }: { at: number }) {
  return (
    <time className="ac-msg-time" dateTime={new Date(at).toISOString()} title={messageTimeFull(at)}>
      {messageTime(at)}
    </time>
  );
}

/**
 * What's selected inside `el`, if anything: right-click offers to copy just that,
 * formatted. Read at the right-click, as the menu taking focus can clear it.
 */
function selectionIn(el: HTMLElement | null): Copied | undefined {
  const sel = window.getSelection();
  if (!el || !sel || sel.isCollapsed || !sel.anchorNode || !el.contains(sel.anchorNode)) {
    return undefined;
  }
  const text = sel.toString().trim();
  if (!text) return undefined;
  return { text, html: sel.rangeCount > 0 ? rangeHtml(sel.getRangeAt(0)) : null };
}

/** The agent's thinking: one line, unfolding to the text. Live thinking shows its latest line. */
function ReasoningRow({ message }: { message: Message }) {
  const [open, toggle] = useDisclosure(false);
  const lines = message.text.trim().split("\n");
  // The one-line preview is plain text, so drop the Markdown marks it would show raw.
  const preview = (lines[lines.length - 1] ?? "").replace(/`+|\*\*|__/g, "");
  return (
    <div className={`ac-thought${open ? " open" : ""}`}>
      <button type="button" className="ac-thought-head" aria-expanded={open} onClick={toggle}>
        <span className="tx-chev">
          <I.Chevron size={12} />
        </span>
        <span className="ac-thought-label">{message.streaming ? "Thinking…" : "Thought"}</span>
        {!open && <span className="ac-thought-preview">{preview}</span>}
      </button>
      {open && (
        <div className="ac-thought-body">
          <ChatMarkdown text={message.text} />
        </div>
      )}
    </div>
  );
}
