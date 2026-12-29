import { notifyOnWaiting, notifySoundOn, notifySoundPath } from "@/domains/agent/defaults";
import { clearAsk } from "@/domains/live/sync";
import { alertPhones } from "@/domains/phones/alert";
import { isFinishedForPhones } from "@/domains/phones/leftRunning";
import { isScheduledRun } from "@/domains/schedules/ids";
import { workspaceTitle } from "@/domains/sessions/agentRoster";
import { useSessionsStore } from "@/domains/sessions/store";
import type { AgentTurn } from "@/ipc/events";
import { forgetNotificationTarget, notify } from "@/ipc/notify";
import { playNotifySound } from "@/ipc/sound";
import { alertToast, forgetAlertToast } from "./alertToast";
import { useBoardStore } from "./store";

/**
 * Turn-boundary detection for a running agent: when its PTY output goes quiet,
 * flip the status pill to "waiting" and — at most once per turn — fire the
 * native notification.
 *
 * Claude agents also report their turns through hooks (`agent-turn`), which
 * sharpen that guess: quiet while background agents/workflows are still running
 * is "busy", not "needs you"; a permission prompt is "needs you" straight away.
 *
 * This lives beside the board store, not inside it: the store owns state, this
 * owns the timers and the "is this worth interrupting the user for?" policy.
 * The `./store` import is circular by design — both sides only reach for the
 * other from inside a function, never at module scope.
 */

// The status pill flips after a short gap so the board feels live.
const WAITING_AFTER_MS = 1800;

// Notifications wait far longer than the pill does. Claude's TUI animates while
// it works (spinner + elapsed counter), so a stream this quiet really has
// finished its turn — whereas the pill's 1.8s threshold also trips on the pauses
// between tool calls, which is what used to fire notifications mid-turn.
const NOTIFY_AFTER_MS = 8000;

/**
 * A timer that output keeps pushing back. Output arrives many times a second, so
 * rather than cancel and set a timer per chunk, output moves `due` and the timer,
 * when it fires early, sets itself again for what's left.
 */
interface Deferred {
  handle: ReturnType<typeof setTimeout>;
  due: number;
  run: (workspaceId: string) => void;
}

const waitingTimers = new Map<string, Deferred>();
const notifyTimers = new Map<string, Deferred>();

/**
 * Workspaces whose next finished turn is worth a notification. Only the user
 * giving an agent work arms one — typing into its terminal, an orchestrator
 * broadcast, or starting it — and firing consumes it. Output must never re-arm:
 * an idle Claude TUI repaints itself (status line, hook output, the SIGWINCH
 * repaint from opening the session), and counting a repaint as a fresh turn is
 * what made sessions the user hadn't touched notify again and again.
 */
const armed = new Set<string>();

/**
 * Background tasks (agents, shells, workflows) a workspace was still waiting on
 * when its last turn ended. While any are pending, going quiet isn't the turn
 * handing back to the user — the agent wakes itself as they report.
 */
const backgroundPending = new Map<string, number>();

/** What's left running, when that's only shells and monitors (`AgentTurn.leftRunning`). */
const leftRunning = new Map<string, readonly string[]>();

/** Workspaces whose phones have heard that this turn finished, with those still running. */
const phonesTold = new Set<string>();

/** Workspaces blocked on a human (permission prompt, …) until the user acts. */
const askingForHuman = new Set<string>();

function busyInBackground(workspaceId: string): boolean {
  return (backgroundPending.get(workspaceId) ?? 0) > 0 && !askingForHuman.has(workspaceId);
}

function clearTimer(timers: Map<string, Deferred>, workspaceId: string) {
  const t = timers.get(workspaceId);
  if (t) {
    clearTimeout(t.handle);
    timers.delete(workspaceId);
  }
}

/** Run `run` for `workspaceId` once `ms` from now, replacing any timer it has. */
function schedule(
  timers: Map<string, Deferred>,
  workspaceId: string,
  ms: number,
  run: (workspaceId: string) => void
) {
  clearTimer(timers, workspaceId);
  const due = Date.now() + ms;
  const fire = (): void => {
    const left = entry.due - Date.now();
    if (left > 0) {
      entry.handle = setTimeout(fire, left);
      return;
    }
    timers.delete(workspaceId);
    entry.run(workspaceId);
  };
  const entry: Deferred = { handle: setTimeout(fire, ms), due, run };
  timers.set(workspaceId, entry);
}

/** `schedule`, but a timer already set for the same `run` is only pushed back. */
function defer(
  timers: Map<string, Deferred>,
  workspaceId: string,
  ms: number,
  run: (workspaceId: string) => void
) {
  const t = timers.get(workspaceId);
  if (t && t.run === run) t.due = Date.now() + ms;
  else schedule(timers, workspaceId, ms, run);
}

/** The user gave this workspace work — its next quiet stretch may notify. */
export function armWaitingNotify(workspaceId: string): void {
  armed.add(workspaceId);
  phonesTold.delete(workspaceId);
  askIsOver(workspaceId);
}

/**
 * Whatever the agent asked no longer stands. Doesn't arm a notification: this also
 * runs for prompts nobody typed (an agent's own scheduled wake-up, say).
 */
export function askIsOver(workspaceId: string): void {
  forgetAlertToast(workspaceId);
  askingForHuman.delete(workspaceId);
  clearAsk(workspaceId);
  forgetNotificationTarget(workspaceId);
}

/**
 * The user waved this agent away: out of "Needs you" until it next asks for something.
 * Their way out when trace can't tell: pressing Esc on a dialog fires no hook at all, so
 * from Remote Control a dismissed question would otherwise stay until the next prompt.
 * It doesn't answer anything, so an agent really waiting on a dialog is still waiting.
 */
export function dismissAsk(workspaceId: string): void {
  askIsOver(workspaceId);
  useBoardStore.getState().ackWaiting(workspaceId);
}

/** A workspace's turn signals, carried across a page reload (`live/reloadMemory`). */
export interface TurnMemory {
  armed: boolean;
  backgroundTasks: number;
  askingForHuman: boolean;
}

export function turnMemory(workspaceId: string): TurnMemory {
  return {
    armed: armed.has(workspaceId),
    backgroundTasks: backgroundPending.get(workspaceId) ?? 0,
    askingForHuman: askingForHuman.has(workspaceId),
  };
}

/** Put them back as they were: unlike `armWaitingNotify`, this says nobody did anything. */
export function restoreTurnMemory(workspaceId: string, memory: TurnMemory): void {
  if (memory.armed) armed.add(workspaceId);
  if (memory.backgroundTasks > 0) backgroundPending.set(workspaceId, memory.backgroundTasks);
  if (memory.askingForHuman) askingForHuman.add(workspaceId);
}

/**
 * The agent says nothing runs in the background any more. A chat agent says so
 * in its session info, which knows of background work ended without a turn (an
 * interrupt, a stopped subagent) that no Stop hook will report.
 */
export function settleBackground(workspaceId: string): void {
  backgroundPending.delete(workspaceId);
  leftRunning.delete(workspaceId);
}

/** Forget a workspace entirely (agent stopped or exited): arming + timers. */
export function cancelWaitingWatch(workspaceId: string): void {
  forgetAlertToast(workspaceId);
  armed.delete(workspaceId);
  settleBackground(workspaceId);
  phonesTold.delete(workspaceId);
  askingForHuman.delete(workspaceId);
  clearTimer(waitingTimers, workspaceId);
  clearTimer(notifyTimers, workspaceId);
}

/** Quiet long enough for the pill: the agent is waiting. */
function quietForPill(workspaceId: string) {
  if (busyInBackground(workspaceId)) return;
  useBoardStore.getState().setActivity(workspaceId, "waiting");
  refreshPrsFor(workspaceId);
}

/** Quiet long enough to notify. */
function quietForNotify(workspaceId: string) {
  // Checked before the arming is consumed: the notification belongs to the
  // turn that finishes once the background work is done.
  if (busyInBackground(workspaceId)) {
    // A phone hears now if that's a dev server, which may never be done.
    const left = leftRunning.get(workspaceId);
    if (isFinishedForPhones(left, armed.has(workspaceId), phonesTold.has(workspaceId))) {
      phonesTold.add(workspaceId);
      alertPhones(workspaceId, false, left);
    }
    return;
  }
  maybeNotifyWaiting(workspaceId);
}

/**
 * Called for every burst of output: push back the two quiet timers. Later output
 * pushes them again, so only the *last* burst of a turn gets to fire them.
 */
export function watchForQuiet(workspaceId: string): void {
  defer(waitingTimers, workspaceId, WAITING_AFTER_MS, quietForPill);
  defer(notifyTimers, workspaceId, NOTIFY_AFTER_MS, quietForNotify);
}

/** How long a chat agent's finished turn waits before notifying: a stop right behind it cancels it. */
const TURN_OVER_NOTIFY_MS = 800;

/**
 * A chat agent's turn ended — its own report, not a guess from quiet output
 * (`agentChat/liveBridge`). The pill flips now; the notification follows
 * unless the agent stops first (a stop clears the timers).
 */
export function noteTurnOver(workspaceId: string): void {
  clearTimer(waitingTimers, workspaceId);
  clearTimer(notifyTimers, workspaceId);
  if (busyInBackground(workspaceId)) return;
  useBoardStore.getState().setActivity(workspaceId, "waiting");
  refreshPrsFor(workspaceId);
  schedule(notifyTimers, workspaceId, TURN_OVER_NOTIFY_MS, maybeNotifyWaiting);
}

/** An agent's hook-reported turn event (see `AgentTurn`). */
export function noteAgentTurn(turn: AgentTurn): void {
  const { workspaceId, event, backgroundTasks } = turn;
  if (event === "stop") {
    if (turn.leftRunning?.length) leftRunning.set(workspaceId, turn.leftRunning);
    else leftRunning.delete(workspaceId);
    const wasPending = backgroundPending.has(workspaceId);
    if (backgroundTasks > 0) {
      backgroundPending.set(workspaceId, backgroundTasks);
      // A slow Stop hook can land after the pill already flipped: it's busy.
      if (!askingForHuman.has(workspaceId)) {
        useBoardStore.getState().setActivity(workspaceId, "working");
      }
    } else if (wasPending) {
      backgroundPending.delete(workspaceId);
      // The quiet timers may have lapsed (and been skipped) while the Stop hook
      // ran — restart them so this finished turn still counts.
      watchForQuiet(workspaceId);
    }
    return;
  }
  askingForHuman.add(workspaceId);
  useBoardStore.getState().setActivity(workspaceId, "waiting");
  maybeNotifyNeedsInput(workspaceId);
}

/** Claude is blocked on a permission prompt (its own or a background worker's). */
function maybeNotifyNeedsInput(workspaceId: string) {
  if (isScheduledRun(workspaceId)) return;
  // News whether or not the user armed this turn — but it stands in for the
  // turn's quiet-timer notification rather than adding a second one.
  armed.delete(workspaceId);
  alertPhones(workspaceId, true);
  alertUnlessWatching(
    workspaceId,
    (title) => `${title} needs you`,
    "The agent is asking for permission to continue."
  );
}

/** Notify that an agent finished its turn — unless the user is watching it. */
function maybeNotifyWaiting(workspaceId: string) {
  // Plain shells (`term:`) are always "waiting"; only agents are news. Scheduled
  // runs announce their own outcome (`schedules/hooks/useScheduleEvents`) — their
  // pauses between tool calls aren't news to anyone.
  if (workspaceId.startsWith("term:") || isScheduledRun(workspaceId)) return;
  // One notification per turn. The arming is consumed even when we go on to stay
  // quiet below, so a turn the user already saw can't resurface on a later
  // repaint — it takes new input from them to arm the next one.
  if (!armed.delete(workspaceId)) return;
  if (!phonesTold.has(workspaceId)) alertPhones(workspaceId, false);
  alertUnlessWatching(workspaceId, (title) => `${title} is ready`, "The agent finished its turn.");
}

/**
 * Ping the user about `workspaceId` — unless they're already watching it. The
 * notification and the sound are separate switches for the same moment, so
 * either can be on alone; either way a toast in trace names the agent.
 */
function alertUnlessWatching(
  workspaceId: string,
  headline: (title: string) => string,
  body: string
) {
  if (!notifyOnWaiting() && !notifySoundOn()) return;
  const { runningAgents, selectedIssueKey } = useBoardStore.getState();
  if (!runningAgents.has(workspaceId)) return;
  const sessions = useSessionsStore.getState();
  // "Watching" is per *agent*, not per session: a session can have several agent
  // tabs and only the one in view counts as seen (`selectedAgentId`).
  const watching =
    document.hasFocus() &&
    (selectedIssueKey === workspaceId || sessions.selectedAgentId === workspaceId);
  if (watching) return;
  playAlertSound();
  // Resolves companion agents too ("Refactor auth · codex"), which otherwise
  // would have announced themselves as a bare workspace id.
  const title = workspaceTitle(sessions.sessions, workspaceId) ?? workspaceId;
  // In trace too, so what the sound was about is on screen, not only in a banner.
  alertToast(workspaceId, headline(title));
  if (!notifyOnWaiting()) return;
  void notify(headline(title), body, workspaceId);
}

/** The configured sound, if any. Best-effort: silence never breaks an alert. */
export function playAlertSound(): void {
  if (!notifySoundOn()) return;
  const path = notifySoundPath();
  if (path) void playNotifySound(path).catch(() => {});
}

/** An agent finishing its turn may have just raised or merged a PR via gh —
 * re-check the issue's dev-status so badges don't go stale. */
function refreshPrsFor(workspaceId: string) {
  if (workspaceId.startsWith("term:")) return;
  const { data, refreshIssuePrs } = useBoardStore.getState();
  const issue = data?.issues.find((i) => i.key === workspaceId);
  if (issue) void refreshIssuePrs(issue.key, issue.id);
}

// A hot update would leave subscribers on a stale copy of this state, so reload instead.
import.meta.hot?.accept(() => location.reload());
