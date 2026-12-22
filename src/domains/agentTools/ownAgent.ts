import type { ScratchSession } from "@/domains/sessions/types";

// An agent may interrupt, stop or remove any session or ticket's agent, whoever
// started it, except its own: that would cut off the turn making the call. `caller`
// is the workspace id trace takes from the agent's own `X-Trace-Workspace` header,
// never a tool argument. Pure so `npm test` can load it.

/** Whether `caller` is one of `session`'s agents: its own, or a companion sharing it. */
export function isOwnSession(session: ScratchSession, caller: string): boolean {
  return session.id === caller || (session.agents ?? []).some((a) => a.id === caller);
}

/** The refusal an agent gets for its own session or ticket. */
export function ownRefusal(label: string, action: "stop" | "interrupt" | "remove"): string {
  return `Refused: "${label}" is your own, so you can't ${action} it. The user can ${action} it from trace.`;
}
