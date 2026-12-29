import { StatusLight } from "@/components/StatusLight";
import { ageLabel } from "@/domains/live/light";
import type { AgentLight } from "@/domains/live/types";
import type { PhoneAgent } from "@/ipc/phones";
import { lineOf } from "./agentList";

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

/** One agent in the list: its name, what state it's in, and the line worth reading. */
export function AgentRow({ agent, now, onOpen }: AgentRowProps) {
  const light = lightOf(agent);
  const line = lineOf(agent);
  const age = agent.since && light !== "stopped" ? ageLabel(agent.since, now) : undefined;
  return (
    <button type="button" className={`mo-agent ${light}`} onClick={onOpen}>
      <span className="mo-agent-top">
        <span className="mo-agent-title">{agent.title}</span>
        <StatusLight
          light={light}
          variant="word"
          label={light === "attention" ? agent.ask?.label : undefined}
          age={age}
        />
      </span>
      {line && <span className="mo-agent-line">{line}</span>}
      <span className="mo-agent-facts">{factsOf(agent)}</span>
    </button>
  );
}
