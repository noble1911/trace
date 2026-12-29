import type { PullRequest } from "@/domains/issues/types";
import type { AnswerChoice } from "@/domains/live/answer";
import type { Ask, LiveInfo } from "@/domains/live/types";
import type { RosterEntry } from "@/domains/sessions/agentRoster";
import type { ScratchSession } from "@/domains/sessions/types";
import type { PhoneAgent, PhoneAsk } from "@/ipc/phones";

// Every agent a phone can see and drive: each session's agents and each ticket that has
// had one, running or not, and scheduled runs while they run. Pure, so it's tested.

export interface RosterInput {
  sessions: readonly ScratchSession[];
  /** A session's agents (`agentRoster`). */
  agentsOf: (session: ScratchSession) => RosterEntry[];
  info: Readonly<Record<string, LiveInfo>>;
  /** Tickets that have had an agent, by key, with their titles. */
  tickets: Readonly<Record<string, string>>;
  /** A running scheduled prompt's title, by its run's workspace id; null when it isn't one. */
  scheduledTitle: (workspaceId: string) => string | null;
  transportOf: (workspaceId: string) => string | null;
  choicesFor: (ask: Ask | null) => AnswerChoice[];
  /** A ticket's status on its board, once read. */
  statusOf: (key: string) => string | null;
  subagentsOf: (workspaceId: string) => number;
  prOf: (workspaceId: string) => PullRequest | null;
}

const ENDED: readonly string[] = ["merged", "closed", "declined"];

/** "PR #42", and "PR #42 merged" once it has ended. */
export function prWords(pr: PullRequest | null): string | null {
  if (!pr) return null;
  const name = `PR #${pr.number}`;
  return ENDED.includes(pr.state) ? `${name} ${pr.state}` : name;
}

/** Names one ask, so an answer sent for it can't land on the next. */
export function askId(info: LiveInfo): string {
  return info.ask ? `${info.since}:${info.ask.label}:${info.ask.detail ?? ""}` : "";
}

const folderName = (path: string | null | undefined) =>
  path?.split(/[\\/]/).filter(Boolean).pop() ?? null;

function askOf(info: LiveInfo, isChat: boolean, input: RosterInput): PhoneAsk | null {
  if (!info.ask) return null;
  return {
    id: askId(info),
    kind: info.ask.kind,
    label: info.ask.label,
    detail: info.ask.detail,
    // A chat's prompts are answered in its conversation, by their own ids.
    choices: isChat ? [] : input.choicesFor(info.ask).map((c) => c.label),
  };
}

export function buildRoster(input: RosterInput): PhoneAgent[] {
  const out: PhoneAgent[] = [];
  const listed = new Set<string>();
  const add = (
    workspaceId: string,
    of: Pick<PhoneAgent, "kind" | "title"> & Partial<PhoneAgent>
  ) => {
    if (listed.has(workspaceId)) return;
    listed.add(workspaceId);
    const info = input.info[workspaceId];
    const transport = input.transportOf(workspaceId);
    out.push({
      workspaceId,
      sessionId: null,
      agent: null,
      repo: null,
      createdAt: null,
      ...of,
      transport,
      light: info?.light ?? "stopped",
      since: info?.since ?? null,
      ask: info ? askOf(info, transport === "chat", input) : null,
      lastMessage: info?.lastMessage ?? null,
      update: info?.update ?? null,
      status: of.kind === "ticket" ? input.statusOf(workspaceId) : null,
      subagents: input.subagentsOf(workspaceId),
      pr: prWords(input.prOf(workspaceId)),
    });
  };

  for (const session of input.sessions) {
    if (session.archivedAt) {
      // In the recycle bin: neither it nor a late event for it is an agent to show.
      for (const agent of input.agentsOf(session)) listed.add(agent.workspaceId);
      continue;
    }
    for (const agent of input.agentsOf(session)) {
      add(agent.workspaceId, {
        kind: "session",
        title: session.title,
        sessionId: session.id,
        agent: agent.label,
        repo: folderName(session.repo ?? session.folder),
        createdAt: session.createdAt * 1000,
      });
    }
  }
  for (const id of Object.keys(input.info)) {
    const scheduled = input.scheduledTitle(id);
    if (scheduled !== null) add(id, { kind: "scheduled", title: scheduled });
    else add(id, { kind: "ticket", title: input.tickets[id] ?? id });
  }
  // A stopped ticket is listed while trace still knows how its agent ran: cleaning its
  // workspace up forgets that.
  for (const [key, title] of Object.entries(input.tickets)) {
    if (input.transportOf(key) !== null) add(key, { kind: "ticket", title });
  }
  return out;
}
