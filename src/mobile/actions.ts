import { toast } from "@/app/toast";
import type { ChatActions } from "@/domains/agentChat/actions";
import { type AgentRef, type MobileRequest, mobileAsk } from "@/ipc/mobile";

// What can be done to an agent from here. Each resolves once its computer has done it.

/** The chat components' actions, sent to the agent's own computer. */
export function remoteChatActions({ address, workspaceId }: AgentRef): ChatActions {
  const notHere = () => Promise.reject(new Error("Do that on the computer."));
  return {
    // The conversation arrives through `chatFeed` instead.
    load: () => Promise.resolve([]),
    send: (_, message) => mobileAsk(address, { type: "send", workspaceId, text: message.text }),
    answer: (_, requestId, answer) =>
      mobileAsk(address, { type: "answer", workspaceId, requestId, answer }),
    interrupt: () => mobileAsk(address, { type: "interrupt", workspaceId }),
    stopSubagent: notHere,
  };
}

/** Do `type` to an agent, saying so if it fails. */
export async function askAgent(
  { address, workspaceId }: AgentRef,
  type: Extract<MobileRequest["type"], "start" | "stop" | "interrupt">
): Promise<void> {
  await mobileAsk(address, { type, workspaceId }).catch((e) => toast.error(String(e)));
}
