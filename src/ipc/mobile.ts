import { invoke } from "@tauri-apps/api/core";
import { listen, type UnlistenFn } from "@tauri-apps/api/event";
import type { Answer } from "@/domains/agentChat/types";
import type {
  PhoneAdded,
  PhoneBoard,
  PhoneBoards,
  PhoneCardDetail,
  PhoneNeedsRepo,
  PhonePlaces,
  PhoneStarted,
} from "./phoneBoards";
import type { PhoneAgent } from "./phones";

// The phone app's backend (`mobile/src-tauri`): the computers it's paired with, what
// their agents are doing, and what Android allows. Pairing keys stay in Rust; a scanned
// code only passes through.

export interface MobileMachine {
  address: string;
  name: string;
  status: "connecting" | "connected" | "down";
  /** Why it's down. */
  detail: string | null;
  /** As it last said, so they're still listed while it's away. */
  agents: PhoneAgent[];
  /** Whether it has said yet. */
  isListed: boolean;
  /** Unix ms. */
  heardAt: number | null;
  /** The longest time without hearing from it, in ms. */
  longestSilence: number;
  drops: number;
}

export interface MobileSnapshot {
  machines: MobileMachine[];
  /** Newest first. */
  log: { at: number; text: string }[];
}

/** One agent of one computer. */
export interface AgentRef {
  address: string;
  workspaceId: string;
}

/** What stands between the phone and an alert. */
export interface MobileReadiness {
  notifications: boolean;
  /** Android won't cut the network while the phone is idle. */
  unrestricted: boolean;
  holdingAwake: boolean;
}

/** What a screen can ask of a computer (`trace_peer::protocol::Request`). */
export type MobileRequest =
  | { type: "openChat"; workspaceId: string; limit: number }
  | { type: "chatBefore"; workspaceId: string; beforeSeq: number; limit: number }
  | { type: "closeChat"; workspaceId: string }
  | { type: "send"; workspaceId: string; text: string }
  | { type: "answer"; workspaceId: string; requestId: string; answer: Answer }
  | { type: "choose"; workspaceId: string; askId: string; choice: string }
  | { type: "interrupt"; workspaceId: string }
  | { type: "start"; workspaceId: string }
  | { type: "stop"; workspaceId: string }
  | { type: "places" }
  | { type: "newSession"; repo?: string; agent?: string; prompt: string }
  | { type: "boards" }
  | { type: "board"; board: string }
  | { type: "card"; board: string; key: string }
  | { type: "moveCard"; board: string; key: string; column: string }
  | { type: "startCard"; board: string; key: string; repo?: string }
  | { type: "addCard"; board: string; column: string; title: string; detail: string };

/** Part of an open conversation. Rows and info are the computer's own, still unchecked. */
export type MobileChatEvent =
  | { type: "chat"; workspaceId: string; rows: unknown[]; reset?: boolean; more?: boolean }
  | { type: "chatInfo"; workspaceId: string; info: unknown };

export function mobileSnapshot(): Promise<MobileSnapshot> {
  return invoke("mobile_snapshot");
}

export function onMobileChanged(cb: (snapshot: MobileSnapshot) => void): Promise<UnlistenFn> {
  return listen<MobileSnapshot>("mobile-changed", (e) => cb(e.payload));
}

export function onMobileChat(
  cb: (address: string, event: MobileChatEvent) => void
): Promise<UnlistenFn> {
  return listen<{ address: string; event: MobileChatEvent }>("mobile-chat", (e) =>
    cb(e.payload.address, e.payload.event)
  );
}

/** Resolves once the computer has done it; rejects with why it couldn't. */
export async function mobileAsk(address: string, request: MobileRequest): Promise<void> {
  await invoke("mobile_ask", { address, request });
}

/** What each request that has an answer is answered with (`phoneBoards.ts`). */
interface MobileReplies {
  places: PhonePlaces;
  newSession: PhoneStarted;
  boards: PhoneBoards;
  board: PhoneBoard;
  card: PhoneCardDetail;
  startCard: PhoneStarted | PhoneNeedsRepo;
  addCard: PhoneAdded;
}

/** Ask a computer for something it answers. Rejects with why it couldn't. */
export async function mobileFetch<T extends keyof MobileReplies>(
  address: string,
  request: Extract<MobileRequest, { type: T }>
): Promise<MobileReplies[T]> {
  const reply: unknown = await invoke("mobile_ask", { address, request });
  if (!reply || typeof reply !== "object") throw new Error("That computer's answer was empty.");
  // The computer's own trace built it from these same types.
  return reply as MobileReplies[T];
}

/** Say what's on the screen, so an alert about it isn't raised and an idle phone rests. */
export function mobileLook(visible: boolean, agent: AgentRef | null): Promise<void> {
  return invoke("mobile_look", { visible, agent });
}

/** The agent whose alert was tapped, once. */
export function mobileOpened(): Promise<AgentRef | null> {
  return invoke("mobile_opened");
}

export function onMobileOpened(cb: () => void): Promise<UnlistenFn> {
  return listen("mobile-opened", () => cb());
}

export function mobilePair(code: string): Promise<void> {
  return invoke("mobile_pair", { code });
}

export function mobileForget(address: string): Promise<void> {
  return invoke("mobile_forget", { address });
}

export function mobileReadiness(): Promise<MobileReadiness> {
  return invoke("mobile_readiness");
}

/** The sorts of alert this phone raises. */
export interface AlertChoices {
  permission: boolean;
  /** Questions, and anything else an agent waits for. */
  question: boolean;
  plan: boolean;
  finished: boolean;
  /** Finished, with a dev server or the like left running. */
  stillRunning: boolean;
}

export function mobileChoices(): Promise<AlertChoices> {
  return invoke("mobile_choices");
}

export function mobileChoose(choices: AlertChoices): Promise<void> {
  return invoke("mobile_choose", { choices });
}

export function mobileAskNotifications(): Promise<void> {
  return invoke("mobile_ask_notifications");
}

export function mobileAskUnrestricted(): Promise<void> {
  return invoke("mobile_ask_unrestricted");
}

export function mobileHoldAwake(on: boolean): Promise<void> {
  return invoke("mobile_hold_awake", { on });
}

/** Ask to use the camera, if that hasn't been answered. */
export async function askCamera(): Promise<boolean> {
  const asked: unknown = await invoke("plugin:barcode-scanner|request_permissions");
  const camera = asked && typeof asked === "object" && "camera" in asked ? asked.camera : null;
  return camera === "granted";
}

/**
 * Scan a QR code with the camera, drawn behind the page. Never settles if it's
 * cancelled: use `startScan` (`src/mobile/scan.ts`).
 */
export async function scanCode(): Promise<string> {
  const found: unknown = await invoke("plugin:barcode-scanner|scan", {
    formats: ["QR_CODE"],
    windowed: true,
  });
  if (found && typeof found === "object" && "content" in found) return String(found.content);
  throw new Error("That scan had nothing in it.");
}

export function cancelScan(): Promise<void> {
  return invoke("plugin:barcode-scanner|cancel");
}
