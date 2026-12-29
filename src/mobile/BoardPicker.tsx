import { useState } from "react";
import { IconButton } from "@/components/IconButton";
import { MenuCaret } from "@/components/MenuCaret";
import { TRACKER_NAMES } from "@/domains/sidebar/items";
import { boardLists } from "./boardStore";
import { ChoiceSheet } from "./ChoiceSheet";
import { replace } from "./nav";

interface BoardPickerProps {
  address: string;
  /** The board that's open. */
  board: string;
  isUp: boolean;
}

/** Switch to another of the computer's boards. */
export function BoardPicker({ address, board, isUp }: BoardPickerProps) {
  const [isOpen, setOpen] = useState(false);
  const boards = boardLists.useRead(isUp, address).value?.boards ?? [];
  if (!boards.some((b) => b.key !== board)) return null;
  return (
    <>
      <IconButton
        label="Switch board"
        className="ghost"
        aria-haspopup="dialog"
        aria-expanded={isOpen}
        onClick={() => setOpen(true)}
      >
        <MenuCaret />
      </IconButton>
      {isOpen && (
        <ChoiceSheet
          title="Boards"
          choices={boards.map((b) => ({
            id: b.key,
            label: b.name,
            detail: TRACKER_NAMES[b.tracker],
          }))}
          current={board}
          onPick={(key) => replace({ name: "board", address, board: key })}
          onCancel={() => setOpen(false)}
        />
      )}
    </>
  );
}
