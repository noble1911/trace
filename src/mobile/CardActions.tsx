import { type ReactNode, useEffect, useRef, useState } from "react";
import { toast } from "@/app/toast";
import { I } from "@/components/Icon";
import { Spinner } from "@/components/Spinner";
import { mobileAsk, mobileFetch } from "@/ipc/mobile";
import type { PhoneBoard } from "@/ipc/phoneBoards";
import { boards } from "./boardStore";
import { withMoved } from "./boardView";
import { ChoiceSheet } from "./ChoiceSheet";
import { go } from "./nav";
import { reasonOf } from "./reads";
import { markStarting } from "./starting";

interface CardActionsProps {
  address: string;
  board: PhoneBoard;
  cardKey: string;
  /** Its place in the board's columns; -1 when it isn't in one. */
  column: number;
  hasAgent: boolean;
  isUp: boolean;
  /** More to do with it, first in the row. */
  children?: ReactNode;
}

/** What's done with a card: move it, and start its agent or open the one it has. */
export function CardActions({
  address,
  board,
  cardKey,
  column,
  hasAgent,
  isUp,
  children,
}: CardActionsProps) {
  const [doing, setDoing] = useState<"moving" | "starting" | null>(null);
  const [isMoving, setMoving] = useState(false);
  /** The repos to pick from, once the computer has said it needs one. */
  const [repos, setRepos] = useState<string[] | null>(null);
  const isHere = useRef(false);
  useEffect(() => {
    isHere.current = true;
    return () => {
      isHere.current = false;
    };
  }, []);

  const refresh = () => void boards.read(address, board.key);

  const move = async (to: string) => {
    setMoving(false);
    setDoing("moving");
    try {
      await mobileAsk(address, { type: "moveCard", board: board.key, key: cardKey, column: to });
      boards.patch([address, board.key], (b) => withMoved(b, cardKey, to));
      refresh();
    } catch (e) {
      toast.error(reasonOf(e));
    }
    setDoing(null);
  };

  const start = async (repo?: string) => {
    setRepos(null);
    setDoing("starting");
    try {
      const answer = await mobileFetch(address, {
        type: "startCard",
        board: board.key,
        key: cardKey,
        repo,
      });
      if ("repos" in answer) {
        setRepos(answer.repos);
      } else {
        const agent = { address, workspaceId: answer.workspaceId };
        markStarting(agent);
        // Starting one can move its card.
        refresh();
        if (isHere.current) go({ name: "agent", ...agent });
      }
    } catch (e) {
      toast.error(reasonOf(e));
    }
    setDoing(null);
  };

  return (
    <div className="mo-work">
      {children}
      <button
        type="button"
        className="btn"
        aria-haspopup="dialog"
        disabled={!isUp || doing !== null}
        onClick={() => setMoving(true)}
      >
        {doing === "moving" ? "Moving…" : "Move…"}
      </button>
      {hasAgent ? (
        <button
          type="button"
          className="btn primary mo-work-main"
          onClick={() => go({ name: "agent", address, workspaceId: cardKey })}
        >
          Open agent
        </button>
      ) : (
        <button
          type="button"
          className="btn primary mo-work-main"
          disabled={!isUp || doing !== null}
          onClick={() => void start()}
        >
          {doing === "starting" ? <Spinner /> : <I.Play size={14} />}
          {doing === "starting" ? "Starting…" : "Start"}
        </button>
      )}
      {isMoving && (
        <ChoiceSheet
          title={`Move ${cardKey} to`}
          choices={board.columns.map((c) => ({ id: c.name, label: c.name }))}
          current={board.columns[column]?.name}
          disabled={!isUp}
          onPick={(to) => void move(to)}
          onCancel={() => setMoving(false)}
        />
      )}
      {repos && (
        <ChoiceSheet
          title={`Which repository is ${cardKey} for?`}
          choices={repos.map((name) => ({ id: name, label: name }))}
          disabled={!isUp}
          onPick={(repo) => void start(repo)}
          onCancel={() => setRepos(null)}
        />
      )}
    </div>
  );
}
