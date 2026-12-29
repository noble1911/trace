import { create } from "zustand";
import {
  type PhoneControl,
  phoneControl,
  phoneForget,
  setPhoneControl,
  setPhoneKeepAwake,
} from "@/ipc/phones";

// Mobile control as saved: whether phones may control this computer's agents, and which
// are paired. The pairing code on show is never in here (`PairPhone`).

interface PhonesStore {
  /** Null until read. */
  control: PhoneControl | null;
  load: () => Promise<void>;
  setEnabled: (on: boolean) => Promise<void>;
  setKeepAwake: (on: boolean) => Promise<void>;
  forget: (id: string) => Promise<void>;
}

export const usePhonesStore = create<PhonesStore>((set, get) => ({
  control: null,
  async load() {
    set({ control: await phoneControl() });
  },
  async setEnabled(on) {
    await setPhoneControl(on);
    await get().load();
  },
  async setKeepAwake(on) {
    await setPhoneKeepAwake(on);
    await get().load();
  },
  async forget(id) {
    await phoneForget(id);
    await get().load();
  },
}));

/** Whether phones may control this computer now, outside React. */
export function phonesOn(): boolean {
  return usePhonesStore.getState().control?.enabled ?? false;
}

// A hot update would leave subscribers on a stale copy of this state, so reload instead.
import.meta.hot?.accept(() => location.reload());
