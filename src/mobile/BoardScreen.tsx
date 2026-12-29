import { useEffect, useMemo, useState } from "react";
import { FilterChip } from "@/components/FilterChip";
import { I } from "@/components/Icon";
import { IconButton } from "@/components/IconButton";
import { TRACKER_NAMES } from "@/domains/sidebar/items";
import type { PhoneBoard } from "@/ipc/phoneBoards";
import type { PhoneAgent } from "@/ipc/phones";
import { Bar } from "./Bar";
import { BoardPicker } from "./BoardPicker";
import { boards, useBoardLook, useBoardLooks } from "./boardStore";
import {
  columnAt,
  countLabel,
  countsOf,
  emptyColumnText,
  filterCards,
  leftOutText,
} from "./boardView";
import { CardRow } from "./CardRow";
import { Empty, StaleNotice, Unread } from "./Empty";
import { MachineNotice } from "./Notices";
import { go } from "./nav";
import { ticketAgent, useMachine } from "./store";
import { TabBar } from "./TabBar";

interface BoardScreenProps {
  address: string;
  /** Its key, "jira:42". */
  board: string;
}

/** One board, a column at a time. */
export function BoardScreen({ address, board: boardKey }: BoardScreenProps) {
  const machine = useMachine(address);
  const isUp = machine?.status === "connected";
  const read = boards.useRead(isUp, address, boardKey);
  const { column } = useBoardLook(address, boardKey);
  const { look, opened } = useBoardLooks.getState();
  const board = read.value;
  const shown = board?.columns[columnAt(board, column)]?.name ?? null;

  useEffect(() => opened(address, boardKey), [opened, address, boardKey]);
  // Where it opened is where it stays: cards moving away mustn't change the column shown.
  useEffect(() => {
    if (shown !== null && column === null) look(address, boardKey, { column: shown });
  }, [look, address, boardKey, shown, column]);

  return (
    <div className="mo-screen">
      <Bar
        title={board?.name ?? "Board"}
        detail={[machine?.name, board && TRACKER_NAMES[board.tracker], board?.sprint]
          .filter(Boolean)
          .join(" · ")}
      >
        {board?.canAdd && shown !== null && (
          <IconButton
            label="Add a card"
            className="ghost"
            onClick={() => go({ name: "addCard", address, board: boardKey, column: shown })}
          >
            <I.Plus size={16} />
          </IconButton>
        )}
        <IconButton
          label="Refresh"
          className="ghost"
          aria-busy={read.isReading}
          disabled={!isUp || read.isReading}
          onClick={() => void boards.read(address, boardKey)}
        >
          <I.Refresh size={16} />
        </IconButton>
        <BoardPicker address={address} board={boardKey} isUp={isUp} />
      </Bar>
      {machine && <MachineNotice machine={machine} />}
      <StaleNotice read={read} isUp={isUp} />
      {board ? (
        <Columns address={address} board={board} agents={machine?.agents ?? []} isUp={isUp} />
      ) : (
        <div className="mo-list">
          <Unread
            read={read}
            isUp={isUp}
            what="the board"
            onRetry={() => void boards.read(address, boardKey)}
          />
        </div>
      )}
      <TabBar shown="boards" address={address} />
    </div>
  );
}

interface ColumnsProps {
  address: string;
  board: PhoneBoard;
  agents: PhoneAgent[];
  isUp: boolean;
}

function Columns({ address, board, agents, isUp }: ColumnsProps) {
  const [picked, setPicked] = useState<string | null>(null);
  const { column, isMineOnly, search } = useBoardLook(address, board.key);
  const { look } = useBoardLooks.getState();
  const hasMine = board.cards.some((c) => c.isMine);
  const at = columnAt(board, column);
  const left = board.left ?? 0;
  const filter = useMemo(
    // With none left of yours the chip goes, and mustn't leave its filter on.
    () => ({ isMineOnly: isMineOnly && hasMine, search }),
    [isMineOnly, hasMine, search]
  );
  const matching = useMemo(() => filterCards(board.cards, filter), [board.cards, filter]);
  const counts = countsOf(board.columns, matching);
  const cards = matching.filter((c) => c.column === at);
  const elsewhere = counts.reduce((sum, n) => sum + n, 0) - cards.length;

  if (board.columns.length === 0) return <Empty text="This board has no columns." />;
  return (
    <>
      <div className="mo-find">
        <input
          className="mo-input mo-grow"
          type="search"
          value={search}
          onChange={(e) => look(address, board.key, { search: e.target.value })}
          placeholder="Search cards"
          aria-label="Search cards"
          autoCapitalize="off"
        />
        {hasMine && (
          <FilterChip
            active={isMineOnly}
            onClick={() => look(address, board.key, { isMineOnly: !isMineOnly })}
          >
            Mine
          </FilterChip>
        )}
      </div>
      <div className="mo-chips">
        {board.columns.map((c, i) => (
          <FilterChip
            key={c.name}
            active={i === at}
            onClick={() => look(address, board.key, { column: c.name })}
          >
            {c.name}
            <span className="filter-chip-count">{countLabel(counts[i] ?? 0, left)}</span>
          </FilterChip>
        ))}
      </div>
      {/* Keyed, so another column starts at its top. */}
      <div className="mo-list" key={at}>
        {left > 0 && <p className="mo-meta mo-left">{leftOutText(left)}</p>}
        <div className="mo-tickets">
          {cards.map((card) => (
            <CardRow
              key={card.key}
              address={address}
              board={board}
              card={card}
              agent={ticketAgent(agents, card.key)}
              isUp={isUp}
              isPicked={picked === card.key}
              onPick={() => setPicked(picked === card.key ? null : card.key)}
            />
          ))}
        </div>
        {cards.length === 0 && <Empty text={emptyColumnText(filter, elsewhere, left)} />}
      </div>
    </>
  );
}
