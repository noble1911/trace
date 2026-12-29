import { create } from "zustand";
import { toast } from "@/app/toast";
import { type MobileLock, mobileLock, mobileSetLock, mobileUnlock } from "@/ipc/mobile";
import { useMobile } from "./store";

// Whether the app is locked, as its backend says. The backend is what keeps it shut: it
// answers no screen while it's locked. This only draws that.

interface LockStore {
  /** Null until the backend has said. */
  lock: MobileLock | null;
  /** Back in sight, but the backend hasn't yet said whether it has locked. */
  isCovered: boolean;
  /** Android's prompt is up. */
  isAsking: boolean;
  /** Why it couldn't be asked. */
  error: string | null;
  take: (lock: MobileLock) => void;
  /** The app is out of sight: cover it, so coming back never shows a locked screen first. */
  cover: () => void;
  /** It's back: read the lock, then uncover. */
  uncover: () => Promise<void>;
  unlock: () => Promise<void>;
  /** Turn it on, or off once Android's prompt is passed. */
  setOn: (on: boolean) => Promise<void>;
}

export const useLock = create<LockStore>((set, get) => ({
  lock: null,
  isCovered: false,
  isAsking: false,
  error: null,
  take(lock) {
    // Nothing of the agents is left in the page to be drawn.
    if (lock.locked) useMobile.getState().clear();
    set({ lock });
  },
  cover() {
    const { lock } = get();
    if (lock?.on && lock.hasScreenLock) set({ isCovered: true });
  },
  async uncover() {
    get().take(await mobileLock());
    set({ isCovered: false });
  },
  async unlock() {
    if (get().isAsking) return;
    set({ isAsking: true, error: null });
    try {
      get().take(await mobileUnlock());
    } catch (e) {
      set({ error: String(e) });
    } finally {
      set({ isAsking: false });
    }
  },
  async setOn(on) {
    if (get().isAsking) return;
    set({ isAsking: true });
    try {
      get().take(await mobileSetLock(on));
    } catch (e) {
      toast.error(String(e));
    } finally {
      set({ isAsking: false });
    }
  },
}));

import.meta.hot?.accept(() => location.reload());
