import { type RefObject, useState } from "react";

interface OlderButtonProps {
  scrollRef: RefObject<HTMLDivElement | null>;
  /** Fetch what comes before the first thing held. */
  onOlder: () => Promise<void>;
}

// "Show earlier" at the top of a conversation that arrives in pages (the phone). What
// comes in pushes down what you were reading, so it's put back where it was.
export function OlderButton({ scrollRef, onOlder }: OlderButtonProps) {
  const [fetching, setFetching] = useState(false);
  const fetchOlder = () => {
    const el = scrollRef.current;
    const fromBottom = el ? el.scrollHeight - el.scrollTop : 0;
    setFetching(true);
    void onOlder().finally(() => {
      setFetching(false);
      requestAnimationFrame(() => {
        if (el) el.scrollTop = el.scrollHeight - fromBottom;
      });
    });
  };
  return (
    <button type="button" className="btn ghost ac-earlier" disabled={fetching} onClick={fetchOlder}>
      {fetching ? "Loading…" : "Show earlier"}
    </button>
  );
}
