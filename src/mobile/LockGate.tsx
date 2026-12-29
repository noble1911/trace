import { type ReactNode, useEffect } from "react";
import { onMobileLock } from "@/ipc/mobile";
import { watchBack } from "./backButton";
import { LockScreen } from "./LockScreen";
import { useLock } from "./lockStore";

/** The app, or the lock in its place: while it's locked, none of the app is mounted. */
export function LockGate({ children }: { children: ReactNode }) {
  const lock = useLock((s) => s.lock);
  const isCovered = useLock((s) => s.isCovered);

  useEffect(() => {
    const { take, cover, uncover } = useLock.getState();
    // Listening first, so a change while it's being read isn't missed.
    const listening = onMobileLock(take);
    void listening.then(uncover);
    const look = () => (document.visibilityState === "visible" ? void uncover() : cover());
    document.addEventListener("visibilitychange", look);
    return () => {
      void listening.then((stop) => stop());
      document.removeEventListener("visibilitychange", look);
    };
  }, []);

  useEffect(watchBack, []);

  if (!lock) return null;
  if (lock.locked) return <LockScreen />;
  return <div className={`mo-gate${isCovered ? " covered" : ""}`}>{children}</div>;
}
