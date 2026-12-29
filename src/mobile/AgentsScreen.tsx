import { useMemo, useState } from "react";
import { FilterChip } from "@/components/FilterChip";
import { I } from "@/components/Icon";
import { IconButton } from "@/components/IconButton";
import { useNow } from "@/domains/agentChat/hooks/useNow";
import type { MobileMachine } from "@/ipc/mobile";
import type { PhoneAgent } from "@/ipc/phones";
import { AgentRow } from "./AgentRow";
import { countOf, type ListFilter, sectionsOf } from "./agentList";
import { Bar } from "./Bar";
import { AlertNotice, MachineNotice } from "./Notices";
import { go } from "./nav";
import { useMobile, useShownMachine } from "./store";

/** Fewer than this are quicker to look through than to search. */
const SEARCH_FROM = 8;
const NO_AGENTS: PhoneAgent[] = [];

const FILTERS: { id: ListFilter; label: string }[] = [
  { id: "all", label: "All" },
  { id: "attention", label: "Needs you" },
  { id: "running", label: "Running" },
];

/** Every agent on the computer you've picked. */
export function AgentsScreen() {
  const machines = useMobile((s) => s.machines);
  const pick = useMobile((s) => s.pick);
  const machine = useShownMachine();
  return (
    <div className="mo-screen">
      <Bar title={machine && machines.length === 1 ? machine.name : "Agents"} isFirst>
        <IconButton
          label="Computers and alerts"
          className="ghost"
          onClick={() => go({ name: "computers" })}
        >
          <I.Settings size={16} />
        </IconButton>
      </Bar>
      {machines.length > 1 && (
        <div className="mo-chips">
          {machines.map((m) => (
            <FilterChip
              key={m.address}
              active={m === machine}
              count={countOf(m.agents, "attention") || undefined}
              onClick={() => pick(m.address)}
            >
              {m.name}
            </FilterChip>
          ))}
        </div>
      )}
      <AlertNotice />
      {machine && <MachineNotice machine={machine} />}
      {machine && <AgentList key={machine.address} machine={machine} />}
    </div>
  );
}

function AgentList({ machine }: { machine: MobileMachine }) {
  const [filter, setFilter] = useState<ListFilter>("all");
  const [search, setSearch] = useState("");
  const now = useNow(true);
  const agents = machine.isListed ? machine.agents : NO_AGENTS;
  const { running, stopped } = useMemo(
    () => sectionsOf(agents, filter, search),
    [agents, filter, search]
  );
  const section = (title: string, list: PhoneAgent[]) =>
    list.length > 0 && (
      <section>
        <h2 className="mo-label">{title}</h2>
        {list.map((a) => (
          <AgentRow
            key={a.workspaceId}
            agent={a}
            now={now}
            onOpen={() =>
              go({ name: "agent", address: machine.address, workspaceId: a.workspaceId })
            }
          />
        ))}
      </section>
    );
  if (!machine.isListed) {
    return (
      <Empty text={machine.status === "down" ? "Nothing to show yet." : "Reading its agents…"} />
    );
  }
  if (agents.length === 0) {
    return <Empty text="No sessions or tickets here yet. Start one in trace on that computer." />;
  }
  return (
    <>
      <div className="mo-chips">
        {FILTERS.map((f) => (
          <FilterChip
            key={f.id}
            active={filter === f.id}
            count={f.id === "all" ? undefined : countOf(agents, f.id)}
            onClick={() => setFilter(f.id)}
          >
            {f.label}
          </FilterChip>
        ))}
      </div>
      {agents.length >= SEARCH_FROM && (
        <input
          className="mo-input mo-search"
          type="search"
          value={search}
          onChange={(e) => setSearch(e.target.value)}
          placeholder="Search agents"
          aria-label="Search agents"
          autoCapitalize="off"
        />
      )}
      <div className="mo-list">
        {section("Running", running)}
        {section("Stopped", stopped)}
        {running.length + stopped.length === 0 && (
          <Empty
            text={
              search
                ? "Nothing matches."
                : filter === "attention"
                  ? "Nothing needs you."
                  : "Nothing is running."
            }
          />
        )}
      </div>
    </>
  );
}

function Empty({ text }: { text: string }) {
  return (
    <div className="mo-pad">
      <div className="ib-empty">{text}</div>
    </div>
  );
}
