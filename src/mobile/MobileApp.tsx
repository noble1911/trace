import { Toaster } from "@/components/Toaster";
import { AgentScreen } from "./AgentScreen";
import { AgentsScreen } from "./AgentsScreen";
import { ComputersScreen } from "./ComputersScreen";
import { type Screen, useScreen } from "./nav";
import { SubagentScreen } from "./SubagentScreen";
import { useMobile } from "./store";
import { useMobileServices } from "./useMobileServices";

/** The phone app: every agent on the computers it's paired with. */
export function MobileApp() {
  const screen = useScreen();
  useMobileServices(screen);
  const isLoaded = useMobile((s) => s.isLoaded);
  const isPaired = useMobile((s) => s.machines.length > 0);
  if (!isLoaded) return null;
  return (
    <>
      {isPaired ? <Shown screen={screen} /> : <ComputersScreen />}
      <Toaster />
    </>
  );
}

function Shown({ screen }: { screen: Screen }) {
  switch (screen.name) {
    case "agents":
      return <AgentsScreen />;
    case "computers":
      return <ComputersScreen />;
    case "agent":
      return <AgentScreen key={`${screen.address}/${screen.workspaceId}`} agent={screen} />;
    case "subagent":
      return <SubagentScreen agent={screen} callId={screen.callId} />;
    default:
      return null;
  }
}
