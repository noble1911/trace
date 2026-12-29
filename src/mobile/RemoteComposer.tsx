import { useEffect, useLayoutEffect, useRef, useState } from "react";
import { toast } from "@/app/toast";
import { I } from "@/components/Icon";
import { IconButton } from "@/components/IconButton";
import { ConfirmPrompt } from "@/components/InlineConfirm";
import { Spinner } from "@/components/Spinner";
import { useComposerFill } from "@/domains/agentChat/composerFill";
import { useDrafts, useDraftText } from "@/domains/agentChat/drafts";
import { type AgentRef, mobileAsk } from "@/ipc/mobile";
import { askAgent } from "./actions";
import { PhotoButton, PhotoStrip } from "./PhotoStrip";
import { base64Of, removePhotos, usePhotos } from "./photos";
import { agentKey } from "./store";

interface RemoteComposerProps {
  agent: AgentRef;
  /** Its computer is connected. */
  isUp: boolean;
  isStopped: boolean;
  /** A turn runs, so there's something to stop. */
  isWorking: boolean;
  /** It's waiting for an answer rather than a message. */
  isAsking: boolean;
  /** Photos can go with a message: it's a chat, not a terminal. */
  takesPhotos?: boolean;
  /** What the empty box says when a message can go. */
  hint?: string;
}

// Writing to an agent. Enter is a new line, as phones do it: the button sends. While the
// agent works and nothing is typed, the button stops its turn, as the desktop's does, but
// asks first: it takes Send's place under your thumb the moment a message goes.
export function RemoteComposer({
  agent,
  isUp,
  isStopped,
  isWorking,
  isAsking,
  takesPhotos = false,
  hint = "Message",
}: RemoteComposerProps) {
  const key = agentKey(agent);
  const text = useDraftText(key);
  const { photos, preparing } = usePhotos(key);
  const { setText, clear } = useDrafts.getState();
  const [isSending, setSending] = useState(false);
  const [isStopAsked, setStopAsked] = useState(false);
  const inputRef = useRef<HTMLTextAreaElement>(null);
  const fill = useComposerFill((s) => s.pending[key]);

  // "Edit" on a message you sent puts it back here.
  useEffect(() => {
    if (fill === undefined) return;
    const taken = useComposerFill.getState().take(key);
    if (taken) setText(key, taken);
    inputRef.current?.focus();
  }, [fill, key, setText]);

  // A question about one turn doesn't carry over to the next.
  useEffect(() => {
    if (!isWorking) setStopAsked(false);
  }, [isWorking]);

  // As tall as what's typed; its CSS stops it taking the whole screen.
  // biome-ignore lint/correctness/useExhaustiveDependencies: sized again whenever the text changes
  useLayoutEffect(() => {
    const el = inputRef.current;
    if (!el) return;
    el.style.height = "auto";
    el.style.height = `${el.scrollHeight}px`;
  }, [text]);

  const hasSomething = text.trim() !== "" || photos.length > 0 || preparing > 0;
  const canSend = hasSomething && preparing === 0 && !isSending;
  const send = async () => {
    const message = text.trim();
    if (!canSend) return;
    setSending(true);
    const { address, workspaceId } = agent;
    const ids = photos.map((p) => p.id);
    try {
      // Each on its own, since one message can only be so big, and in turn, so a slow
      // connection still has room for the rest.
      for (const photo of photos) {
        const data = base64Of(photo);
        await mobileAsk(address, { type: "photo", workspaceId, photoId: photo.id, data });
      }
      await mobileAsk(address, {
        type: "send",
        workspaceId,
        text: message,
        ...(ids.length > 0 && { photos: ids }),
      });
      clear(key);
      removePhotos(key, ids);
    } catch (e) {
      // What was typed stays, photos and all, to send again.
      toast.error(String(e));
    } finally {
      setSending(false);
    }
  };

  const placeholder = !isUp
    ? "Not connected"
    : isStopped
      ? "Message to start it"
      : isAsking
        ? "Answer above, or write something else"
        : hint;
  const stops = isWorking && !hasSomething;
  return (
    <div className="ac-composer-wrap mo-composer">
      {isStopAsked && isWorking && (
        <div className="mo-stop">
          <ConfirmPrompt
            message="Stop what it's doing?"
            confirmLabel="Stop"
            onCancel={() => setStopAsked(false)}
            onConfirm={() => {
              setStopAsked(false);
              void askAgent(agent, "interrupt");
            }}
          />
        </div>
      )}
      <div className="ac-composer">
        {takesPhotos && <PhotoStrip of={key} isSending={isSending} />}
        {takesPhotos && <PhotoButton of={key} isSending={isSending} />}
        <textarea
          ref={inputRef}
          className="ac-input"
          rows={1}
          value={text}
          placeholder={placeholder}
          aria-label="Message"
          readOnly={isSending}
          onChange={(e) => setText(key, e.target.value)}
        />
        {stops ? (
          <IconButton
            className="primary ac-send"
            label="Stop its turn…"
            disabled={!isUp}
            onClick={() => setStopAsked(true)}
          >
            <I.Stop size={14} />
          </IconButton>
        ) : (
          <IconButton
            className="primary ac-send"
            label={isSending ? "Sending" : isStopped ? "Start and send" : "Send"}
            disabled={!isUp || !canSend}
            // The keyboard stays up: tapping the button mustn't take focus from the text.
            onPointerDown={(e) => e.preventDefault()}
            onClick={() => void send()}
          >
            {isSending ? <Spinner /> : <I.Send size={14} />}
          </IconButton>
        )}
      </div>
    </div>
  );
}
