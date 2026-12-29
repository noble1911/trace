import type { AgentRef } from "@/ipc/mobile";
import { useAlerts } from "./alertStore";
import { agentKey, useAgent, useMachine } from "./store";

/** The agents muted from their own ⋯ menu, to hear from again. */
export function MutedAgents() {
  const muted = useAlerts((s) => s.choices?.muted);
  if (!muted?.length) return null;
  return (
    <>
      <h3 className="mo-label">Muted agents</h3>
      {muted.map((agent) => (
        <Muted key={agentKey(agent)} agent={agent} />
      ))}
    </>
  );
}

function Muted({ agent }: { agent: AgentRef }) {
  const mute = useAlerts((s) => s.mute);
  const entry = useAgent(agent);
  const machine = useMachine(agent.address);
  return (
    <div className="mo-setting">
      <span className="mo-grow">
        {entry?.title ?? agent.workspaceId}
        {machine && <span className="mo-meta mo-block">{machine.name}</span>}
      </span>
      <button type="button" className="btn" onClick={() => void mute(agent, false)}>
        Unmute
      </button>
    </div>
  );
}
