import type { JournalRow } from "../types.ts";
import { row, say, user } from "./fixtureRows.ts";

// A turn that looks at what it drew: a run of screenshots, a note, then two more (one
// of them seen before), which the chat draws as strips and, once folded, as one.

const look = (n: number, file: string) =>
  row(`tool-img${n}`, "t-img", {
    kind: "tool",
    callId: `img${n}`,
    name: "Read",
    input: { file_path: `C:/work/trace/shots/${file}` },
    state: "completed",
  });

export function imageTurn(): JournalRow[] {
  return [
    user("u-img", "t-img", "Take a look at the new theme on each page"),
    row("tool-shots", "t-img", {
      kind: "tool",
      callId: "shots",
      name: "Bash",
      input: { command: "node scripts/shots.mjs" },
      state: "completed",
      output: "6 pages",
    }),
    look(1, "board.png"),
    look(2, "inbox.png"),
    look(3, "fleet.png"),
    look(4, "sessions.png"),
    look(5, "settings.png"),
    say("a-img1", "t-img", "The Inbox row is a shade too dark. I'll fix it and look again."),
    look(6, "inbox.png"),
    look(7, "plan.png"),
    say("a-img", "t-img", "Every page reads well now."),
    row("turn-img", "t-img", {
      kind: "turn",
      turnId: "t-img",
      state: "completed",
      durationMs: 95_000,
    }),
  ];
}
