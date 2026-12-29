import { InlineConfirm } from "@/components/InlineConfirm";
import type { MobileMachine } from "@/ipc/mobile";
import { spell } from "./silence";

const WORD = { connecting: "Connecting…", connected: "Connected", down: "Can't reach it" };

/** One paired computer: whether it's connected, and how steadily. */
export function MachineCard({
  machine: m,
  onForget,
}: {
  machine: MobileMachine;
  onForget: () => void;
}) {
  return (
    <section className="mo-card">
      <div className="mo-card-head">
        <div className="mo-grow">
          <h2>{m.name}</h2>
          <div className="mo-meta">{WORD[m.status]}</div>
        </div>
        <InlineConfirm
          label="Forget"
          message="Stop following it?"
          confirmLabel="Forget"
          onConfirm={onForget}
        />
      </div>
      {m.status === "down" && m.detail && <p className="mo-note">{m.detail}</p>}
      <dl className="mo-facts">
        <dt>Longest silence</dt>
        <dd>{spell(m.longestSilence)}</dd>
        <dt>Dropped</dt>
        <dd>{m.drops === 1 ? "1 time" : `${m.drops} times`}</dd>
      </dl>
    </section>
  );
}
