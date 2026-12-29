import { openUrl } from "@tauri-apps/plugin-opener";
import { toast } from "@/app/toast";
import { I } from "@/components/Icon";
import { IconButton } from "@/components/IconButton";
import { StatusLight } from "@/components/StatusLight";
import { fullTime, shortTime } from "@/domains/plans/time";
import { TRACKER_NAMES } from "@/domains/sidebar/items";
import type { PhoneCardDetail, PhoneComment } from "@/ipc/phoneBoards";
import { lightOf } from "./AgentRow";
import { Bar } from "./Bar";
import { boards, cardDetails } from "./boardStore";
import { timeOf } from "./boardView";
import { CardActions } from "./CardActions";
import { CardText } from "./CardText";
import { Empty, StaleNotice, Unread } from "./Empty";
import { MachineNotice } from "./Notices";
import { reasonOf } from "./reads";
import { ticketAgent, useMachine } from "./store";

interface CardScreenProps {
  address: string;
  board: string;
  cardKey: string;
}

/** One card: read it, move it, and put an agent on it. */
export function CardScreen({ address, board: boardKey, cardKey }: CardScreenProps) {
  const machine = useMachine(address);
  const isUp = machine?.status === "connected";
  const { value: board } = boards.useRead(isUp, address, boardKey);
  const read = cardDetails.useRead(isUp, address, boardKey, cardKey);
  const card = board?.cards.find((c) => c.key === cardKey);
  const agent = ticketAgent(machine?.agents ?? [], cardKey);
  const url = read.value?.url;
  const facts = card && [card.type, card.assignee ?? "Unassigned", ...card.labels];

  return (
    <div className="mo-screen">
      <Bar title={cardKey} detail={board?.name}>
        {agent && <StatusLight light={lightOf(agent)} variant="pill" />}
        {board && url && /^https?:/.test(url) && (
          <IconButton
            label={`Open in ${TRACKER_NAMES[board.tracker]}`}
            className="ghost"
            onClick={() => void openUrl(url).catch((e) => toast.error(reasonOf(e)))}
          >
            <I.External size={16} />
          </IconButton>
        )}
      </Bar>
      {machine && <MachineNotice machine={machine} />}
      <StaleNotice read={read} isUp={isUp} />
      <div className="mo-page mo-reading">
        {card && <h2>{card.title}</h2>}
        {facts && <p className="mo-meta">{facts.filter(Boolean).join(" · ")}</p>}
        {read.value ? (
          <CardDetail detail={read.value} />
        ) : (
          <Unread
            read={read}
            isUp={isUp}
            what="the card"
            onRetry={() => void cardDetails.read(address, boardKey, cardKey)}
          />
        )}
      </div>
      {board && (
        <div className="mo-foot">
          <CardActions
            address={address}
            board={board}
            cardKey={cardKey}
            column={card?.column ?? -1}
            hasAgent={agent !== undefined}
            isUp={isUp}
          />
        </div>
      )}
    </div>
  );
}

function CardDetail({ detail }: { detail: PhoneCardDetail }) {
  const { description, comments, commentsError, olderComments = 0 } = detail;
  return (
    <>
      {description?.trim() ? (
        <CardText text={description} />
      ) : (
        <p className="mo-meta">No description.</p>
      )}
      <section>
        <h3 className="mo-label">Comments</h3>
        {olderComments > 0 && (
          <p className="mo-meta mo-older">
            {olderComments === 1
              ? "1 older comment isn't shown."
              : `${olderComments} older comments aren't shown.`}
          </p>
        )}
        {commentsError ? (
          <Empty text={`Couldn't read the comments: ${commentsError}`} />
        ) : comments.length === 0 ? (
          <p className="mo-meta">No comments yet.</p>
        ) : (
          comments.map((comment, i) => (
            // biome-ignore lint/suspicious/noArrayIndexKey: a thread's comments are positional
            <Comment key={i} comment={comment} />
          ))
        )}
      </section>
    </>
  );
}

function Comment({ comment }: { comment: PhoneComment }) {
  const at = timeOf(comment.at);
  return (
    <article className="mo-comment">
      <div className="mo-comment-head">
        <span className="mo-comment-author">{comment.author}</span>
        {comment.isInternal && <span>Internal</span>}
        {at !== null && (
          <time className="mo-time" dateTime={new Date(at).toISOString()} title={fullTime(at)}>
            {shortTime(at)}
          </time>
        )}
      </div>
      <CardText text={comment.body} />
    </article>
  );
}
