import type { PhoneAction } from "@/ipc/phones";
import { addCard, board, boards, card, moveCard, startCard } from "./boards";
import { newSession } from "./newSession";
import { places } from "./places";

// What a phone asks that's about no agent in particular: starting a session, and the
// boards. Answered with the shapes in `ipc/phoneBoards.ts`; nothing back means it's done.
// A thrown error is the sentence the phone shows.

export async function runWindowAction(action: PhoneAction, phone: string): Promise<unknown> {
  switch (action.kind) {
    case "places":
      return places();
    case "newSession":
      return newSession(action, phone);
    case "boards":
      return boards();
    case "board":
      return board(action.board);
    case "card":
      return card(action.board, action.key);
    case "moveCard":
      return moveCard(action.board, action.key, action.column, phone);
    case "startCard":
      return startCard(action.board, action.key, action.repo, phone);
    case "addCard":
      return addCard(action, phone);
    default:
      throw new Error("That needs an agent to be about.");
  }
}
