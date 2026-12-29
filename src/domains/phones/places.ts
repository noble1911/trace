import { agentCli } from "@/domains/agent/defaults";
import { lastSessionStart } from "@/domains/sessions/sessionDefaults";
import { useSetupStore } from "@/domains/setup/store";
import type { AgentCli } from "@/ipc/agent";
import type { PhonePlaces } from "@/ipc/phoneBoards";
import { listRepos } from "@/ipc/repos";
import { repoNamesByUse } from "./repoNames";

const AGENTS: AgentCli[] = ["claude", "codex"];

/** The agents to offer: all but one the setup checks found missing. Before they've run,
 * every one, as the desktop's own dialog does. */
export function agentsHere(): AgentCli[] {
  const { checks } = useSetupStore.getState();
  return AGENTS.filter((cli) => checks?.find((c) => c.id === cli)?.ok !== false);
}

/** Where a phone can start a session, and with what. */
export async function places(): Promise<PhonePlaces> {
  const agents = agentsHere();
  const wanted = agentCli();
  return {
    repos: repoNamesByUse(await listRepos(), lastSessionStart().place),
    agents,
    defaultAgent: agents.includes(wanted) ? wanted : (agents[0] ?? wanted),
  };
}
