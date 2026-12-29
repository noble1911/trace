import { create } from "zustand";
import { mobileFetch } from "@/ipc/mobile";
import type { CardFilter } from "./boardView";
import { createReads } from "./reads";

// The boards as their computers last answered, and how each is being looked at.

export const boardLists = createReads((address: string) =>
  mobileFetch(address, { type: "boards" })
);
export const boards = createReads((address: string, board: string) =>
  mobileFetch(address, { type: "board", board })
);
export const cardDetails = createReads((address: string, board: string, key: string) =>
  mobileFetch(address, { type: "card", board, key })
);

export interface BoardLook extends CardFilter {
  /** The column shown, by name; null until the board has been read. */
  column: string | null;
}

const FIRST_LOOK: BoardLook = { column: null, isMineOnly: false, search: "" };
const LAST = "trace.boards";

/** The board last opened on each computer, by address. */
function savedLast(): Record<string, string> {
  try {
    const saved: unknown = JSON.parse(localStorage.getItem(LAST) ?? "{}");
    if (!saved || typeof saved !== "object") return {};
    return Object.fromEntries(
      Object.entries(saved).filter((e): e is [string, string] => typeof e[1] === "string")
    );
  } catch {
    return {};
  }
}

interface BoardLooks {
  /** By `address/board`, so coming back from a card finds the board as it was. */
  looks: Record<string, BoardLook>;
  last: Record<string, string>;
  look: (address: string, board: string, part: Partial<BoardLook>) => void;
  opened: (address: string, board: string) => void;
}

export const useBoardLooks = create<BoardLooks>((set, get) => ({
  looks: {},
  last: savedLast(),
  look(address, board, part) {
    const key = `${address}/${board}`;
    set((s) => ({ looks: { ...s.looks, [key]: { ...(s.looks[key] ?? FIRST_LOOK), ...part } } }));
  },
  opened(address, board) {
    const last = { ...get().last, [address]: board };
    localStorage.setItem(LAST, JSON.stringify(last));
    set({ last });
  },
}));

export function useBoardLook(address: string, board: string): BoardLook {
  return useBoardLooks((s) => s.looks[`${address}/${board}`]) ?? FIRST_LOOK;
}

import.meta.hot?.accept(() => location.reload());
