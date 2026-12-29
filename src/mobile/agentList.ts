import type { PhoneAgent } from "@/ipc/phones";

// Which agents a computer's list shows, and in what order. Pure, so it's tested.

export type ListFilter = "all" | "sessions" | "tickets";

export interface AgentSection {
  title: string;
  agents: PhoneAgent[];
}

const isTicket = (a: PhoneAgent) => a.kind === "ticket";
const isStopped = (a: PhoneAgent) => a.light === "stopped";

/** The latest to change first, then by name. */
function byChange(a: PhoneAgent, b: PhoneAgent): number {
  const at = (x: PhoneAgent) => x.since ?? x.createdAt ?? 0;
  return at(b) - at(a) || a.title.localeCompare(b.title);
}

function matches(agent: PhoneAgent, words: string[]): boolean {
  const text = [agent.title, agent.repo, agent.agent, isTicket(agent) && agent.workspaceId]
    .filter(Boolean)
    .join(" ")
    .toLowerCase();
  return words.every((w) => text.includes(w));
}

/**
 * The agents by what they need of you. Unlike the desktop's lists, where a row keeps its
 * place, one moves as its state changes: on a phone the top is what you see.
 */
export function sectionsOf(
  agents: readonly PhoneAgent[],
  filter: ListFilter,
  search: string
): AgentSection[] {
  const words = search.toLowerCase().split(/\s+/).filter(Boolean);
  const shown = agents
    .filter((a) => filter === "all" || isTicket(a) === (filter === "tickets"))
    .filter((a) => matches(a, words))
    .sort(byChange);
  const needs = shown.filter((a) => a.light === "attention");
  const working = shown.filter((a) => a.light === "working");
  const rest = shown.filter((a) => !needs.includes(a) && !working.includes(a));
  return [
    { title: "Needs you", agents: needs },
    { title: "Working", agents: working },
    {
      title: "Ready and stopped",
      agents: [...rest.filter((a) => !isStopped(a)), ...rest.filter(isStopped)],
    },
  ].filter((s) => s.agents.length > 0);
}

export interface AgentSummary {
  /** "2 need you", or null when nothing does. */
  needs: string | null;
  /** The rest: "3 working · 4 ready". */
  rest: string | null;
}

/** What a computer's agents are up to, in a line. Ready ones only count when there's room. */
export function summaryOf(agents: readonly PhoneAgent[]): AgentSummary {
  const count = (light: string) => agents.filter((a) => a.light === light).length;
  const [needs, working, ready] = [count("attention"), count("working"), count("ready")];
  const rest = [
    working > 0 && `${working} working`,
    ready > 0 && !(needs && working) && `${ready} ready`,
  ].filter(Boolean);
  if (!needs && rest.length === 0) {
    return { needs: null, rest: agents.length > 0 ? "Nothing running" : "No agents yet" };
  }
  return {
    needs: needs > 0 ? `${needs} ${needs === 1 ? "needs" : "need"} you` : null,
    rest: rest.join(" · ") || null,
  };
}

/** When a computer was last heard from: a time today, a day this week, else a date. */
export function lastSeen(at: number, now: number, locale?: string): string {
  const then = new Date(at);
  const show = (options: Intl.DateTimeFormatOptions) =>
    new Intl.DateTimeFormat(locale, options).format(then);
  if (then.toDateString() === new Date(now).toDateString()) {
    return show({ hour: "2-digit", minute: "2-digit" });
  }
  const days = (now - at) / 86_400_000;
  return days < 6 ? show({ weekday: "long" }) : show({ day: "numeric", month: "short" });
}
