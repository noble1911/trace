import { useMemo, useState } from "react";
import { FilterChip } from "@/components/FilterChip";
import { I } from "@/components/Icon";
import { IconButton } from "@/components/IconButton";
import { useNow } from "@/domains/agentChat/hooks/useNow";
import type { MobileMachine } from "@/ipc/mobile";
import { AgentRow } from "./AgentRow";
import { type ListFilter, sectionsOf } from "./agentList";
import { Bar } from "./Bar";
import { Empty } from "./Empty";
import { MachineLine } from "./MachinesScreen";
import { AlertNotice, MachineNotice } from "./Notices";
import { go } from "./nav";
import { useMobile, useShownMachine } from "./store";
import { TabBar } from "./TabBar";

/** Fewer than this are quicker to look through than to search. */
const SEARCH_FROM = 8;

const FILTERS: { id: ListFilter; label: string; none: string }[] = [
  { id: "all", label: "All", none: "Nothing matches." },
  { id: "sessions", label: "Sessions", none: "No sessions here." },
  { id: "tickets", label: "Tickets", none: "No ticket has had an agent here." },
];

/** Every agent on the computer you've picked. */
export function AgentsScreen() {
  const machine = useShownMachine();
  // With one computer the app opens here, past the screen that says it.
  const isOnly = useMobile((s) => s.machines.length === 1);
  if (!machine) return null;
  return (
    <div className="mo-screen">
      <Bar
        title={machine.name}
        detail={machine.status === "connected" && <MachineLine machine={machine} />}
      >
        <IconButton
          label="New session"
          className="ghost"
          onClick={() => go({ name: "newSession", address: machine.address })}
        >
          <I.Plus size={16} />
        </IconButton>
      </Bar>
      {isOnly && <AlertNotice />}
      <MachineNotice machine={machine} />
      <AgentList key={machine.address} machine={machine} />
      <TabBar shown="agents" address={machine.address} />
    </div>
  );
}

function AgentList({ machine: { address, agents, isListed, status } }: { machine: MobileMachine }) {
  const [filter, setFilter] = useState<ListFilter>("all");
  const [search, setSearch] = useState("");
  const now = useNow(true);
  const sections = useMemo(() => sectionsOf(agents, filter, search), [agents, filter, search]);
  if (!isListed || agents.length === 0) {
    const text = isListed
      ? "No sessions or tickets here yet. Start one with +, or from a board."
      : status === "down"
        ? "Nothing to show yet."
        : "Reading its agents…";
    return (
      <div className="mo-list">
        <Empty text={text} />
      </div>
    );
  }
  return (
    <>
      <div className="mo-chips">
        {FILTERS.map((f) => (
          <FilterChip key={f.id} active={filter === f.id} onClick={() => setFilter(f.id)}>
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
        {sections.map((s) => (
          <section key={s.title}>
            <h2 className="mo-label mo-label-count">
              {s.title} <span>{s.agents.length}</span>
            </h2>
            {s.agents.map((a) => (
              <AgentRow
                key={a.workspaceId}
                agent={a}
                now={now}
                onOpen={() => go({ name: "agent", address, workspaceId: a.workspaceId })}
              />
            ))}
          </section>
        ))}
        {sections.length === 0 && (
          <Empty
            text={
              search.trim()
                ? "Nothing matches."
                : (FILTERS.find((f) => f.id === filter)?.none ?? "")
            }
          />
        )}
      </div>
    </>
  );
}
