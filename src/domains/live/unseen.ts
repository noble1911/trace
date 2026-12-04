import type { LiveInfo } from "./types.ts";

// Finished turns nobody has looked at: what the turn-end chime was about. An agent
// is one while it sits `ready` and the user hasn't seen it since its turn ended
// (the board store's `ackedWaiting`, set by opening the agent and cleared by giving
// it work). Tickets and sessions alike, unlike the Sessions page's bold rows
// (`unread.ts`), which are per session. Pure, so `npm test` can load it; the
// stores are wired in `useUnseen.ts`.

/**
 * The agents with an unseen finished turn, in `order` (the live lists' order).
 * A scheduled run's pauses are the runner's business, not news, and a plain
 * shell (`term:`) is never an agent's turn.
 */
export function unseenReady(
  order: readonly string[],
  info: Readonly<Record<string, LiveInfo>>,
  acked: ReadonlySet<string>,
  isScheduled: (id: string) => boolean
): string[] {
  return order.filter(
    (id) =>
      info[id]?.light === "ready" && !acked.has(id) && !isScheduled(id) && !id.startsWith("term:")
  );
}

/**
 * Where ⌘⇧N goes: the next agent that needs you after `current` (wrapping
 * round), and only when none does, the next with an unseen finished turn.
 * Null when there's neither.
 */
export function nextForYou(
  order: readonly string[],
  needs: readonly string[],
  unseen: readonly string[],
  current: string | null
): string | null {
  const list = needs.length > 0 ? needs : unseen;
  if (list.length === 0) return null;
  const at = current ? order.indexOf(current) : -1;
  return list.find((id) => order.indexOf(id) > at && id !== current) ?? list[0];
}
