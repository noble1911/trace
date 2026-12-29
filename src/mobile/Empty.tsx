import { I } from "@/components/Icon";
import { Notice } from "./Notices";
import type { Read } from "./reads";

interface EmptyProps {
  text: string;
  /** Ask the computer again, for a screen it couldn't fill. */
  onRetry?: () => void;
}

/** What a screen or list says when there's nothing in it. */
export function Empty({ text, onRetry }: EmptyProps) {
  return (
    <div className="mo-pad">
      <div className="ib-empty">
        {text}
        {onRetry && (
          <div className="mo-empty-action">
            <button type="button" className="btn" onClick={onRetry}>
              <I.Refresh size={14} /> Try again
            </button>
          </div>
        )}
      </div>
    </div>
  );
}

interface UnreadProps {
  read: Read<unknown>;
  isUp: boolean;
  /** What's being read, as in "Reading the board…". */
  what: string;
  onRetry: () => void;
}

/** In place of what a computer hasn't answered with yet: why, or that it's on its way. */
export function Unread({ read, isUp, what, onRetry }: UnreadProps) {
  // The notice above says why there's no connection.
  if (!isUp) return <Empty text="Nothing to show until it's connected." />;
  if (read.error && !read.isReading) return <Empty text={read.error} onRetry={onRetry} />;
  return <Empty text={`Reading ${what}…`} />;
}

/** Above an answer that's still shown though asking again failed. */
export function StaleNotice({ read, isUp }: { read: Read<unknown>; isUp: boolean }) {
  if (!isUp || !read.value || !read.error) return null;
  return <Notice text={`Couldn't refresh: ${read.error}`} />;
}
