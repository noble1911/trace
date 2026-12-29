import { useAgentChatStore } from "@/domains/agentChat/store";
import type { JournalRow } from "@/domains/agentChat/types";
import { rememberedIssueTitle } from "@/domains/board/issueBoards";
import { useBoardStore } from "@/domains/board/store";
import { useLiveStore } from "@/domains/live/store";
import { workspaceTitle } from "@/domains/sessions/agentRoster";
import { useSessionsStore } from "@/domains/sessions/store";
import { type PhoneAlertKind, phoneAlert } from "@/ipc/phones";
import { isSomeoneHere } from "./desk";
import { stillRunning } from "./leftRunning";
import { phonesOn } from "./store";

/** The hook that says what an agent asked, or its last words, can land just after the
 *  one that raised the alert. */
const SETTLE_MS = 150;

/** The agent's last words in a chat. */
export function lastSaid(rows: readonly JournalRow[]): string | null {
  for (let i = rows.length - 1; i >= 0; i--) {
    const body = rows[i].body;
    if (body.kind === "message" && body.role === "assistant" && !body.parentCallId) {
      return body.text.trim() || null;
    }
  }
  return null;
}

interface News {
  kind: PhoneAlertKind;
  text: string;
}

function newsOf(workspaceId: string, needsYou: boolean, left?: readonly string[]): News {
  const info = useLiveStore.getState().info[workspaceId];
  if (needsYou) {
    const ask = info?.ask;
    if (!ask) return { kind: "input", text: "It needs you to continue." };
    return { kind: ask.kind, text: [ask.label, ask.detail].filter(Boolean).join(": ") };
  }
  const rows = useAgentChatStore.getState().journals[workspaceId]?.rows ?? [];
  const said = lastSaid(rows) ?? info?.lastMessage ?? "Its turn is finished.";
  // A chat agent says what it left running itself.
  const chat = useAgentChatStore.getState().info[workspaceId]?.background ?? [];
  const running = stillRunning(left ?? chat.map((t) => t.description));
  return running
    ? { kind: "stillRunning", text: `${said}\n\n${running}` }
    : { kind: "finished", text: said };
}

/**
 * Tell the paired phones an agent needs someone, or finished. Same moments as the
 * desktop's own notification (`board/waitingNotify`), whatever its switches say: a phone
 * has its own. Not while someone is at this computer with that agent open. One moment is
 * only a phone's: a terminal agent that finished with just `left` still running.
 */
export function alertPhones(
  workspaceId: string,
  needsYou: boolean,
  left?: readonly string[]
): void {
  if (!phonesOn()) return;
  const sessions = useSessionsStore.getState();
  const board = useBoardStore.getState();
  const isOpen = board.selectedIssueKey === workspaceId || sessions.selectedAgentId === workspaceId;
  if (isOpen && isSomeoneHere()) return;
  setTimeout(() => {
    if (!useBoardStore.getState().runningAgents.has(workspaceId)) return;
    const title =
      workspaceTitle(sessions.sessions, workspaceId) ??
      rememberedIssueTitle(workspaceId) ??
      workspaceId;
    const { kind, text } = newsOf(workspaceId, needsYou, left);
    void phoneAlert(workspaceId, title, kind, text).catch(() => {});
  }, SETTLE_MS);
}
