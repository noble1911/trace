import { useCallback, useState } from "react";
import { toast } from "@/app/toast";
import { type Builtin, type BuiltinName, CHAT_BUILTINS } from "../slash";
import { stopAndWait } from "../switch";

/** The panel a built-in opens. */
export type BuiltinPanel = "mcp" | "login";

export interface BuiltinCommands {
  /** What the composer's menu lists: trace's own commands, for a Claude agent. */
  builtins: readonly Builtin[];
  run: (name: BuiltinName) => void;
  /** The panel open now, if any. */
  panel: BuiltinPanel | null;
  close: () => void;
}

const NONE: readonly Builtin[] = [];

// The chat's own slash commands, run by trace instead of sent: `/mcp` and
// `/login` open their panels (they talk to the running Claude), `/exit` stops the
// agent the way the view's Stop does (`onStop`), else just stops it. Only a
// Claude agent has them: its control requests are what the panels use.
export function useBuiltinCommands(
  workspaceId: string,
  isClaude: boolean,
  running: boolean,
  onStop?: () => void | Promise<void>
): BuiltinCommands {
  const [panel, setPanel] = useState<BuiltinPanel | null>(null);
  const run = useCallback(
    (name: BuiltinName) => {
      if (name !== "exit") {
        setPanel(name);
        return;
      }
      if (!running) {
        toast.info("The agent isn't running.");
        return;
      }
      Promise.resolve(onStop ? onStop() : stopAndWait(workspaceId)).catch((e) =>
        toast.error(`Couldn't stop the agent: ${String(e)}`)
      );
    },
    [workspaceId, running, onStop]
  );
  const close = useCallback(() => setPanel(null), []);
  return { builtins: isClaude ? CHAT_BUILTINS : NONE, run, panel, close };
}
