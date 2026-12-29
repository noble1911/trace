import type { ProviderKind } from "@/domains/issues/types";
import type { PhoneBoard, PhoneBoardSummary, PhoneCard } from "@/ipc/phoneBoards";

// Which boards, columns and cards a phone shows. Pure, so it's tested.

export interface BoardSection {
  tracker: ProviderKind;
  boards: PhoneBoardSummary[];
}

/** Boards by tracker. Both keep the computer's order, which is most recently used first. */
export function sectionsOfBoards(boards: readonly PhoneBoardSummary[]): BoardSection[] {
  const sections: BoardSection[] = [];
  for (const board of boards) {
    const section = sections.find((s) => s.tracker === board.tracker);
    if (section) section.boards.push(board);
    else sections.push({ tracker: board.tracker, boards: [board] });
  }
  return sections;
}

/** Where a board opens: the first in-progress column with cards, else its first. */
export function startingColumn(board: Pick<PhoneBoard, "columns" | "cards">): number {
  const at = board.columns.findIndex(
    (c, i) => c.category === "indeterminate" && board.cards.some((card) => card.column === i)
  );
  return Math.max(at, 0);
}

/** The column called `name`, or where the board opens when it has none by that name. */
export function columnAt(board: Pick<PhoneBoard, "columns" | "cards">, name: string | null) {
  const at = board.columns.findIndex((c) => c.name === name);
  return at === -1 ? startingColumn(board) : at;
}

export interface CardFilter {
  isMineOnly: boolean;
  search: string;
}

export function filterCards(
  cards: readonly PhoneCard[],
  { isMineOnly, search }: CardFilter
): PhoneCard[] {
  const words = search.toLowerCase().split(/\s+/).filter(Boolean);
  return cards.filter((card) => {
    if (isMineOnly && !card.isMine) return false;
    const text = [card.title, card.key, card.type, card.assignee, ...card.labels]
      .filter(Boolean)
      .join(" ")
      .toLowerCase();
    return words.every((w) => text.includes(w));
  });
}

/** How many of `cards` each column has. */
export function countsOf(columns: readonly unknown[], cards: readonly PhoneCard[]): number[] {
  return columns.map((_, i) => cards.filter((c) => c.column === i).length);
}

/** A column's count: "12+" when the computer left some of the board's cards out. */
export function countLabel(count: number, left: number): string {
  return left > 0 ? `${count}+` : String(count);
}

/** Says that a board too big to send came without all its cards. */
export function leftOutText(left: number): string {
  const cards = left === 1 ? "1 card isn't" : `${left} cards aren't`;
  return `${cards} shown: this board is too big to send whole. Finished ones are left out first.`;
}

/** Why a column shows no cards. `left` is how many of the board's weren't sent. */
export function emptyColumnText(filter: CardFilter, elsewhere: number, left: number): string {
  if (!filter.search.trim()) {
    const whose = filter.isMineOnly ? "None of yours" : "No cards";
    if (left > 0) return `${whose} from this column were sent.`;
    return filter.isMineOnly ? "None of yours are in this column." : "No cards in this column.";
  }
  if (elsewhere === 0) return left > 0 ? "Nothing matches in the cards sent." : "Nothing matches.";
  return `Nothing matches here, but ${elsewhere === 1 ? "1 card does" : `${elsewhere} cards do`} in other columns.`;
}

/** The board with a card already in the column it was moved to, until it's read again. */
export function withMoved(board: PhoneBoard, key: string, column: string): PhoneBoard {
  const at = board.columns.findIndex((c) => c.name === column);
  if (at === -1) return board;
  return { ...board, cards: board.cards.map((c) => (c.key === key ? { ...c, column: at } : c)) };
}

/** A tracker's timestamp as ms. Jira writes `+0000`, which not every parser takes. */
export function timeOf(at: string | null): number | null {
  const ms = at ? Date.parse(at.replace(/([+-]\d\d)(\d\d)$/, "$1:$2")) : Number.NaN;
  return Number.isNaN(ms) ? null : ms;
}
