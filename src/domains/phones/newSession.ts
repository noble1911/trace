import { fromPhone } from "@/domains/activity/phone";
import { activity } from "@/domains/activity/store";
import { agentCli, agentProvider } from "@/domains/agent/defaults";
import { noteTransport } from "@/domains/agentChat/transport";
import { launchSession } from "@/domains/sessions/launch";
import { useSessionsStore } from "@/domains/sessions/store";
import { titleFromPrompt } from "@/domains/sessions/titleFromPrompt";
import type { AgentCli } from "@/ipc/agent";
import { setWorkspaceTransport } from "@/ipc/agentChat";
import type { PhoneStarted } from "@/ipc/phoneBoards";
import { listRepos } from "@/ipc/repos";
import { createSession } from "@/ipc/session";
import { chatFirst } from "./chatFirst";
import { repoPath } from "./repoNames";

export interface NewSessionAsk {
  repo: string | null;
  agent: string | null;
  prompt: string;
}

function cliFor(agent: string | null): AgentCli {
  if (agent === null) return agentCli();
  if (agent === "claude" || agent === "codex") return agent;
  throw new Error(`This computer has no agent called “${agent}”.`);
}

/**
 * Start a session on a phone's task, in the repo it named or an empty folder of its own.
 * It's the user's own session, as from the desktop's dialog, but it doesn't open here:
 * whoever is at this computer keeps what they were looking at.
 */
export async function newSession(ask: NewSessionAsk, phone: string): Promise<PhoneStarted> {
  const cli = cliFor(ask.agent);
  const repo = ask.repo === null ? null : repoPath(await listRepos(), ask.repo);
  const prompt = ask.prompt.trim();
  const [title, transport] = await Promise.all([titleFromPrompt(prompt), chatFirst(cli)]);
  const session = await createSession(title, cli, repo, agentProvider());
  useSessionsStore.getState().adopt(session);
  activity.log({
    kind: "session-created",
    workspaceId: session.id,
    subject: session.title,
    title: `created session “${session.title}”`,
    data: fromPhone(phone),
  });
  noteTransport(session.id, transport);
  await setWorkspaceTransport(session.id, transport).catch(() => {});
  try {
    await launchSession(session, prompt);
  } catch (e) {
    const why = e instanceof Error ? e.message : String(e);
    throw new Error(`Created the session “${session.title}”, but its agent didn't start: ${why}`);
  }
  return { workspaceId: session.id };
}
