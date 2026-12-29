import type { Terminal } from "@xterm/xterm";
import type { RefObject } from "react";
import { toast } from "@/app/toast";
import { I } from "@/components/Icon";
import { type AgentRef, mobileAsk } from "@/ipc/mobile";
import { keyBytes, type TerminalKey } from "./keyBytes";

const KEYS: { key: TerminalKey; name: string; text?: string }[] = [
  { key: "esc", name: "Escape", text: "Esc" },
  { key: "tab", name: "Tab", text: "Tab" },
  { key: "up", name: "Up" },
  { key: "down", name: "Down" },
  { key: "enter", name: "Enter" },
  { key: "ctrlC", name: "Control C", text: "^C" },
  { key: "left", name: "Left" },
  { key: "right", name: "Right" },
];

interface TerminalKeysProps {
  agent: AgentRef;
  termRef: RefObject<Terminal | null>;
  isDisabled: boolean;
}

/** The keys that answer what a terminal shows, for a prompt with no choices to tap. */
export function TerminalKeys({ agent, termRef, isDisabled }: TerminalKeysProps) {
  const press = (key: TerminalKey) => {
    const term = termRef.current;
    // What the key does shows at the bottom.
    term?.scrollToBottom();
    const bytes = keyBytes(key, term?.modes.applicationCursorKeysMode ?? false);
    void mobileAsk(agent.address, {
      type: "input",
      workspaceId: agent.workspaceId,
      data: btoa(bytes),
    }).catch((e) => toast.error(String(e)));
  };
  return (
    <div className="mo-keys">
      {KEYS.map(({ key, name, text }) => (
        <button
          key={key}
          type="button"
          className={`btn sm mo-key ${key}`}
          aria-label={name}
          disabled={isDisabled}
          // The keyboard stays as it is: a key here isn't typing in the message.
          onPointerDown={(e) => e.preventDefault()}
          onClick={() => press(key)}
        >
          {text ?? (key === "enter" ? <I.Enter size={14} /> : <I.ArrowDown size={14} />)}
        </button>
      ))}
    </div>
  );
}
