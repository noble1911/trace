import type { LiveInfo } from "../live/types.ts";

/**
 * The agents to ask now: Ready for at least `minutes`, and not already asked in
 * this Ready spell (`asked` holds the `since` each was asked at), so one that
 * said no (a terminal agent, a shell left running) is asked again only after
 * its light has changed.
 */
export function sleepers(
  info: Record<string, LiveInfo>,
  asked: ReadonlyMap<string, number>,
  now: number,
  minutes: number
): string[] {
  if (minutes <= 0) return [];
  const after = minutes * 60_000;
  return Object.entries(info)
    .filter(([id, i]) => i.light === "ready" && now - i.since >= after && asked.get(id) !== i.since)
    .map(([id]) => id);
}
