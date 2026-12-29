import type { AgentCli } from "@/ipc/agent";
import type { PhonePlaces } from "@/ipc/phoneBoards";

// What a new session is started with. Pure, so it's tested.

export interface SessionDraft {
  text: string;
  /** A repo's name, null for no repository, undefined until you pick. */
  repo?: string | null;
  agent?: AgentCli;
}

/** The repo to start in: yours, else the one used last. Null is no repository. */
export function repoFor(places: PhonePlaces, draft: SessionDraft): string | null {
  if (draft.repo === null) return null;
  const picked = places.repos.find((r) => r === draft.repo);
  return picked ?? places.repos[0] ?? null;
}

export function agentFor(places: PhonePlaces, draft: SessionDraft): AgentCli {
  return places.agents.find((a) => a === draft.agent) ?? places.defaultAgent;
}

export function sessionRequest(places: PhonePlaces, draft: SessionDraft) {
  return {
    type: "newSession" as const,
    repo: repoFor(places, draft) ?? undefined,
    agent: agentFor(places, draft),
    prompt: draft.text.trim(),
  };
}
