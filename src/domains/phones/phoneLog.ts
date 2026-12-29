import type { PhoneAction } from "../../ipc/phones.ts";
import { fromPhone } from "../activity/phone.ts";
import type { ActivityInput } from "../activity/types.ts";

// What the activity log says a phone did to an agent. What was typed is never in it: only
// that something was sent or answered. Pure, so `npm test` can load it.

const photos = (n: number) => (n === 1 ? "a photo" : `${n} photos`);

function entry(action: PhoneAction): Pick<ActivityInput, "kind" | "title"> | null {
  switch (action.kind) {
    case "send": {
      const n = action.attachments.length;
      const what = action.text.trim() ? "a message" : photos(n);
      const more = n > 0 && action.text.trim() ? ` with ${photos(n)}` : "";
      return { kind: "agent-messaged", title: `sent ${what}${more}` };
    }
    case "answer":
      return action.answer.kind === "questions"
        ? { kind: "agent-answered", title: "answered its question" }
        : { kind: "agent-answered", title: "answered its request" };
    case "choose":
      return { kind: "agent-answered", title: "answered its prompt" };
    case "interrupt":
      return { kind: "agent-interrupted", title: "interrupted its turn" };
    case "stop":
      return { kind: "agent-stopped", title: "stopped the agent" };
    default:
      return null;
  }
}

/** The entry for something `phone` did to `workspaceId`'s agent, if it gets one here. The
 * backend fills in which session or ticket that is. */
export function phoneEntry(
  workspaceId: string,
  action: PhoneAction,
  phone: string
): ActivityInput | null {
  const what = entry(action);
  return what && { ...what, workspaceId, data: fromPhone(phone) };
}
