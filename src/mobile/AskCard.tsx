import { useState } from "react";
import { toast } from "@/app/toast";
import { StatusLight } from "@/components/StatusLight";
import { type AgentRef, mobileAsk } from "@/ipc/mobile";
import type { PhoneAsk } from "@/ipc/phones";

interface AskCardProps {
  agent: AgentRef;
  ask: PhoneAsk;
  isUp: boolean;
  /** Go to its screen, when that isn't what's shown. */
  onShowScreen?: () => void;
}

/** What a terminal agent is waiting on, with the answers it takes. */
export function AskCard({ agent, ask, isUp, onShowScreen }: AskCardProps) {
  const [isBusy, setBusy] = useState(false);
  const choose = async (choice: string) => {
    setBusy(true);
    await mobileAsk(agent.address, {
      type: "choose",
      workspaceId: agent.workspaceId,
      askId: ask.id,
      choice,
    }).catch((e) => toast.error(String(e)));
    setBusy(false);
  };
  return (
    <div className="ac-card ac-ask mo-ask">
      <div className="ac-card-head">
        <StatusLight light="attention" variant="pill" label={ask.label} />
      </div>
      {ask.detail && <pre className="tx-code ac-cmd">{ask.detail}</pre>}
      {ask.choices.length > 0 ? (
        <div className="ac-ask-actions">
          {ask.choices.map((choice, i) => (
            <button
              key={choice}
              type="button"
              className={i === 0 ? "btn primary-needs" : "btn"}
              disabled={isBusy || !isUp}
              onClick={() => void choose(choice)}
            >
              {choice}
            </button>
          ))}
        </div>
      ) : onShowScreen ? (
        <div className="ac-ask-actions">
          <button type="button" className="btn primary-needs" onClick={onShowScreen}>
            Answer on its screen
          </button>
        </div>
      ) : (
        <p className="mo-meta">Answer it with the keys below.</p>
      )}
    </div>
  );
}
