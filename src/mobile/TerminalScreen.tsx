import type { ReactNode } from "react";
import type { AgentRef } from "@/ipc/mobile";
import { useScreenFeed } from "./screenFeed";
import { TerminalKeys } from "./TerminalKeys";
import { usePanZoom } from "./usePanZoom";
import { useRemoteTerm } from "./useRemoteTerm";

interface TerminalScreenProps {
  agent: AgentRef;
  isUp: boolean;
  isStopped: boolean;
  /** What it asks, between the screen and the keys. */
  children?: ReactNode;
}

// A terminal agent's live screen, at the size it is on its computer and scaled to fit
// here. It never asks for another size: the person at the computer is using it too.
export function TerminalScreen({ agent, isUp, isStopped, children }: TerminalScreenProps) {
  const { hostRef, termRef, sink, size } = useRemoteTerm();
  const { isShown, error } = useScreenFeed(agent, !isStopped, sink);
  const { paneRef, zoom } = usePanZoom(termRef, size);
  const note = noteFor({ isShown, isUp, isStopped, error });
  return (
    <>
      <div className="mo-term">
        <div className="mo-term-pane" ref={paneRef}>
          <div
            className="mo-term-area"
            style={{ width: size.width * zoom, height: size.height * zoom }}
          >
            <div className="mo-term-host" ref={hostRef} style={{ transform: `scale(${zoom})` }} />
          </div>
        </div>
        {note && (
          <div className="mo-term-note">
            <div className="ib-empty">{note}</div>
          </div>
        )}
      </div>
      {children}
      <TerminalKeys agent={agent} termRef={termRef} isDisabled={!isUp || isStopped} />
    </>
  );
}

interface NoteFacts {
  isShown: boolean;
  isUp: boolean;
  isStopped: boolean;
  error: string | null;
}

/** What stands where the screen would be; what was drawn stays up through a drop. */
function noteFor({ isShown, isUp, isStopped, error }: NoteFacts): string | null {
  if (isShown) return null;
  if (!isUp) return "Its screen shows once that computer is connected.";
  if (!error) return "Reading its screen…";
  return isStopped ? "It isn't running. Start it to see its screen." : error;
}
