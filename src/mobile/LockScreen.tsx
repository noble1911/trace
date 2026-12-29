import { useEffect } from "react";
import { I, ICON_SIZE } from "@/components/Icon";
import { promptOnReturn } from "./lockPrompt";
import { useLock } from "./lockStore";

/** All there is to see while trace is locked. It asks by itself, once each time it's opened. */
export function LockScreen() {
  const { isAsking, error, unlock } = useLock();

  useEffect(() => {
    const prompt = promptOnReturn();
    const look = () => {
      if (document.visibilityState !== "visible") {
        prompt.hidden(useLock.getState().isAsking);
      } else if (prompt.shown()) {
        void useLock.getState().unlock();
      }
    };
    look();
    document.addEventListener("visibilitychange", look);
    return () => document.removeEventListener("visibilitychange", look);
  }, []);

  return (
    <div className="empty-state">
      <div className="inner">
        <span className="ic">
          <I.Lock size={ICON_SIZE.empty} />
        </span>
        <div className="title">trace is locked</div>
        <div className="hint" role="status">
          {error ?? "Use your fingerprint, face or the phone's PIN. Alerts still arrive."}
        </div>
        <button
          type="button"
          className="btn primary"
          disabled={isAsking}
          onClick={() => void unlock()}
        >
          Unlock
        </button>
      </div>
    </div>
  );
}
