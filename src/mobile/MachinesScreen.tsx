import { I } from "@/components/Icon";
import { IconButton } from "@/components/IconButton";
import { mostUrgent } from "@/domains/live/light";
import type { MobileMachine } from "@/ipc/mobile";
import { lightOf } from "./AgentRow";
import { lastSeen, summaryOf } from "./agentList";
import { Bar } from "./Bar";
import { AlertNotice } from "./Notices";
import { go } from "./nav";
import { useMobile } from "./store";
import { UpdateNotice } from "./UpdateNotice";

/** The first screen: your computers, and what needs you on each before you open it. */
export function MachinesScreen() {
  const machines = useMobile((s) => s.machines);
  const pick = useMobile((s) => s.pick);
  return (
    <div className="mo-screen">
      <Bar title="Your machines" isFirst>
        <IconButton label="Settings" className="ghost" onClick={() => go({ name: "computers" })}>
          <I.Settings size={16} />
        </IconButton>
      </Bar>
      <AlertNotice />
      <UpdateNotice />
      <div className="mo-page">
        {machines.map((m) => (
          <MachineButton
            key={m.address}
            machine={m}
            onOpen={() => {
              pick(m.address);
              go({ name: "agents" });
            }}
          />
        ))}
        <button type="button" className="btn mo-wide" onClick={() => go({ name: "addMachine" })}>
          <I.Plus size={14} /> Add a machine
        </button>
      </div>
    </div>
  );
}

function MachineButton({ machine: m, onOpen }: { machine: MobileMachine; onOpen: () => void }) {
  const isDown = m.status === "down";
  return (
    <button type="button" className={`mo-machine${isDown ? " down" : ""}`} onClick={onOpen}>
      <I.Computer size={16} />
      <span className="mo-agent-text">
        <span className="mo-agent-title">{m.name}</span>
        <MachineLine machine={m} />
      </span>
      {m.status === "connected" && m.isListed && <UrgentDot machine={m} />}
    </button>
  );
}

/** The light most worth your attention there. */
function UrgentDot({ machine }: { machine: MobileMachine }) {
  const light = mostUrgent(machine.agents.map(lightOf));
  return <span className={`light-dot ${light}`} aria-hidden="true" />;
}

/** "2 need you · 3 working", or why there's nothing newer to say. */
export function MachineLine({ machine: m }: { machine: MobileMachine }) {
  if (m.status === "connecting") return <span className="mo-agent-facts">Connecting…</span>;
  if (m.status === "down") {
    const seen = m.lastSeen === null ? null : lastSeen(m.lastSeen, Date.now());
    return (
      <span className="mo-agent-facts">
        {["Can't reach it", seen && `last seen ${seen}`].filter(Boolean).join(" · ")}
      </span>
    );
  }
  if (!m.isListed) return <span className="mo-agent-facts">Reading its agents…</span>;
  const { needs, rest } = summaryOf(m.agents);
  return (
    <span className="mo-agent-facts">
      {needs && <span className="mo-needs">{needs}</span>}
      {needs && rest && " · "}
      {rest}
    </span>
  );
}
