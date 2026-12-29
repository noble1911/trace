import { useCallback, useEffect, useState } from "react";
import { toast } from "@/app/toast";
import { BusyLabel } from "@/components/BusyLabel";
import { I } from "@/components/Icon";
import { IconButton } from "@/components/IconButton";
import { useNow } from "@/hooks/useNow";
import { copyPlain } from "@/ipc/clipboard";
import { type PairingCard, phonePairCancel, phonePairCode } from "@/ipc/phones";
import { timeLeft } from "./phoneWords";

interface Shown extends PairingCard {
  /** Epoch seconds. */
  until: number;
}

// The code a new phone scans. It works once, for a few minutes, and only while it's on
// screen: hiding it, or leaving, cancels it. It lives in this component's state alone.
export function PairPhone({ phoneCount }: { phoneCount: number }) {
  const [shown, setShown] = useState<Shown | null>(null);
  const [busy, setBusy] = useState(false);
  const now = useNow(shown ? 1000 : null);

  const hide = useCallback(() => {
    setShown(null);
    void phonePairCancel().catch(() => {});
  }, []);

  useEffect(() => () => void phonePairCancel().catch(() => {}), []);

  // A phone paired: the code is spent.
  // biome-ignore lint/correctness/useExhaustiveDependencies: runs when the count changes
  useEffect(() => setShown(null), [phoneCount]);

  const show = async () => {
    setBusy(true);
    try {
      const card = await phonePairCode();
      setShown({ ...card, until: Date.now() / 1000 + card.goodForSecs });
    } catch (e) {
      toast.error(String(e));
    } finally {
      setBusy(false);
    }
  };

  if (!shown) {
    return (
      <button type="button" className="btn" disabled={busy} onClick={() => void show()}>
        <BusyLabel busy={busy} idle="Pair a phone…" working="Making a code…" />
      </button>
    );
  }
  const left = shown.until - now;
  if (left <= 0) {
    return (
      <div className="ph-pair-text">
        <div className="ig-note">That code is out of date.</div>
        <button type="button" className="btn" disabled={busy} onClick={() => void show()}>
          <BusyLabel busy={busy} idle="Show a new code" working="Making a code…" />
        </button>
      </div>
    );
  }
  return (
    <div className="ph-pair">
      {/* Black on white in every theme: a camera has to read it. */}
      <svg
        className="ph-qr"
        viewBox={`0 0 ${shown.qr.size} ${shown.qr.size}`}
        shapeRendering="crispEdges"
        role="img"
        aria-label="Pairing code"
      >
        <rect width="100%" height="100%" fill="white" />
        <path d={shown.qr.path} fill="black" />
      </svg>
      <div className="ph-pair-text">
        <div className="ig-note">
          Open trace on the phone and scan this. It works once, for {timeLeft(left)} more.
        </div>
        <div className="ph-pair-actions">
          <IconButton
            label="Copy code"
            onClick={() =>
              copyPlain(shown.code).then(
                () => toast.success("Code copied"),
                () => toast.error("Couldn't copy to clipboard")
              )
            }
          >
            <I.Copy size={14} />
          </IconButton>
          <button type="button" className="btn" onClick={hide}>
            Hide
          </button>
        </div>
      </div>
    </div>
  );
}
