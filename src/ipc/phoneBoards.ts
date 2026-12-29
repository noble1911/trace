import type { Priority, ProviderKind, StatusCategory } from "@/domains/issues/types";
import type { AgentCli } from "./agent";

// What a computer's window answers when a phone asks to start a session or use a board
// (`trace_peer::protocol`, `Event::Reply`). Made in `domains/phones/`, read by
// `src/mobile/`. Rust passes it on unread. Never a folder's path: a repo goes by name.

/** `places`: where a new session can run. */
export interface PhonePlaces {
  /** Each named so no two read the same; the one used last first. */
  repos: string[];
  agents: AgentCli[];
  defaultAgent: AgentCli;
}

/** `newSession`, and `startCard` when it started: the agent to open. */
export interface PhoneStarted {
  workspaceId: string;
}

/** `startCard` when the card has no repo of its own: ask again with one of these. */
export interface PhoneNeedsRepo {
  repos: string[];
}

export interface PhoneBoardSummary {
  /** "jira:42". */
  key: string;
  name: string;
  tracker: ProviderKind;
}

/** `boards`. */
export interface PhoneBoards {
  /** The ones used most lately first. */
  boards: PhoneBoardSummary[];
}

export interface PhoneCard {
  key: string;
  title: string;
  /** Its column's place in `columns`; -1 for one the board doesn't show. */
  column: number;
  type: string;
  priority: Priority;
  labels: string[];
  assignee: string | null;
  /** Assigned to whoever this computer is signed in as. */
  isMine: boolean;
}

/** `board`. */
export interface PhoneBoard extends PhoneBoardSummary {
  sprint: string | null;
  columns: { name: string; category: StatusCategory }[];
  cards: PhoneCard[];
  /** How many cards were left out because there were too many to send (finished ones first). */
  left?: number;
  /** Cards can be added here: it's one of trace's own boards. */
  canAdd: boolean;
}

export interface PhoneComment {
  author: string;
  at: string | null;
  isInternal: boolean;
  body: string;
}

/** `card`. */
export interface PhoneCardDetail {
  key: string;
  /** Markdown. */
  description: string | null;
  comments: PhoneComment[];
  /** How many older comments were left out because there were too many to send. */
  olderComments?: number;
  /** Why the comments couldn't be read. */
  commentsError: string | null;
  url: string | null;
}

/** `addCard`. */
export interface PhoneAdded {
  key: string;
}
