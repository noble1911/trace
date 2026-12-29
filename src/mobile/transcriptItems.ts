import type { MobileTranscriptEvent } from "@/ipc/mobile";
import type { TranscriptItem } from "@/ipc/transcript";

// A terminal agent's transcript as it arrives from a computer: checked, then joined on.
// Pure.

const hasText = (item: object, key: string) =>
  key in item && typeof (item as Record<string, unknown>)[key] === "string";

/** Whether this is an item these screens can draw: a newer trace may send other kinds. */
export function isItem(item: unknown): item is TranscriptItem {
  if (!item || typeof item !== "object" || !("kind" in item) || !hasText(item, "id")) return false;
  switch (item.kind) {
    case "prompt":
    case "reply":
    case "command":
    case "notice":
      return hasText(item, "text");
    case "toolCall":
      return hasText(item, "toolUseId") && hasText(item, "name");
    case "toolResult":
      return hasText(item, "toolUseId") && hasText(item, "text");
    case "turnEnd":
      return "durationMs" in item && typeof item.durationMs === "number";
    default:
      return false;
  }
}

export interface Held {
  items: TranscriptItem[];
  /** There are items before these. */
  hasOlder: boolean;
}

/** What's held once `event` is in. */
export function joinItems(held: Held, event: MobileTranscriptEvent): Held {
  const items = event.items.filter(isItem);
  const hasOlder = event.more ?? held.hasOlder;
  if (event.reset) return { items, hasOlder };
  // An answer to a view closed since can overlap what's here.
  const known = new Set(held.items.map((i) => i.id));
  const added = items.filter((i) => !known.has(i.id));
  return {
    items: event.older ? [...added, ...held.items] : [...held.items, ...added],
    hasOlder,
  };
}
