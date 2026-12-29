import { useEffect } from "react";
import { Toaster } from "@/components/Toaster";
import { AddCardScreen } from "./AddCardScreen";
import { AddMachineScreen } from "./AddMachineScreen";
import { AgentScreen } from "./AgentScreen";
import { AgentsScreen } from "./AgentsScreen";
import { BoardScreen } from "./BoardScreen";
import { BoardsScreen } from "./BoardsScreen";
import { CardScreen } from "./CardScreen";
import { ComputersScreen } from "./ComputersScreen";
import { MachinesScreen } from "./MachinesScreen";
import { NewSessionScreen } from "./NewSessionScreen";
import { go, isAtStart, type Screen, useScreen } from "./nav";
import { SubagentScreen } from "./SubagentScreen";
import { useMobile } from "./store";
import { useMobileServices } from "./useMobileServices";

/** The phone app: every agent on the computers it's paired with. */
export function MobileApp() {
  const screen = useScreen();
  useMobileServices(screen);
  const isLoaded = useMobile((s) => s.isLoaded);
  const isPaired = useMobile((s) => s.machines.length > 0);
  const isOnly = useMobile((s) => s.machines.length === 1);
  // With one computer there's nothing to pick: open on its agents, with back still here.
  useEffect(() => {
    if (isLoaded && isOnly && isAtStart()) go({ name: "agents" });
  }, [isLoaded, isOnly]);
  if (!isLoaded) return null;
  return (
    <>
      {isPaired ? <Shown screen={screen} /> : <ComputersScreen />}
      <Toaster />
    </>
  );
}

const at = ({ address, board }: { address: string; board: string }) => ({ address, board });

function Shown({ screen }: { screen: Screen }) {
  switch (screen.name) {
    case "machines":
      return <MachinesScreen />;
    case "addMachine":
      return <AddMachineScreen />;
    case "agents":
      return <AgentsScreen />;
    case "computers":
      return <ComputersScreen />;
    case "agent":
      return <AgentScreen key={`${screen.address}/${screen.workspaceId}`} agent={screen} />;
    case "subagent":
      return <SubagentScreen agent={screen} callId={screen.callId} />;
    case "newSession":
      return <NewSessionScreen key={screen.address} address={screen.address} />;
    case "boards":
      return <BoardsScreen />;
    case "board":
      return <BoardScreen key={`${screen.address}/${screen.board}`} {...at(screen)} />;
    case "card":
      return <CardScreen key={screen.key} {...at(screen)} cardKey={screen.key} />;
    case "addCard":
      return <AddCardScreen {...at(screen)} column={screen.column} />;
  }
}
