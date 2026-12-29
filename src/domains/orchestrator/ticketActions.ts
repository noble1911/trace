import { fromPhone } from "@/domains/activity/phone";
import { activity } from "@/domains/activity/store";
import type { ActivityActor } from "@/domains/activity/types";
import type { Transport } from "@/domains/agentChat/types";
import { str } from "@/domains/agentTools/args";
import { creatorFromCaller } from "@/domains/agentTools/callerOrigin";
import { pickRepo, repoChoices } from "@/domains/agentTools/repoRules";
import { startOfWorkStatus } from "@/domains/board/columns";
import { useBoardStore } from "@/domains/board/store";
import { trackerForIssueKey } from "@/domains/issues/types";
import type { CreatedBy } from "@/domains/sessions/types";
import { commentOnIssue, transitionIssue } from "@/ipc/issues";
import { listRepos, setIssueRepo } from "@/ipc/repos";
import { issueKeyFrom, type LocatedIssue, locateIssue } from "./boardLookup";
import { type MoveTarget, noColumnMessage, resolveTarget } from "./boardRef";

// move_issue, start_agent and comment_on_issue for a ticket on any board. The ticket's
// board comes from `locateIssue`; the shown board's UI is refreshed after a change, any
// other board is left as it is (there is nothing on screen to update). `moveTicket` and
// `startTicket` do the work and throw why they couldn't: a phone's board uses them too
// (`domains/phones/boards.ts`).

/** Who's acting, for the activity log: the user unless it says, from `phone` if they are. */
interface By {
  actor?: ActivityActor;
  phone?: string;
}

function logMove(key: string, to: string, { actor, phone }: By): void {
  const data = fromPhone(phone);
  activity.log({ kind: "transition", actor, issueKey: key, title: `→ ${to}`, data });
}

const reason = (e: unknown) => (e instanceof Error ? e.message : String(e));

/** The ticket named by `issue_key` (and optional `board`), or the sentence saying why not. */
async function located(input: unknown): Promise<LocatedIssue | string> {
  const raw = str(input, "issue_key");
  if (!raw) return "Error: missing issue_key.";
  try {
    return await locateIssue(raw, str(input, "board"));
  } catch (e) {
    return reason(e);
  }
}

/** Move a ticket to `target`, reloading its board if it's on screen. Throws the tracker's
 * reason when it can't: a raw transition, not the board's optimistic `moveIssue`, so the
 * caller hears the real outcome. */
export async function moveTicket(
  { key, board }: LocatedIssue,
  target: MoveTarget,
  by: By
): Promise<void> {
  await transitionIssue(
    board.provider,
    key,
    target.statuses.map((s) => s.id)
  );
  logMove(key, target.name, by);
  if (board.shown) await useBoardStore.getState().refresh();
}

/** Move a ticket to a column (or status) of its own board. */
export async function moveIssueTool(input: unknown, actor: ActivityActor): Promise<string> {
  const found = await located(input);
  if (typeof found === "string") return found;
  const { key, issue, board } = found;
  const want = str(input, "target_status");
  const target = resolveTarget(board.data.columns, want);
  if (!target) return noColumnMessage(board.data.columns, want);
  if (target.statuses.some((s) => s.id === issue.statusId)) {
    return `${key} is already in ${target.name}.`;
  }
  try {
    await moveTicket(found, target, { actor });
    return `Moved ${key} to ${target.name}.`;
  } catch (e) {
    return `Couldn't move ${key}: ${reason(e)}`;
  }
}

/** Comment on a ticket. The key alone says which tracker; no board needed. */
export async function commentTool(input: unknown): Promise<string> {
  const key = issueKeyFrom(str(input, "issue_key"));
  if (!key) return "Error: missing issue_key.";
  const body = str(input, "body");
  if (!body) return "Error: empty comment.";
  try {
    await commentOnIssue(trackerForIssueKey(key), key, body);
    return `Commented on ${key}.`;
  } catch (e) {
    return `Couldn't comment on ${key}: ${reason(e)}`;
  }
}

/** Move a ticket to its board's first in-progress column, unless it's in progress: the
 * words to add to the reply. A failed move is said, not thrown: the agent runs anyway. */
async function moveToStartOfWork({ key, issue, board }: LocatedIssue, by: By): Promise<string> {
  const target = startOfWorkStatus(board.data.columns);
  if (issue.statusCategory === "indeterminate" || !target) return "";
  try {
    await transitionIssue(board.provider, key, [target.id]);
    logMove(key, target.name, by);
    return ` and moved it to ${target.name}`;
  } catch (e) {
    return ` (couldn't move it: ${reason(e)})`;
  }
}

/** The start error the board's repo picker keys on (`board_settings::start_repo::NO_REPO`). */
const NO_REPO = "No repository assigned";

/** Which of the configured repos (paths) a ticket without one runs in. Throws when there's
 * no answer, which is then why the start failed. */
export type RepoAnswer = (repos: string[]) => string;

/**
 * Run `launch`; if the ticket has no repository (none of its own, no mapping, none
 * set for its board), take the caller's answer and run it again. An answer never
 * overrides a repository the ticket or its board already has.
 */
async function withRepo(
  key: string,
  answer: RepoAnswer,
  launch: () => Promise<void>
): Promise<void> {
  try {
    await launch();
    return;
  } catch (e) {
    if (!reason(e).includes(NO_REPO)) throw e;
    await setIssueRepo(key, answer(await listRepos()));
  }
  await launch();
}

interface StartTicket extends By {
  repoFor: RepoAnswer;
  createdBy?: CreatedBy;
  /** Unset keeps the ticket's last, else Settings' default. */
  transport?: Transport;
}

/**
 * Start a ticket's agent on its kickoff brief, then move its card to In Progress (unless
 * it is), reloading its board if it's on screen. Answers how the move went, as words to add
 * to a reply. The card moves only once the agent has started, so a failed start, which
 * throws, leaves it where it was.
 */
export async function startTicket(
  found: LocatedIssue,
  { repoFor, actor, phone, createdBy, transport }: StartTicket
): Promise<string> {
  const { key, issue, board } = found;
  const { launchIssueAgent, kickoffPrompt } = await import("@/domains/agent/launch");
  const { boardKey } = board;
  const prompt = await kickoffPrompt(issue, board.provider, boardKey);
  await withRepo(key, repoFor, () =>
    launchIssueAgent(key, { prompt, actor, phone, createdBy, issue, boardKey, transport })
  );
  const moved = await moveToStartOfWork(found, { actor, phone });
  if (board.shown) await useBoardStore.getState().refresh();
  return moved;
}

/** Begin work on a ticket: start its agent and move it to In Progress (unless it is). */
export async function startAgentTool(
  input: unknown,
  actor: ActivityActor,
  caller = ""
): Promise<string> {
  const found = await located(input);
  if (typeof found === "string") return found;
  const { key, board } = found;
  const store = useBoardStore.getState();
  if (store.runningAgents.has(key)) return `An agent is already running on ${key}.`;
  const done = (moved: string) =>
    `Started an agent on ${key}${moved}. It's been handed the kickoff brief and is working: no follow-up message is needed.`;
  const repo = str(input, "repo");
  // An agent's start names that agent (from its own MCP header) as who started it.
  const createdBy = actor === "agent" ? await creatorFromCaller(caller) : undefined;

  if (board.shown && actor !== "agent" && !repo) {
    // The orchestrator, with you looking at the board: the board's own kickoff, which
    // asks you there for a repo when it needs one.
    const moved = await moveToStartOfWork(found, { actor });
    store.kickoff(key, actor, createdBy);
    await store.refresh();
    return done(moved);
  }
  // Otherwise launch here and wait for it, so the caller hears what really happened:
  // an agent can't answer the board's repo picker, so a ticket with no repository
  // takes the one it names, or the error says which to name.
  const repoFor = (repos: string[]) => {
    if (repo.trim()) return pickRepo(repos, repo);
    throw new Error(
      `${key} has no repository of its own and its board has none set. Call start_agent again with repo set to one of: ${repoChoices(repos)}.`
    );
  };
  try {
    return done(await startTicket(found, { repoFor, actor, createdBy }));
  } catch (e) {
    return `Couldn't start an agent on ${key}, so its card wasn't moved: ${reason(e)}`;
  }
}
