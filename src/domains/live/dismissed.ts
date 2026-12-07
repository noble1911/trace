import type { LiveInfo } from "./types.ts";

// Ready agents the user took out of the Inbox's Ready tab. A dismissal is kept as
// the `since` of the Ready light it dismissed, so it lasts exactly as long as that
// light: the agent's next turn ends in a new Ready, and it's back by itself. Pure,
// so `npm test` can load it; the store is `store.ts`.

/** Whether `id` sits dismissed: still on the Ready light the user dismissed. */
export function isDismissed(
  id: string,
  info: LiveInfo | undefined,
  dismissed: Readonly<Record<string, number>>
): boolean {
  return info?.light === "ready" && dismissed[id] === info.since;
}

/**
 * `dismissed` with each of `ids` that sits Ready added, and every entry that no
 * longer matches its agent's light dropped (it moved on, or stopped).
 */
export function withDismissed(
  dismissed: Readonly<Record<string, number>>,
  ids: readonly string[],
  info: Readonly<Record<string, LiveInfo>>
): Record<string, number> {
  const out: Record<string, number> = {};
  for (const [id, since] of Object.entries(dismissed)) {
    if (info[id]?.light === "ready" && info[id].since === since) out[id] = since;
  }
  for (const id of ids) {
    const i = info[id];
    if (i?.light === "ready") out[id] = i.since;
  }
  return out;
}
