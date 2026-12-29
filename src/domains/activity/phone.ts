import type { ActivityEvent } from "./types.ts";

// What the user did from a paired phone. It's still theirs (`actor: "user"`), so nothing
// that skips or credits the user's own actions has to know about phones; the phone's name
// goes in the event's data. Pure, so `npm test` can load it.

/** The `data` of an event done from the phone called `name`; nothing for one done here. */
export function fromPhone(name: string | undefined): { phone: string } | undefined {
  return name ? { phone: name } : undefined;
}

/** The phone an event was done from, or null. */
export function phoneOf(event: Pick<ActivityEvent, "data">): string | null {
  const name = event.data?.phone;
  return typeof name === "string" && name ? name : null;
}
