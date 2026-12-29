import { mobileForget } from "@/ipc/mobile";
import { AlertTypes } from "./AlertTypes";
import { Bar } from "./Bar";
import { LockCard } from "./LockCard";
import { MachineCard } from "./MachineCard";
import { PairForm } from "./PairForm";
import { ReadyCard } from "./ReadyCard";
import { useMobile } from "./store";

const clock = (at: number) =>
  new Date(at).toLocaleTimeString([], { hour: "2-digit", minute: "2-digit", second: "2-digit" });

/** The computers it's paired with, what alerts need, and what's happened since it started. */
export function ComputersScreen() {
  const { machines, log, ready, checkReady, refresh } = useMobile();
  const isFirst = machines.length === 0;
  return (
    <div className="mo-screen">
      <Bar title={isFirst ? "trace" : "Settings"} isFirst={isFirst} />
      <div className="mo-page">
        {machines.map((m) => (
          <MachineCard
            key={m.address}
            machine={m}
            onForget={() => void mobileForget(m.address).then(refresh)}
          />
        ))}
        {isFirst && <PairForm onPaired={() => void refresh()} />}
        {ready && <ReadyCard ready={ready} onChange={() => void checkReady()} />}
        <AlertTypes />
        <LockCard />
        {log.length > 0 && (
          <section className="mo-card">
            <h2>What happened</h2>
            {log.map((l) => (
              <div key={`${l.at}-${l.text}`} className="mo-row">
                <span className="mo-time">{clock(l.at)}</span> {l.text}
              </div>
            ))}
          </section>
        )}
      </div>
    </div>
  );
}
