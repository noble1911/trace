import { useState } from "react";
import { toast } from "@/app/toast";
import { FilterChip } from "@/components/FilterChip";
import { pickChatOption } from "@/domains/agentChat/PendingPrompts";
import { isChatAgent } from "@/domains/agentChat/transport";
import { choicesFor, choose } from "@/domains/live/answer";
import { isDismissed } from "@/domains/live/dismissed";
import { type LiveEntry, useLiveEntries } from "@/domains/live/entries";
import { ResetOrderButton } from "@/domains/live/ResetOrderButton";
import { useLiveStore } from "@/domains/live/store";
import { useRowDrag } from "@/domains/live/useRowDrag";
import { unseenReadyNow, useUnseenReady } from "@/domains/live/useUnseen";
import { useNow } from "@/hooks/useNow";
import { dismissFromInbox } from "./dismiss";
import { InboxDetail } from "./InboxDetail";
import { InboxRow } from "./InboxRow";
import { useInboxKeys } from "./useInboxKeys";

type Tab = "needs" | "ready" | "all";

type Keep = (e: LiveEntry, dismissed: Record<string, number>) => boolean;

const TABS: { id: Tab; label: string; keep: Keep }[] = [
  { id: "needs", label: "Needs you", keep: (e) => e.info.light === "attention" },
  {
    id: "ready",
    label: "Ready",
    keep: (e, dismissed) => e.info.light === "ready" && !isDismissed(e.id, e.info, dismissed),
  },
  { id: "all", label: "All live", keep: () => true },
];

const EMPTY: Record<Tab, string> = {
  needs: "Nothing needs you right now.",
  ready: "No agent is sitting finished at its prompt, or you've dismissed them all.",
  all: "No agents running. Start one from the board, Sessions or a schedule.",
};

/**
 * The tab to open on: Needs you while anything does, else Ready while some agent
 * finished a turn you haven't seen (where the rail's dot points), else Needs you.
 */
function firstTab(): Tab {
  const info = useLiveStore.getState().info;
  if (Object.values(info).some((i) => i.light === "attention")) return "needs";
  return unseenReadyNow().length > 0 ? "ready" : "needs";
}

interface InboxViewProps {
  onOpen: (workspaceId: string) => void;
}

// Every agent that wants you — tickets, sessions, companions, scheduled runs —
// in the order you opened them (drag to reorder), with enough beside each to
// answer it without leaving the list.
export function InboxView({ onOpen }: InboxViewProps) {
  const entries = useLiveEntries();
  const [tab, setTab] = useState<Tab>(firstTab);
  const unseen = useUnseenReady();
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const nudge = useLiveStore((s) => s.nudge);
  const dismissed = useLiveStore((s) => s.dismissed);
  const now = useNow(30_000) * 1000;

  const order = entries.map((e) => e.id);
  const keep = TABS.find((t) => t.id === tab)?.keep ?? (() => true);
  const shown = entries.filter((e) => keep(e, dismissed));
  const shownIds = shown.map((e) => e.id);
  const drag = useRowDrag(order, shownIds);
  // Selection follows the list: a row that left this tab hands it to the first.
  const selected = shown.find((e) => e.id === selectedId) ?? shown[0] ?? null;

  const step = (by: -1 | 1) => {
    if (!selected) return;
    const next = shown[shown.indexOf(selected) + by];
    if (next) setSelectedId(next.id);
  };
  /** After answering one, the next agent (in list order) that needs you. */
  const nextNeedingYou = () => {
    const needs = entries.filter((e) => e.info.light === "attention" && e.id !== selected?.id);
    const after = needs.find((e) => order.indexOf(e.id) > order.indexOf(selected?.id ?? ""));
    const next = after ?? needs[0];
    if (next) setSelectedId(next.id);
  };

  useInboxKeys({
    move: step,
    nudge: (by) => selected && nudge(order, selected.id, by),
    open: () => selected && onOpen(selected.id),
    dismiss: () => selected && dismissFromInbox([selected.id]),
    answer: (i) => {
      // Only for a row the user picked: the fallback selection can shift to a
      // different agent when a row leaves the tab, and an answer must not.
      if (!selected || selectedId !== selected.id) return;
      // A chat agent's approval is answered over the chat, not with keystrokes.
      if (isChatAgent(selected.id)) {
        void pickChatOption(selected.id, i).catch((err) => toast.error(`Couldn't answer: ${err}`));
        return;
      }
      const choice = choicesFor(selected.info.ask)[i];
      if (choice) {
        void choose(selected.id, choice).catch((err) => toast.error(`Couldn't answer: ${err}`));
      }
    },
  });

  const count = (t: (typeof TABS)[number]) => entries.filter((e) => t.keep(e, dismissed)).length;

  return (
    <div className="inbox">
      <section className="ib-list" aria-label="Agents">
        <div className="ib-head">
          <h1>Inbox</h1>
          <div className="desc">
            Agents that need you, from the board, sessions and scheduled prompts.
          </div>
        </div>
        <div className="ib-filters">
          {TABS.map((t) => (
            <FilterChip
              key={t.id}
              active={tab === t.id}
              count={count(t)}
              onClick={() => setTab(t.id)}
            >
              {t.label}
            </FilterChip>
          ))}
          <span className="ib-filters-end">
            {tab === "ready" && shown.length > 0 && (
              <button
                type="button"
                className="btn sm ghost"
                title="Takes every agent here out of Ready until it next finishes a turn"
                onClick={() => dismissFromInbox(shownIds)}
              >
                Dismiss all
              </button>
            )}
            <ResetOrderButton />
          </span>
        </div>
        <div className="ib-order">In the order you opened them · drag to reorder</div>
        <div className="ib-rows">
          {shown.length === 0 && <div className="ib-empty">{EMPTY[tab]}</div>}
          {shown.map((e) => (
            <InboxRow
              key={e.id}
              entry={e}
              now={now}
              selected={e.id === selected?.id}
              unseen={unseen.includes(e.id)}
              dropAbove={drag.dropAbove(e.id)}
              isDragging={drag.dragging === e.id}
              dragProps={drag.rowProps(e.id)}
              onSelect={() => setSelectedId(e.id)}
              onOpen={() => onOpen(e.id)}
              onDismiss={() => dismissFromInbox([e.id])}
            />
          ))}
          {drag.dropAtEnd() && <div className="ib-drop" aria-hidden="true" />}
        </div>
      </section>
      {selected ? (
        <InboxDetail
          key={selected.id}
          entry={selected}
          now={now}
          onOpen={() => onOpen(selected.id)}
          onDismiss={() => dismissFromInbox([selected.id])}
          onSentNext={nextNeedingYou}
        />
      ) : (
        <section className="ib-detail ib-detail-empty">
          Select an agent to see what it needs.
        </section>
      )}
    </div>
  );
}
