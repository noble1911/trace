import { useEffect, useState } from "react";
import { I } from "@/components/Icon";
import { IconButton } from "@/components/IconButton";
import { ConfirmPrompt } from "@/components/InlineConfirm";
import { type MenuItem, MoreTrigger, PopMenu } from "@/components/PopMenu";
import { StatusLight } from "@/components/StatusLight";
import type { AgentRef } from "@/ipc/mobile";
import type { PhoneAgent } from "@/ipc/phones";
import { factsOf, lightOf } from "./AgentRow";
import { askAgent } from "./actions";
import { useAlerts, useIsMuted } from "./alertStore";
import { Bar } from "./Bar";
import { MachineNotice } from "./Notices";
import { RemoteChat } from "./RemoteChat";
import { useIsStarting } from "./starting";
import { useAgent, useMachine, useMobile } from "./store";
import { TerminalAgent } from "./TerminalAgent";

/** One agent: read it, answer it, write to it, start and stop it. */
export function AgentScreen({ agent }: { agent: AgentRef }) {
  const machine = useMachine(agent.address);
  const entry = useAgent(agent);
  const isUp = machine?.status === "connected";
  const isStarting = useIsStarting(agent);
  const hasOthers = useMobile((s) => s.machines.length > 1);
  const [isStopAsked, setStopAsked] = useState(false);
  const isStopped = !entry || lightOf(entry) === "stopped";
  // A question about one run doesn't carry over to the next.
  useEffect(() => {
    if (isStopped) setStopAsked(false);
  }, [isStopped]);
  if (!entry) {
    return (
      <div className="mo-screen">
        <Bar title="Agent" />
        <div className="mo-pad">
          <div className="ib-empty">
            {isStarting
              ? "Starting…"
              : machine?.isListed
                ? "This agent isn't there any more."
                : "Reading this agent…"}
          </div>
        </div>
      </div>
    );
  }
  const facts =
    hasOthers && machine
      ? [machine.name, entry.kind === "ticket" && entry.workspaceId, entry.repo]
          .filter(Boolean)
          .join(" · ")
      : factsOf(entry);
  return (
    <div className="mo-screen">
      <Bar title={entry.title} detail={<Facts agent={agent} entry={entry} facts={facts} />}>
        <AgentActions
          agent={agent}
          entry={entry}
          isUp={isUp}
          onAskStop={() => setStopAsked(true)}
        />
      </Bar>
      {isStopAsked && !isStopped && (
        <div className="mo-stop">
          <ConfirmPrompt
            message="Stop this agent? Its conversation is kept."
            confirmLabel="Stop"
            onCancel={() => setStopAsked(false)}
            onConfirm={() => {
              setStopAsked(false);
              void askAgent(agent, "stop");
            }}
          />
        </div>
      )}
      {machine && <MachineNotice machine={machine} />}
      {entry.transport === "chat" ? (
        <RemoteChat agent={agent} isUp={isUp} isStopped={isStopped} />
      ) : (
        <TerminalAgent agent={agent} entry={entry} isUp={isUp} />
      )}
    </div>
  );
}

interface AgentProps {
  agent: AgentRef;
  entry: PhoneAgent;
}

/** The line under its name: its light, whether this phone is quiet about it, where it is. */
function Facts({ agent, entry, facts }: AgentProps & { facts: string }) {
  const isMuted = useIsMuted(agent);
  return (
    <span className="mo-facts-line">
      <StatusLight light={lightOf(entry)} />
      {isMuted && (
        <>
          <I.BellOff size={12} /> Muted{facts && " · "}
        </>
      )}
      {facts}
    </span>
  );
}

interface AgentActionsProps extends AgentProps {
  isUp: boolean;
  /** Ask before stopping it: this button is easily caught by a thumb. */
  onAskStop: () => void;
}

function AgentActions({ agent, entry, isUp, onAskStop }: AgentActionsProps) {
  const [doing, setDoing] = useState<string | null>(null);
  const isMuted = useIsMuted(agent);
  const mute = useAlerts((s) => s.mute);
  const run = (word: string, type: "start" | "interrupt") => async () => {
    setDoing(word);
    await askAgent(agent, type);
    setDoing(null);
  };
  const isStopped = lightOf(entry) === "stopped";
  const alerts: MenuItem = {
    label: isMuted ? "Unmute alerts" : "Mute alerts",
    detail: isMuted ? "Hear from it on this phone again" : "This phone says nothing about it",
    onSelect: () => void mute(agent, !isMuted),
  };
  const items: MenuItem[] = [
    {
      label: "Stop its turn",
      detail: "It stays running, ready for a message",
      disabled: !isUp || entry.light === "ready",
      onSelect: () => void run("Stopping…", "interrupt")(),
    },
  ];
  return (
    <>
      {isStopped ? (
        <button
          type="button"
          className="btn"
          disabled={!isUp || doing !== null}
          onClick={() => void run("Starting…", "start")()}
        >
          <I.Play size={14} /> {doing ?? "Start"}
        </button>
      ) : (
        <IconButton
          label="Stop the agent…"
          className="ghost"
          disabled={!isUp || doing !== null}
          onClick={onAskStop}
        >
          <I.Stop size={14} />
        </IconButton>
      )}
      <PopMenu
        trigger={({ open, toggle }) => (
          <MoreTrigger toggle={toggle} open={open} label="More actions" className="ghost" />
        )}
        sections={[{ items: isStopped ? [] : items }, { items: [alerts] }]}
      />
    </>
  );
}
