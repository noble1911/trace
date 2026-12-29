import type { PhoneAgent } from "@/ipc/phones";

// Which agents the list shows, and in what order. Pure, so it's tested.

export type ListFilter = "all" | "attention" | "running";

export interface AgentSections {
  running: PhoneAgent[];
  stopped: PhoneAgent[];
}

const isRunning = (a: PhoneAgent) => a.light !== "stopped";

/** Newest first, then by name, so a change of state never moves a row. */
function byAge(a: PhoneAgent, b: PhoneAgent): number {
  return (b.createdAt ?? 0) - (a.createdAt ?? 0) || a.title.localeCompare(b.title);
}

function matches(agent: PhoneAgent, words: string[]): boolean {
  const text = [agent.title, agent.repo, agent.agent, agent.kind === "ticket" && agent.workspaceId]
    .filter(Boolean)
    .join(" ")
    .toLowerCase();
  return words.every((w) => text.includes(w));
}

/** The agents to list, running ones first. Only starting or stopping one moves it. */
export function sectionsOf(
  agents: readonly PhoneAgent[],
  filter: ListFilter,
  search: string
): AgentSections {
  const words = search.toLowerCase().split(/\s+/).filter(Boolean);
  const shown = agents
    .filter((a) => filter === "all" || isRunning(a))
    .filter((a) => filter !== "attention" || a.light === "attention")
    .filter((a) => matches(a, words))
    .sort(byAge);
  return {
    running: shown.filter(isRunning),
    stopped: shown.filter((a) => !isRunning(a)),
  };
}

export function countOf(agents: readonly PhoneAgent[], filter: ListFilter): number {
  const { running, stopped } = sectionsOf(agents, filter, "");
  return running.length + stopped.length;
}

/** The one line under a row's name: what it says it's doing, asks, or last said. */
export function lineOf(agent: PhoneAgent): string | null {
  const text =
    agent.light === "attention"
      ? agent.ask?.detail
      : agent.light === "working"
        ? agent.update
        : (agent.lastMessage ?? agent.update);
  return text?.replace(/\s+/g, " ").trim() || null;
}
