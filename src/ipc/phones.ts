import { invoke } from "@tauri-apps/api/core";
import { listen, type UnlistenFn } from "@tauri-apps/api/event";
import type { Answer } from "@/domains/agentChat/types";
import type { AskKind } from "@/domains/live/types";

// Mobile control (`commands/phones.rs`): the switch, pairing a phone, the phones that
// are paired, and what this window tells them and does for them. A phone's key stays in
// Rust. The one-use pairing code comes here to be shown: never store or log it.

export interface PairedPhone {
  id: string;
  name: string;
  /** Unix ms. */
  addedAt: number;
  lastSeen: number | null;
  connected: boolean;
}

export interface PhoneControl {
  enabled: boolean;
  keepAwake: boolean;
  /** Why phones can't reach this computer yet, when it's on. */
  waitingFor: string | null;
  phones: PairedPhone[];
}

/** The code on show: as text, and as an SVG path of its dark squares in a `size` box. */
export interface PairingCard {
  code: string;
  qr: { size: number; path: string };
  goodForSecs: number;
}

/** What a waiting agent asks, as a phone shows it (`trace_peer::agents::AgentAsk`). */
export interface PhoneAsk {
  id: string;
  kind: string;
  label: string;
  detail: string | null;
  choices: string[];
}

/** One agent, as a phone shows it (`trace_peer::agents::AgentEntry`). */
export interface PhoneAgent {
  workspaceId: string;
  kind: "session" | "ticket" | "scheduled";
  title: string;
  sessionId: string | null;
  agent: string | null;
  transport: string | null;
  repo: string | null;
  light: string;
  since: number | null;
  createdAt: number | null;
  ask: PhoneAsk | null;
  lastMessage: string | null;
  update: string | null;
  // An older trace doesn't send these.
  /** A ticket's status on its own board. */
  status?: string | null;
  /** Its subagents still going. */
  subagents?: number;
  /** "PR #42", with how it ended once it has. */
  pr?: string | null;
}

/** Something a phone asked this window to do (`phones::relay::Action`). */
export type PhoneAction =
  /** `attachments`: photos it sent, saved on this computer. */
  | { kind: "send"; text: string; attachments: string[] }
  | { kind: "answer"; requestId: string; answer: Answer }
  | { kind: "choose"; askId: string; choice: string }
  | { kind: "interrupt" }
  | { kind: "start" }
  | { kind: "stop" }
  // About no agent in particular (`workspaceId` is empty). Answered with `phoneBoards.ts`.
  | { kind: "places" }
  | { kind: "newSession"; repo: string | null; agent: string | null; prompt: string }
  | { kind: "boards" }
  | { kind: "board"; board: string }
  | { kind: "card"; board: string; key: string }
  | { kind: "moveCard"; board: string; key: string; column: string }
  | { kind: "startCard"; board: string; key: string; repo: string | null }
  | { kind: "addCard"; board: string; column: string; title: string; detail: string };

export interface AskedByPhone {
  id: string;
  /** Its name, for the activity log. */
  phone: string;
  workspaceId: string;
  action: PhoneAction;
}

export function phoneControl(): Promise<PhoneControl> {
  return invoke("phone_control");
}

export function setPhoneControl(enabled: boolean): Promise<void> {
  return invoke("set_phone_control", { enabled });
}

export function setPhoneKeepAwake(enabled: boolean): Promise<void> {
  return invoke("set_phone_keep_awake", { enabled });
}

export function phonePairCode(): Promise<PairingCard> {
  return invoke("phone_pair_code");
}

/** The code is off the screen, so it stops working. */
export function phonePairCancel(): Promise<void> {
  return invoke("phone_pair_cancel");
}

export function phoneForget(id: string): Promise<void> {
  return invoke("phone_forget", { id });
}

/** Every agent as it is now. Rust works out what changed. */
export function phoneRoster(agents: PhoneAgent[]): Promise<void> {
  return invoke("phone_roster", { agents });
}

/** What sort of alert it is: a phone can turn each off (`trace_peer::protocol::AlertKind`). */
export type PhoneAlertKind = AskKind | "finished" | "stillRunning";

export function phoneAlert(
  workspaceId: string,
  title: string,
  kind: PhoneAlertKind,
  text: string
): Promise<void> {
  return invoke("phone_alert", { workspaceId, title, kind, text });
}

/** How it went, with what was asked for if that was something to read. */
export function phoneActionResult(id: string, error: string | null, data?: unknown): Promise<void> {
  return invoke("phone_action_result", { id, error, data: data ?? null });
}

/** A phone paired, connected, left or was removed. */
export function onPhonesChanged(cb: () => void): Promise<UnlistenFn> {
  return listen("phones-changed", () => cb());
}

export function onPhoneAction(cb: (asked: AskedByPhone) => void): Promise<UnlistenFn> {
  return listen<AskedByPhone>("phone-action", (e) => cb(e.payload));
}
