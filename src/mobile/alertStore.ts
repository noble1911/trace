import { create } from "zustand";
import { toast } from "@/app/toast";
import {
  type AgentRef,
  type AlertChoices,
  mobileChoices,
  mobileChoose,
  mobileMute,
} from "@/ipc/mobile";
import { agentKey } from "./store";

// Which alerts this phone raises: by sort, and by agent. The backend keeps them, since an
// alert arrives with no screen open.

/** The sorts that can be turned off. */
export type AlertSort = Exclude<keyof AlertChoices, "muted">;

interface AlertStore {
  /** Null until they've been read. */
  choices: AlertChoices | null;
  load: () => Promise<void>;
  setSort: (sort: AlertSort, on: boolean) => Promise<void>;
  mute: (agent: AgentRef, on: boolean) => Promise<void>;
}

export const useAlerts = create<AlertStore>((set, get) => {
  /** Show `next` at once, and put things back as they are if it can't be saved. */
  const save = async (next: AlertChoices, send: () => Promise<void>) => {
    set({ choices: next });
    try {
      await send();
    } catch (e) {
      toast.error(String(e));
      await get().load();
    }
  };
  return {
    choices: null,
    load: () =>
      mobileChoices().then(
        (choices) => set({ choices }),
        // Locked: it's read again once it's opened.
        () => {}
      ),
    async setSort(sort, on) {
      const { choices } = get();
      if (!choices) return;
      const next = { ...choices, [sort]: on };
      await save(next, () => mobileChoose(next));
    },
    async mute(agent, on) {
      const { choices } = get();
      if (!choices) return;
      const others = choices.muted.filter((m) => agentKey(m) !== agentKey(agent));
      const muted = on ? [...others, agent] : others;
      await save({ ...choices, muted }, () => mobileMute(agent, on));
    },
  };
});

export function useIsMuted(agent: AgentRef): boolean {
  const key = agentKey(agent);
  return useAlerts((s) => s.choices?.muted.some((m) => agentKey(m) === key) ?? false);
}

import.meta.hot?.accept(() => location.reload());
