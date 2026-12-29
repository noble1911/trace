import { StatusLight } from "@/components/StatusLight";
import type { PhoneBoard, PhoneCard } from "@/ipc/phoneBoards";
import type { PhoneAgent } from "@/ipc/phones";
import { lightOf } from "./AgentRow";
import { CardActions } from "./CardActions";
import { go } from "./nav";

interface CardRowProps {
  address: string;
  board: PhoneBoard;
  card: PhoneCard;
  /** The agent on it, if it has one. */
  agent: PhoneAgent | undefined;
  isUp: boolean;
  /** Tapped, so it shows what can be done with it. */
  isPicked: boolean;
  onPick: () => void;
}

/** One card in a column. A tap shows its actions in place, one card at a time. */
export function CardRow({ address, board, card, agent, isUp, isPicked, onPick }: CardRowProps) {
  const facts = [card.type, card.assignee].filter(Boolean).join(" · ");
  const light = agent && lightOf(agent);
  return (
    <article className={`mo-ticket${isPicked ? " picked" : ""}`}>
      <button type="button" className="mo-ticket-open" aria-expanded={isPicked} onClick={onPick}>
        <span className="mo-agent-facts">
          <span className="mo-key">{card.key}</span>
          {facts && ` · ${facts}`}
        </span>
        <span className="mo-card-title">{card.title}</span>
        <span className="mo-agent-facts">
          {light ? (
            <StatusLight
              light={light}
              variant="word"
              label={light === "attention" ? agent.ask?.label : undefined}
            />
          ) : (
            "No agent yet"
          )}
        </span>
      </button>
      {agent && !isPicked && (
        <button
          type="button"
          className="btn xs mo-ticket-agent"
          onClick={() => go({ name: "agent", address, workspaceId: card.key })}
        >
          Open agent
        </button>
      )}
      {isPicked && (
        <CardActions
          address={address}
          board={board}
          cardKey={card.key}
          column={card.column}
          hasAgent={agent !== undefined}
          isUp={isUp}
        >
          <button
            type="button"
            className="btn"
            onClick={() => go({ name: "card", address, board: board.key, key: card.key })}
          >
            Details
          </button>
        </CardActions>
      )}
    </article>
  );
}
