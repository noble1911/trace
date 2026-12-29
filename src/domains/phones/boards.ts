import { fromPhone } from "@/domains/activity/phone";
import { activity } from "@/domains/activity/store";
import { agentCli } from "@/domains/agent/defaults";
import { useBoardStore } from "@/domains/board/store";
import { applyBoardData } from "@/domains/boards/boardEdits";
import { useBoardRecency } from "@/domains/boards/boardRecency";
import { boardsByUse } from "@/domains/boards/railBoardList";
import { useTicketStatuses } from "@/domains/fleet/ticketStatus";
import { useIssuesStore } from "@/domains/issues/store";
import { type BoardData, boardOptionKey, type ProviderKind } from "@/domains/issues/types";
import { issueBrowseUrl } from "@/domains/issues/url";
import { type LocatedIssue, shownBoardKey } from "@/domains/orchestrator/boardLookup";
import { matchName, parseBoardRef } from "@/domains/orchestrator/boardRef";
import { moveTicket, startTicket } from "@/domains/orchestrator/ticketActions";
import { createCustomCard } from "@/ipc/customBoards";
import { getBoard, listIssueComments } from "@/ipc/issues";
import type {
  PhoneAdded,
  PhoneBoard,
  PhoneBoards,
  PhoneCardDetail,
  PhoneNeedsRepo,
  PhoneStarted,
} from "@/ipc/phoneBoards";
import { toPhoneBoard, toPhoneComments, toPhoneDescription } from "./boardShapes";
import { chatUnlessRunBefore } from "./chatFirst";
import { nameRepos, repoPath } from "./repoNames";

// A phone's boards. It reads one without changing which board this window shows, and moves
// and starts cards the way the agents' tools do (`orchestrator/ticketActions.ts`).

const reason = (e: unknown) => (e instanceof Error ? e.message : String(e));

interface ReadBoard {
  boardKey: string;
  provider: ProviderKind;
  data: BoardData;
}

/** Each board as a phone last read it, so opening or moving one of its cards needn't read
 * the whole board again. Dropped when a card on it changes. */
const lastRead = new Map<string, ReadBoard>();

function refOf(board: string) {
  const ref = parseBoardRef(board);
  if (!ref) throw new Error("That isn't one of this computer's boards.");
  return { ...ref, boardKey: boardOptionKey(ref.provider, ref.boardId) };
}

async function readBoard(board: string): Promise<ReadBoard> {
  const { provider, boardId, boardKey } = refOf(board);
  const read = { boardKey, provider, data: await getBoard(provider, boardId) };
  lastRead.set(boardKey, read);
  return read;
}

async function knownBoard(board: string): Promise<ReadBoard> {
  return lastRead.get(refOf(board).boardKey) ?? readBoard(board);
}

/** A card and its board: as last read, else read again in case it's newer than that. */
async function findCard(board: string, key: string): Promise<LocatedIssue> {
  for (const read of [knownBoard, readBoard]) {
    const found = await read(board);
    const issue = found.data.issues.find((i) => i.key === key);
    if (issue)
      return { key, issue, board: { ...found, shown: found.boardKey === shownBoardKey() } };
  }
  throw new Error(`${key} isn't on this board any more.`);
}

export function boards(): PhoneBoards {
  const known = boardsByUse(
    useIssuesStore.getState().boards,
    useBoardRecency.getState().lastOpened
  );
  return { boards: known.map(({ key, name, provider }) => ({ key, name, tracker: provider })) };
}

export async function board(key: string): Promise<PhoneBoard> {
  const { boardKey, provider, data } = await readBoard(key);
  const me = useIssuesStore.getState().users[provider]?.accountId;
  return toPhoneBoard(boardKey, provider, data, me);
}

export async function card(boardRef: string, key: string): Promise<PhoneCardDetail> {
  const { issue, board } = await findCard(boardRef, key);
  const site = useIssuesStore.getState().sessions.jira?.site;
  const about = {
    key,
    description: toPhoneDescription(issue.description),
    url: issueBrowseUrl(issue, site) ?? null,
  };
  try {
    const comments = await listIssueComments(board.provider, issue.id);
    return { ...about, ...toPhoneComments(comments), commentsError: null };
  } catch (e) {
    return { ...about, comments: [], olderComments: 0, commentsError: reason(e) };
  }
}

export async function moveCard(
  boardRef: string,
  key: string,
  column: string,
  phone: string
): Promise<void> {
  const found = await findCard(boardRef, key);
  const target = matchName(found.board.data.columns, column, (c) => c.name);
  if (!target) throw new Error(`This board has no “${column}” column any more.`);
  const isThere = (statusId: string | undefined) => target.statuses.some((s) => s.id === statusId);
  if (isThere(found.issue.statusId)) {
    // Already where it's going, as far as was known: a tracker refuses that move, so make
    // sure before calling it done.
    const { data } = await readBoard(boardRef);
    if (isThere(data.issues.find((i) => i.key === key)?.statusId)) return;
  }
  // Read again next time whether or not it worked: a refused move can mean it was out of date.
  lastRead.delete(found.board.boardKey);
  await moveTicket(found, target, { phone });
  void useTicketStatuses.getState().refresh([key]);
}

/** Thrown to stop a start that needs the phone to pick a repo first. */
class NeedsRepo extends Error {
  readonly repos: string[];
  constructor(repos: string[]) {
    super("Pick a repository for it.");
    this.repos = repos;
  }
}

/** Start a card's agent, or answer with the repos to choose from when it has none. */
export async function startCard(
  boardRef: string,
  key: string,
  repo: string | null,
  phone: string
): Promise<PhoneStarted | PhoneNeedsRepo> {
  const isRunning = () => useBoardStore.getState().runningAgents.has(key);
  if (isRunning()) return { workspaceId: key };
  const found = await findCard(boardRef, key);
  const transport = await chatUnlessRunBefore(key, agentCli());
  const repoFor = (paths: string[]) => {
    if (repo !== null) return repoPath(paths, repo);
    if (paths.length === 0) throw new Error("Add a repository to trace on this computer first.");
    throw new NeedsRepo(nameRepos(paths).map((r) => r.name));
  };
  try {
    await startTicket(found, { repoFor, transport, phone });
  } catch (e) {
    if (e instanceof NeedsRepo) return { repos: e.repos };
    throw e;
  }
  lastRead.delete(found.board.boardKey);
  void useTicketStatuses.getState().refresh([key]);
  return { workspaceId: key };
}

export interface NewCard {
  board: string;
  column: string;
  title: string;
  detail: string;
}

export async function addCard(
  { board: boardRef, column, title, detail }: NewCard,
  phone: string
): Promise<PhoneAdded> {
  const { provider, boardId } = refOf(boardRef);
  if (provider !== "custom") throw new Error("Cards can only be added to trace's own boards.");
  const summary = title.trim();
  if (!summary) throw new Error("Give the card a title.");
  const { data } = await knownBoard(boardRef);
  const columnId = matchName(data.columns, column, (c) => c.name)?.statuses[0]?.id;
  if (!columnId) throw new Error(`This board has no “${column}” column any more.`);
  const description = detail.trim() || undefined;
  const issue = await createCustomCard(boardId, { summary, description, columnId });
  activity.log({
    kind: "card-added",
    issueKey: issue.key,
    title: "added the card",
    data: fromPhone(phone),
  });
  // On screen here too, if that's the board showing. The card is made either way.
  lastRead.delete(boardOptionKey(provider, boardId));
  await readBoard(boardRef)
    .then((read) => applyBoardData(read.data))
    .catch(() => undefined);
  return { key: issue.key };
}

// A hot update would keep answering from the old copy's boards, so reload instead.
import.meta.hot?.accept(() => location.reload());
