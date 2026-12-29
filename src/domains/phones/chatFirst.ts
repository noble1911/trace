import { useAgentChatStore } from "@/domains/agentChat/store";
import { hasChat, knownTransport } from "@/domains/agentChat/transport";
import type { Transport } from "@/domains/agentChat/types";
import type { AgentCli } from "@/ipc/agent";
import { chatAgentBrands } from "@/ipc/agentChat";

// What an agent started from a phone runs on: a chat whenever its CLI has one, whatever
// Settings' default is, since a terminal's screen reads badly on a phone.

export async function chatFirst(cli: AgentCli): Promise<Transport> {
  // Asked here, not left to `loadChatBrands`: until the list is in, every CLI looks like
  // it has no chat and the start would fall back to a terminal.
  if (!hasChat(cli)) useAgentChatStore.getState().setBrands(await chatAgentBrands());
  return hasChat(cli) ? "chat" : "terminal";
}

/** The same for a workspace that may have run before, which keeps what it ran on. */
export async function chatUnlessRunBefore(workspaceId: string, cli: AgentCli): Promise<Transport> {
  return (await knownTransport(workspaceId)) ?? chatFirst(cli);
}
