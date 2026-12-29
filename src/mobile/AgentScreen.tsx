import { useState } from "react";
import { I } from "@/components/Icon";
import { type MenuItem, MoreTrigger, PopMenu } from "@/components/PopMenu";
import { StatusLight } from "@/components/StatusLight";
import type { AgentRef } from "@/ipc/mobile";
import type { PhoneAgent } from "@/ipc/phones";
import { factsOf, lightOf } from "./AgentRow";
import { askAgent } from "./actions";
import { Bar } from "./Bar";
import { MachineNotice } from "./Notices";
import { RemoteChat } from "./RemoteChat";
import { useAgent, useMachine } from "./store";
import { TerminalAgent } from "./TerminalAgent";

/** One agent: read it, answer it, write to it, start and stop it. */
export function AgentScreen({ agent }: { agent: AgentRef }) {
  const machine = useMachine(agent.address);
  const entry = useAgent(agent);
  const isUp = machine?.status === "connected";
  if (!entry) {
    return (
      <div className="mo-screen">
        <Bar title="Agent" />
        <div className="mo-pad">
          <div className="ib-empty">
            {machine?.isListed ? "This agent isn't there any more." : "Reading this agent…"}
          </div>
        </div>
      </div>
    );
  }
  const light = lightOf(entry);
  return (
    <div className="mo-screen">
      <Bar title={entry.title} detail={factsOf(entry)}>
        <StatusLight light={light} variant="pill" />
        <AgentActions agent={agent} entry={entry} isUp={isUp} />
      </Bar>
      {machine && <MachineNotice machine={machine} />}
      {entry.transport === "chat" ? (
        <RemoteChat agent={agent} isUp={isUp} isStopped={light === "stopped"} />
      ) : (
        <TerminalAgent agent={agent} entry={entry} isUp={isUp} />
      )}
    </div>
  );
}

function AgentActions({
  agent,
  entry,
  isUp,
}: {
  agent: AgentRef;
  entry: PhoneAgent;
  isUp: boolean;
}) {
  const [doing, setDoing] = useState<string | null>(null);
  const run = (word: string, type: "start" | "stop" | "interrupt") => async () => {
    setDoing(word);
    await askAgent(agent, type);
    setDoing(null);
  };
  if (entry.light === "stopped") {
    return (
      <button
        type="button"
        className="btn"
        disabled={!isUp || doing !== null}
        onClick={() => void run("Starting…", "start")()}
      >
        <I.Play size={14} /> {doing ?? "Start"}
      </button>
    );
  }
  const items: MenuItem[] = [
    {
      label: "Stop its turn",
      detail: "It stays running, ready for a message",
      disabled: !isUp || entry.light === "ready",
      onSelect: () => void run("Stopping…", "interrupt")(),
    },
    {
      label: "Stop the agent",
      detail: "Its conversation is kept, and it can be started again",
      disabled: !isUp || doing !== null,
      onSelect: () => void run("Stopping…", "stop")(),
    },
  ];
  return (
    <PopMenu
      trigger={({ open, toggle }) => (
        <MoreTrigger toggle={toggle} open={open} label="More actions" className="ghost" />
      )}
      sections={[{ items }]}
    />
  );
}
