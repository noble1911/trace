import { useEffect, useRef } from "react";
import { I } from "@/components/Icon";
import { Spinner } from "@/components/Spinner";
import { agentLabel } from "@/domains/agent/providerLabel";
import type { PhonePlaces } from "@/ipc/phoneBoards";
import { Bar } from "./Bar";
import { Unread } from "./Empty";
import { MachineNotice } from "./Notices";
import { replace } from "./nav";
import { agentFor, repoFor } from "./newSession";
import { editDraft, places, startSession, useSessionDraft } from "./sessionDrafts";
import { useMachine } from "./store";

/** Start a session on a computer: what to do, and where. */
export function NewSessionScreen({ address }: { address: string }) {
  const machine = useMachine(address);
  const isUp = machine?.status === "connected";
  const read = places.useRead(isUp, address);
  return (
    <div className="mo-screen">
      <Bar title="New session" detail={machine && `on ${machine.name}`} />
      {machine && <MachineNotice machine={machine} />}
      {read.value ? (
        <SessionForm address={address} at={read.value} isUp={isUp} on={machine?.name} />
      ) : (
        <Unread
          read={read}
          isUp={isUp}
          what="its repositories"
          onRetry={() => void places.read(address)}
        />
      )}
    </div>
  );
}

interface SessionFormProps {
  address: string;
  at: PhonePlaces;
  isUp: boolean;
  /** The computer's name, so you always know where it will run. */
  on: string | undefined;
}

function SessionForm({ address, at, isUp, on }: SessionFormProps) {
  const draft = useSessionDraft(address);
  const isHere = useRef(false);
  useEffect(() => {
    isHere.current = true;
    return () => {
      isHere.current = false;
    };
  }, []);

  const start = async () => {
    const workspaceId = await startSession(address, at);
    // Gone elsewhere since: it's in the list, and the screen you're on stays.
    if (workspaceId && isHere.current) replace({ name: "agent", address, workspaceId });
  };

  return (
    <form
      className="mo-page mo-form"
      onSubmit={(e) => {
        e.preventDefault();
        void start();
      }}
    >
      <div className="field">
        <label htmlFor="session-task">What should it do?</label>
        <textarea
          id="session-task"
          className="mo-task"
          value={draft.text}
          onChange={(e) => editDraft(address, { text: e.target.value })}
          disabled={draft.isStarting}
        />
      </div>
      <div className="field">
        <label htmlFor="session-repo">Repository</label>
        <select
          id="session-repo"
          className="mo-select"
          value={repoFor(at, draft) ?? ""}
          onChange={(e) => editDraft(address, { repo: e.target.value || null })}
          disabled={draft.isStarting}
        >
          {at.repos.map((repo) => (
            <option key={repo} value={repo}>
              {repo}
            </option>
          ))}
          <option value="">No repository</option>
        </select>
      </div>
      {at.agents.length > 1 && (
        <div className="field">
          <label htmlFor="session-agent">Agent</label>
          <select
            id="session-agent"
            className="mo-select"
            value={agentFor(at, draft)}
            onChange={(e) =>
              editDraft(address, { agent: at.agents.find((a) => a === e.target.value) })
            }
            disabled={draft.isStarting}
          >
            {at.agents.map((agent) => (
              <option key={agent} value={agent}>
                {agentLabel(agent)}
                {agent === at.defaultAgent && " · machine's default"}
              </option>
            ))}
          </select>
        </div>
      )}
      {draft.error && (
        <p className="mo-error" role="alert">
          {draft.error}
        </p>
      )}
      <button
        type="submit"
        className="btn primary mo-wide"
        disabled={!isUp || draft.isStarting || !draft.text.trim()}
      >
        {draft.isStarting ? <Spinner /> : <I.Play size={14} />}
        {draft.isStarting ? "Starting…" : on ? `Start on ${on}` : "Start"}
      </button>
    </form>
  );
}
