import { I } from "@/components/Icon";
import { IconButton } from "@/components/IconButton";
import { TRACKER_NAMES } from "@/domains/sidebar/items";
import type { MobileMachine } from "@/ipc/mobile";
import { Bar } from "./Bar";
import { boardLists } from "./boardStore";
import { sectionsOfBoards } from "./boardView";
import { Empty, StaleNotice, Unread } from "./Empty";
import { MachineNotice } from "./Notices";
import { replace } from "./nav";
import { useShownMachine } from "./store";
import { TabBar } from "./TabBar";

/** Every board on the computer you've picked: what the Boards tab shows until you open one. */
export function BoardsScreen() {
  const machine = useShownMachine();
  if (!machine) return null;
  return (
    <div className="mo-screen">
      <Bar title="Boards" detail={machine.name}>
        <IconButton
          label="Refresh"
          className="ghost"
          disabled={machine.status !== "connected"}
          onClick={() => void boardLists.read(machine.address)}
        >
          <I.Refresh size={16} />
        </IconButton>
      </Bar>
      <MachineNotice machine={machine} />
      <BoardList key={machine.address} machine={machine} />
      <TabBar shown="boards" address={machine.address} />
    </div>
  );
}

function BoardList({ machine: { address, status } }: { machine: MobileMachine }) {
  const isUp = status === "connected";
  const read = boardLists.useRead(isUp, address);
  if (!read.value) {
    return (
      <div className="mo-list">
        <Unread
          read={read}
          isUp={isUp}
          what="its boards"
          onRetry={() => void boardLists.read(address)}
        />
      </div>
    );
  }
  return (
    <>
      <StaleNotice read={read} isUp={isUp} />
      <div className="mo-list">
        {sectionsOfBoards(read.value.boards).map(({ tracker, boards }) => (
          <section key={tracker}>
            <h2 className="mo-label">{TRACKER_NAMES[tracker]}</h2>
            {boards.map((board) => (
              <button
                key={board.key}
                type="button"
                className="mo-board-row"
                onClick={() => replace({ name: "board", address, board: board.key })}
              >
                <span className="mo-agent-title">{board.name}</span>
              </button>
            ))}
          </section>
        ))}
        {read.value.boards.length === 0 && (
          <Empty text="No boards here yet. Connect a tracker or make a board in trace on that computer." />
        )}
      </div>
    </>
  );
}
