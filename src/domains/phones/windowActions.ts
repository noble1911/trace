import type { PhoneAction } from "@/ipc/phones";

// What a phone asks of this window that isn't about one agent: starting a session, and
// using the boards. Each answers with a shape from `ipc/phoneBoards.ts`.

export async function runWindowAction(action: PhoneAction): Promise<unknown> {
  throw new Error(`Not a request this trace serves: ${action.kind}`);
}
