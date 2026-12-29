import { create } from "zustand";
import {
  type AgentRef,
  type MobileMachine,
  type MobileReadiness,
  type MobileSnapshot,
  mobileReadiness,
  mobileSnapshot,
} from "@/ipc/mobile";
import type { PhoneAgent } from "@/ipc/phones";

// The paired computers and what Android allows, as the app's backend says.

interface MobileStore extends MobileSnapshot {
  /** The first snapshot has been read. */
  isLoaded: boolean;
  ready: MobileReadiness | null;
  /** The computer whose agents are listed; the first one until you pick. */
  picked: string | null;
  /** The app is on the screen. */
  isVisible: boolean;
  show: (snapshot: MobileSnapshot) => void;
  pick: (address: string) => void;
  setVisible: (on: boolean) => void;
  /** Read both again: they weren't sent while the app was out of sight. */
  refresh: () => Promise<void>;
  checkReady: () => Promise<void>;
}

const PICKED = "trace.computer";

export const useMobile = create<MobileStore>((set, get) => ({
  machines: [],
  log: [],
  isLoaded: false,
  ready: null,
  picked: localStorage.getItem(PICKED),
  isVisible: document.visibilityState === "visible",
  show: (snapshot) => set({ ...snapshot, isLoaded: true }),
  pick(address) {
    localStorage.setItem(PICKED, address);
    set({ picked: address });
  },
  setVisible: (isVisible) => set({ isVisible }),
  async refresh() {
    get().show(await mobileSnapshot());
    await get().checkReady();
  },
  async checkReady() {
    set({ ready: await mobileReadiness() });
  },
}));

/** The computer whose agents are listed. */
export function useShownMachine(): MobileMachine | undefined {
  return useMobile((s) => s.machines.find((m) => m.address === s.picked) ?? s.machines[0]);
}

export function useMachine(address: string): MobileMachine | undefined {
  return useMobile((s) => s.machines.find((m) => m.address === address));
}

export function useAgent({ address, workspaceId }: AgentRef): PhoneAgent | undefined {
  return useMobile((s) =>
    s.machines.find((m) => m.address === address)?.agents.find((a) => a.workspaceId === workspaceId)
  );
}

/** Names an agent across computers, for what this app keeps about it (its chat, a draft). */
export const agentKey = ({ address, workspaceId }: AgentRef) => `${address}/${workspaceId}`;

import.meta.hot?.accept(() => location.reload());
