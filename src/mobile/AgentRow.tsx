import { StatusLight } from "@/components/StatusLight";
import { ageLabel } from "@/domains/live/light";
import type { AgentLight } from "@/domains/live/types";
import type { PhoneAgent } from "@/ipc/phones";

const LIGHTS: readonly string[] = ["attention", "working", "ready", "stopped"];

/** An agent's light as this app knows it: a newer trace may have one it doesn't. */
export function lightOf(agent: Pick<PhoneAgent, "light">): AgentLight {
  return LIGHTS.includes(agent.light) ? (agent.light as AgentLight) : "ready";
}

/** "trace · Claude", and a ticket's key. */
export function factsOf(agent: PhoneAgent): string {
  const key = agent.kind === "ticket" && agent.title !== agent.workspaceId && agent.workspaceId;
  const kind = agent.kind === "scheduled" && "Scheduled";
  return [key, kind, agent.repo, agent.agent].filter(Boolean).join(" · ");
}

interface AgentRowProps {
  agent: PhoneAgent;
  now: number;
  onOpen: () => void;
}

/** One agent in the list: its name, what it's doing or asks, and for how long. */
export function AgentRow({ agent, now, onOpen }: AgentRowProps) {
  const light = lightOf(agent);
  const ask = light === "attention" ? agent.ask?.label : undefined;
  const update = light === "working" && agent.update?.replace(/\s+/g, " ").trim();
  const key = agent.kind === "ticket" && agent.title !== agent.workspaceId && agent.workspaceId;
  // Nearly all of them are Claude, so only another agent is worth the room.
  const subagents = agent.subagents ?? 0;
  const doing =
    light === "working" && subagents > 0
      ? `${subagents} ${subagents === 1 ? "subagent" : "subagents"}`
      : undefined;
  const facts = [
    agent.pr,
    agent.status,
    agent.kind === "scheduled" && "Scheduled",
    agent.repo,
    agent.agent !== "Claude" && agent.agent,
  ].filter(Boolean);
  return (
    <button type="button" className={`mo-agent ${light}`} onClick={onOpen}>
      <StatusLight light={light} />
      <span className="mo-agent-text">
        <span className="mo-agent-title">{[key, agent.title].filter(Boolean).join(" ")}</span>
        <span className="mo-agent-facts">
          {update || <StatusLight light={light} variant="word" label={ask ?? doing} dotless />}
          {facts.map((fact) => ` · ${fact}`)}
        </span>
      </span>
      {agent.since !== null && light !== "stopped" && (
        <span className="mo-agent-age">{ageLabel(agent.since, now)}</span>
      )}
    </button>
  );
}
