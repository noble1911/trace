import { runsAsChat, sendToAgent } from "@/domains/agentChat/deliver";
import { stopFromOutside } from "@/domains/agentChat/switch";
import { useBoardStore } from "@/domains/board/store";
import { choicesFor, choose, reply } from "@/domains/live/answer";
import { useLiveStore } from "@/domains/live/store";
import { isScheduledRun } from "@/domains/schedules/ids";
import { agentWorkspaceIds } from "@/domains/sessions/agentRoster";
import { launchAgentOf } from "@/domains/sessions/launch";
import { useSessionsStore } from "@/domains/sessions/store";
import { sendAgentInput } from "@/ipc/agent";
import { answerChatPrompt, interruptChatAgent } from "@/ipc/agentChat";
import type { AskedByPhone, PhoneAction } from "@/ipc/phones";
import { askId } from "./roster";
import { runWindowAction } from "./windowActions";

// What a paired phone asks this window to do. Each goes through the function the
// desktop's own button uses, so the board, Fleet and the activity log see it the same.
// A thrown error is the sentence the phone shows.

const ESC = "\x1b";

const isRunning = (id: string) => useBoardStore.getState().runningAgents.has(id);

/**
 * Start a stopped agent on the conversation it had, handing it `message` if there is one:
 * passed to the start itself, since one typed before the agent's prompt is up is lost.
 */
async function start(workspaceId: string, message?: string): Promise<void> {
  if (isRunning(workspaceId)) return;
  if (isScheduledRun(workspaceId)) throw new Error("A scheduled run starts from its prompt.");
  const session = useSessionsStore
    .getState()
    .sessions.find((s) => !s.archivedAt && agentWorkspaceIds(s).includes(workspaceId));
  if (session) {
    await launchAgentOf(session, workspaceId, message);
    return;
  }
  // Loaded when it's needed, as the board does: `launch` imports the board's store.
  const { launchIssueAgent } = await import("@/domains/agent/launch");
  await launchIssueAgent(workspaceId, { message });
  if (message) useBoardStore.getState().noteUserTurn(workspaceId);
}

async function send(workspaceId: string, text: string): Promise<void> {
  if (!isRunning(workspaceId)) return start(workspaceId, text);
  if (await runsAsChat(workspaceId)) {
    useBoardStore.getState().noteUserTurn(workspaceId);
    await sendToAgent(workspaceId, text);
    return;
  }
  await reply(workspaceId, text, useLiveStore.getState().info[workspaceId]?.ask?.kind ?? null);
}

async function pick(workspaceId: string, wanted: string, label: string): Promise<void> {
  const info = useLiveStore.getState().info[workspaceId];
  const choice = choicesFor(info?.ask ?? null).find((c) => c.label === label);
  if (!info || askId(info) !== wanted || !choice) throw new Error("That was already answered.");
  await choose(workspaceId, choice);
}

async function interrupt(workspaceId: string): Promise<void> {
  if (await runsAsChat(workspaceId)) await interruptChatAgent(workspaceId);
  else await sendAgentInput(workspaceId, ESC);
}

/** Do it. Resolves once it's done, with what was asked for if anything; rejects with why
 *  it couldn't be. */
export async function runPhoneAction(workspaceId: string, action: PhoneAction): Promise<unknown> {
  if (!workspaceId) return runWindowAction(action);
  if (action.kind === "start") return start(workspaceId);
  if (action.kind === "send") return send(workspaceId, action.text);
  if (!isRunning(workspaceId)) throw new Error("That agent isn't running.");
  switch (action.kind) {
    case "answer":
      return answerChatPrompt(workspaceId, action.requestId, action.answer);
    case "choose":
      return pick(workspaceId, action.askId, action.choice);
    case "interrupt":
      return interrupt(workspaceId);
    case "stop":
      return stopFromOutside(workspaceId);
    default:
      throw new Error("That isn't about an agent.");
  }
}

/** Run what a phone asked and say how it went. */
export async function answerPhone(
  { id, workspaceId, action }: AskedByPhone,
  tell: (id: string, error: string | null, data?: unknown) => Promise<void>
): Promise<void> {
  try {
    const data = await runPhoneAction(workspaceId, action);
    await tell(id, null, data);
  } catch (e) {
    await tell(id, e instanceof Error ? e.message : String(e)).catch(() => {});
  }
}
