import { useState } from "react";
import { askCamera, mobilePair } from "@/ipc/mobile";
import { ScanScreen } from "./ScanScreen";
import { type Scan, startScan } from "./scan";

const words = (e: unknown) => (e instanceof Error ? e.message : String(e));

/** Pair with a computer: scan the code it shows, or paste it. */
export function PairForm({ first, onPaired }: { first: boolean; onPaired: () => void }) {
  const [code, setCode] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [scanning, setScanning] = useState<Scan | null>(null);

  const pair = async (value: string) => {
    try {
      await mobilePair(value);
      setCode("");
      setError(null);
      onPaired();
    } catch (e) {
      setError(words(e));
    }
  };

  const scan = async () => {
    try {
      if (!(await askCamera())) {
        setError("Allow the camera to scan a code, or paste it below.");
        return;
      }
      const scan = startScan();
      setScanning(scan);
      const found = await scan.found;
      if (found !== null) await pair(found);
    } catch (e) {
      setError(words(e));
    } finally {
      setScanning(null);
    }
  };

  return (
    <section className="mo-card">
      <h2>{first ? "Pair a computer" : "Pair another computer"}</h2>
      <p className="mo-meta">
        In trace on that computer: Integrations, Tailscale, Mobile control. Tailscale has to be on
        here too.
      </p>
      <button
        type="button"
        className={first ? "btn primary mo-wide" : "btn mo-wide"}
        onClick={() => void scan()}
      >
        Scan its code
      </button>
      <form
        className="mo-paste"
        onSubmit={(e) => {
          e.preventDefault();
          void pair(code);
        }}
      >
        <input
          className="mo-input"
          value={code}
          onChange={(e) => setCode(e.target.value)}
          placeholder="Or paste it"
          aria-label="Pairing code"
          autoCapitalize="off"
          autoComplete="off"
          spellCheck={false}
        />
        <button type="submit" className="btn" disabled={!code.trim()}>
          Pair
        </button>
      </form>
      {error && <p className="mo-note">{error}</p>}
      {scanning && <ScanScreen onCancel={scanning.cancel} />}
    </section>
  );
}
