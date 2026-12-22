import { useBoardStore } from "@/domains/board/store";
import { issueKeyFrom } from "@/domains/orchestrator/boardLookup";
import type { CreatedBy, ScratchSession } from "@/domains/sessions/types";
import { issueOrigins } from "@/ipc/issueOrigins";
import { isOwnSession } from "./ownAgent";
import { findSession } from "./sessionTools";

// What interrupt_session, stop_session and remove_session act on: a session (by
// id or exact title) or a ticket's agent (by its key), and whether that is the
// calling agent itself.

/** Who started each ticket's agent, by issue key (`issue-origins.json`); none = the user. */
export type TicketOrigins = Record<string, CreatedBy>;

export type ControlTarget =
  | { kind: "session"; session: ScratchSession; label: string }
  | { kind: "ticket"; key: string; label: string };

/** The session or ticket `ref` names. Throws the sentence the agent is told. */
export function resolveTarget(ref: string, tickets: TicketOrigins): ControlTarget {
  let missing: unknown;
  try {
    const session = findSession(ref);
    return { kind: "session", session, label: session.title };
  } catch (e) {
    missing = e;
  }
  const key = issueKeyFrom(ref);
  if (tickets[key] || useBoardStore.getState().runningAgents.has(key)) {
    return { kind: "ticket", key, label: key };
  }
  // Several sessions with that title is its own answer; otherwise say both looked.
  const why = missing instanceof Error ? missing.message : "";
  if (why.startsWith("Several")) throw missing;
  throw new Error(
    `No session or ticket agent "${ref}". list_sessions shows sessions; a ticket's agent is named by its key.`
  );
}

/** Every ticket's creator, read fresh: a ticket started a moment ago counts. */
export function loadTicketOrigins(): Promise<TicketOrigins> {
  return issueOrigins().catch(() => ({}));
}

/** Whether `target` is the calling agent's own session or ticket. */
export function isCallersOwn(target: ControlTarget, caller: string): boolean {
  return target.kind === "session" ? isOwnSession(target.session, caller) : target.key === caller;
}

/** The target's agents that are running: a session's own and its companions', or the ticket's. */
export function runningAgentsOf(target: ControlTarget): string[] {
  const running = useBoardStore.getState().runningAgents;
  const ids =
    target.kind === "session"
      ? [target.session.id, ...(target.session.agents ?? []).map((a) => a.id)]
      : [target.key];
  return ids.filter((id) => running.has(id));
}
