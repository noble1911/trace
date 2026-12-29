import type { PhoneBoard, PhoneCard, PhoneComment } from "../../ipc/phoneBoards.ts";
import { columnCategory } from "../boards/columns.ts";
import type { BoardData, Issue, IssueComment, ProviderKind } from "../issues/types.ts";

// A board and a card's comments as a phone is sent them. Pure, so `npm test` can load it.

/** The link to a phone drops a message over 1 MB (`trace_peer::ws`), and the connection
 * with it, so an answer stops short of that. */
const MAX_BYTES = 700 * 1024;

const encoder = new TextEncoder();
const bytes = (value: unknown) => encoder.encode(JSON.stringify(value)).length;

/** As many of `items`, from the first, as fit in `max` bytes. */
export function fitting<T>(items: readonly T[], max: number): T[] {
  let size = 0;
  const end = items.findIndex((item) => {
    size += bytes(item) + 1;
    return size > max;
  });
  return end === -1 ? [...items] : items.slice(0, end);
}

function toCard(issue: Issue, data: BoardData, me: string | undefined): PhoneCard {
  return {
    key: issue.key,
    title: issue.summary,
    column: data.columns.findIndex((c) => c.statuses.some((s) => s.id === issue.statusId)),
    type: issue.issueType,
    priority: issue.priority,
    labels: issue.labels,
    assignee: issue.assignee?.displayName ?? null,
    isMine: me !== undefined && issue.assignee?.accountId === me,
  };
}

/** `me` is the account this computer is signed in to the board's tracker with. Cards come in
 * the board's order; if they won't all fit, finished ones are left out first. */
export function toPhoneBoard(
  key: string,
  tracker: ProviderKind,
  data: BoardData,
  me: string | undefined,
  max = MAX_BYTES
): PhoneBoard {
  const isDone = (i: Issue) => i.statusCategory === "done";
  const byNeed = [...data.issues.filter((i) => !isDone(i)), ...data.issues.filter(isDone)];
  const cards = new Map(
    fitting(
      byNeed.map((i) => toCard(i, data, me)),
      max
    ).map((c) => [c.key, c])
  );
  return {
    key,
    name: data.boardName,
    tracker,
    sprint: data.sprintName ?? null,
    columns: data.columns.map((c) => ({ name: c.name, category: columnCategory(c) })),
    cards: data.issues.flatMap((i) => cards.get(i.key) ?? []),
    left: data.issues.length - cards.size,
    canAdd: tracker === "custom",
  };
}

/** A description as Markdown, cut (and saying so) if it alone would fill the answer. JSON
 * can take several bytes a character, so the cut goes by its encoded size. */
export function toPhoneDescription(text: string | null | undefined, max = MAX_BYTES / 2) {
  if (!text) return null;
  if (bytes(text) <= max) return text;
  let end = text.length;
  while (bytes(text.slice(0, end)) > max) end = Math.floor(end / 2);
  return `${text.slice(0, end)}\n\n*The rest is too long to show here.*`;
}

/** The comments, oldest first. If they won't all fit, the oldest are left out. */
export function toPhoneComments(comments: readonly IssueComment[], max = MAX_BYTES / 2) {
  const all = comments.map(
    (c): PhoneComment => ({
      author: c.author,
      at: c.created ?? null,
      isInternal: c.isInternal,
      body: c.body,
    })
  );
  const kept = fitting(all.reverse(), max).reverse();
  return { comments: kept, olderComments: comments.length - kept.length };
}
