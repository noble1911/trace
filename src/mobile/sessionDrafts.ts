import { create } from "zustand";
import { mobileFetch } from "@/ipc/mobile";
import type { PhonePlaces } from "@/ipc/phoneBoards";
import { type SessionDraft, sessionRequest } from "./newSession";
import { createReads, reasonOf } from "./reads";
import { markStarting } from "./starting";

// The new session being written for each computer, kept while you look at something else.

export const places = createReads((address: string) => mobileFetch(address, { type: "places" }));

interface DraftState extends SessionDraft {
  /** Kept here so leaving and coming back can't start it twice. */
  isStarting: boolean;
  error: string | null;
}

const BLANK: DraftState = { text: "", isStarting: false, error: null };

export const useSessionDrafts = create<Record<string, DraftState>>(() => ({}));

export function editDraft(address: string, part: Partial<DraftState>): void {
  useSessionDrafts.setState((s) => ({ [address]: { ...(s[address] ?? BLANK), ...part } }));
}

export function useSessionDraft(address: string): DraftState {
  return useSessionDrafts((s) => s[address]) ?? BLANK;
}

/** Start the session as written. Its agent, or null with the reason left on the draft. */
export async function startSession(address: string, at: PhonePlaces): Promise<string | null> {
  const draft = useSessionDrafts.getState()[address] ?? BLANK;
  if (draft.isStarting) return null;
  editDraft(address, { isStarting: true, error: null });
  try {
    const { workspaceId } = await mobileFetch(address, sessionRequest(at, draft));
    markStarting({ address, workspaceId });
    // The repo and agent stay picked for the next one.
    editDraft(address, { text: "", isStarting: false });
    return workspaceId;
  } catch (e) {
    editDraft(address, { isStarting: false, error: reasonOf(e) });
    return null;
  }
}

import.meta.hot?.accept(() => location.reload());
