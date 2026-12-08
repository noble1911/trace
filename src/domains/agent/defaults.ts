// Agent launch defaults configured in Settings, read from localStorage so the
// start flows and the Settings UI share one source of truth.

import type { AgentCli, AgentProvider, RunsOn, Transport } from "@/ipc/agent";

const CLI_KEY = "trace.agentCli";
const PROVIDER_KEY = "trace.agentProvider";
const MODEL_KEY = "trace.agentModel";
const ARGS_KEY = "trace.agentArgs";
const TRANSPORT_KEY = "trace.agentTransport";
const NOTIFY_WAITING_KEY = "trace.notifyOnWaiting";
const NOTIFY_SOUND_KEY = "trace.notifySound";
const NOTIFY_SOUND_ON_KEY = "trace.notifySoundOn";

function read(key: string): string {
  try {
    return localStorage.getItem(key) ?? "";
  } catch {
    return "";
  }
}

function write(key: string, value: string) {
  try {
    if (value) localStorage.setItem(key, value);
    else localStorage.removeItem(key);
  } catch {
    // localStorage can be unavailable in sandboxed contexts — keep the
    // in-memory value and silently skip persistence.
  }
}

/** The agent CLI to launch, shared by board agents and exploratory sessions. */
export function agentCli(): AgentCli {
  return read(CLI_KEY) === "codex" ? "codex" : "claude";
}

export function setAgentCli(next: AgentCli) {
  write(CLI_KEY, next);
}

/** The model provider behind the Claude harness (third-party Anthropic-compatible endpoint). */
export function agentProvider(): AgentProvider {
  const raw = read(PROVIDER_KEY);
  const known: AgentProvider[] = ["moonshot", "wafer", "wafer-fast", "deepseek", "deepseek-pro"];
  return known.includes(raw as AgentProvider) ? (raw as AgentProvider) : "anthropic";
}

export function setAgentProvider(next: AgentProvider) {
  write(PROVIDER_KEY, next);
}

/**
 * How a new agent is shown: the chat view (default) or its terminal. Brands
 * without a chat adapter always get the terminal (`agentChat/transport`).
 */
export function agentTransport(): Transport {
  return read(TRANSPORT_KEY) === "terminal" ? "terminal" : "chat";
}

export function setAgentTransport(next: Transport) {
  // Chat is the default: store nothing for it.
  write(TRANSPORT_KEY, next === "terminal" ? "terminal" : "");
}

const HOST_KEY = "trace.agentHost";

/** Where ticket agents run when nothing says otherwise. This machine unless set;
 * only Claude runs in a sandbox, and the repo needs a GitHub origin. */
export function agentHost(): RunsOn {
  return read(HOST_KEY) === "vercel" ? "vercel" : "local";
}

export function setAgentHost(next: RunsOn) {
  write(HOST_KEY, next === "vercel" ? "vercel" : "");
}

/** The default model, or undefined to use the CLI's own default. */
export function agentModel(): string | undefined {
  return read(MODEL_KEY).trim() || undefined;
}

/** The model setting as typed, for the Settings input. */
export function agentModelRaw(): string {
  return read(MODEL_KEY);
}

export function setAgentModel(next: string) {
  write(MODEL_KEY, next.trim());
}

/** Extra CLI flags, split on whitespace (e.g. --dangerously-skip-permissions). */
export function agentArgs(): string[] {
  const raw = read(ARGS_KEY).trim();
  return raw ? raw.split(/\s+/) : [];
}

const KICKOFF_KEY = "trace.kickoffPrompt";

/** Default brief sent when an agent is started straight from the board. */
export const DEFAULT_KICKOFF_PROMPT =
  "Work on {tracker} ticket {key}: {summary}\n\nTicket description:\n{description}\n\n" +
  "Recent conversation:\n{comments}\n\n" +
  "Please implement this ticket. Ask if anything is ambiguous.";

/** The kickoff template as typed ("" = default), for the Settings input. */
export function kickoffPromptRaw(): string {
  return read(KICKOFF_KEY);
}

/** The effective kickoff template ({tracker}/{key}/{summary}/{description}/{comments}). */
export function kickoffPromptTemplate(): string {
  return read(KICKOFF_KEY).trim() || DEFAULT_KICKOFF_PROMPT;
}

export function setKickoffPrompt(next: string) {
  write(KICKOFF_KEY, next.trim());
}

const AUTO_START_KEY = "trace.autoStartOnMove";

/** Whether dragging a card to In Progress auto-starts its agent. Default off
 * — automation that spawns agents (and spends tokens) should be opted into. */
export function autoStartOnMove(): boolean {
  return read(AUTO_START_KEY) === "1";
}

export function setAutoStartOnMove(on: boolean) {
  write(AUTO_START_KEY, on ? "1" : "");
}

/** Whether a working→waiting flip fires a native notification. Default on. */
export function notifyOnWaiting(): boolean {
  return read(NOTIFY_WAITING_KEY) !== "0";
}

export function setNotifyOnWaiting(on: boolean) {
  // On is the default — store nothing rather than a redundant "1".
  write(NOTIFY_WAITING_KEY, on ? "" : "0");
}

/** The extra-args setting as typed, for the Settings input. */
export function agentArgsRaw(): string {
  return read(ARGS_KEY);
}

export function setAgentArgs(next: string) {
  write(ARGS_KEY, next.trim());
}

/**
 * Whether a sound plays when an agent needs you. Off by default — a noise
 * nobody asked for is worse than no noise.
 */
export function notifySoundOn(): boolean {
  return read(NOTIFY_SOUND_ON_KEY) === "1";
}

export function setNotifySoundOn(on: boolean) {
  write(NOTIFY_SOUND_ON_KEY, on ? "1" : "");
}

/**
 * The sound file to play: an absolute path, from the macOS sound folders or one
 * the user picked (`commands::sound`). Kept even while the sound is off, so
 * turning it back on returns to their choice.
 */
export function notifySoundPath(): string {
  return read(NOTIFY_SOUND_KEY).trim();
}

export function setNotifySoundPath(path: string) {
  write(NOTIFY_SOUND_KEY, path.trim());
}

const CHAT_SLEEP_KEY = "trace.chatSleepMinutes";

/** The choices Settings offers for putting idle chat agents to sleep; 0 is never. */
export const CHAT_SLEEP_CHOICES = [0, 10, 30, 60] as const;

/**
 * Minutes a chat agent sits Ready before its process is ended to give back its
 * memory (`agentChat/sleep.ts`); 0 never. Default 30: long enough that an agent
 * you're talking to never sleeps, short enough that a day's idle agents don't
 * hold gigabytes. It wakes with the next message, so asleep is still Ready.
 */
export function chatSleepMinutes(): number {
  const raw = read(CHAT_SLEEP_KEY);
  const n = raw === "" ? 30 : Number(raw);
  return Number.isFinite(n) && n >= 0 ? n : 30;
}

export function setChatSleepMinutes(minutes: number) {
  // The default is stored as nothing, so a later default change reaches it.
  write(CHAT_SLEEP_KEY, minutes === 30 ? "" : String(minutes));
}
