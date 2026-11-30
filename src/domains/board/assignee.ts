import type { Issue, ProviderKind } from "../issues/types.ts";

// Whose tickets a board shows. One rule for the board, its stats panel and the
// assistant's snapshot, so they never disagree. Pure, so `npm test` can load it.

type Assigned = Pick<Issue, "assignee">;

/**
 * The assignee a board is filtered to: `null` for everyone. A trace board (custom) has
 * no assignees, so it always shows everyone, whatever filter was saved for the trackers'
 * boards. Otherwise the saved filter (`null` = everyone, an accountId = that person), and
 * until the user has picked one (`undefined`), themselves.
 *
 * A person with no tickets on this board filters to nothing, so it shows everyone
 * instead: the avatar row only offers people on the board, so that filter could be
 * neither seen nor undone. It happens on a support board (Pylon) whose tickets are
 * mostly unassigned, and with a pick saved on another tracker's board.
 */
export function effectiveAssignee(
  provider: ProviderKind | null,
  saved: string | null | undefined,
  currentUserId: string | null,
  issues: readonly Assigned[]
): string | null {
  if (provider === "custom") return null;
  const wanted = saved === undefined ? currentUserId : saved;
  if (wanted === null) return null;
  return issues.some((i) => i.assignee?.accountId === wanted) ? wanted : null;
}

/**
 * Whether the avatar row has anything to offer: a filter is on, or picking someone
 * would hide some tickets (two people, or one person and unassigned tickets).
 */
export function canFilterByAssignee(
  issues: readonly Assigned[],
  people: readonly string[],
  selected: string | null
): boolean {
  if (selected !== null) return true;
  return people.some((p) => issues.some((i) => i.assignee?.accountId !== p));
}
