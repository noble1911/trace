import type { JournalRow } from "./types.ts";

// A workspace's journal as the renderer holds it: each row once, at its
// highest revision, in order of first appearance (`seq`). Rows arrive from
// `load_journal` and from `agent-journal` events in any order and may repeat,
// so merging is idempotent and never lets an older revision win.
//
// A row is identified by its id *and* its `seq`. An adapter retires a row it
// won't change again, and the id it had can come back on a later row, whose
// revisions start at 0 again (an agent whose stream events carry no message
// id puts every one of its messages on `msg::1`). Keyed by id alone, that new
// row reads as a stale copy of the retired one and is dropped — the agent
// answers and the conversation shows nothing. A revision only ever replaces
// the row it belongs to: same id, same seq.

export interface Journal {
  byKey: Readonly<Record<string, JournalRow>>;
  /** Every row, sorted by `seq`. A new array whenever anything changes. */
  rows: readonly JournalRow[];
  /**
   * Moves only when a row other than a message is added or revised. A streaming
   * answer revises its message row many times a second; what's derived from the
   * calls, approvals and turns (the subagent tabs) can skip those revisions.
   */
  structure: number;
}

/** A row's identity. The same id at a new `seq` is a new row, not a revision. */
export function rowKey(row: JournalRow): string {
  return `${row.seq}:${row.id}`;
}

/** One counter for every journal: a rebuilt journal never repeats a number an old one had. */
let structureSerial = 0;

export const EMPTY_JOURNAL: Journal = { byKey: {}, rows: [], structure: 0 };

/** Revisions to place by searching back from the end; more than this, one full pass. */
const FEW = 8;

/** Where the row keyed `key` sits, searching from the end (a streaming row is last, or near it). */
function indexFromEnd(rows: readonly JournalRow[], key: string): number {
  for (let i = rows.length - 1; i >= 0; i--) if (rowKey(rows[i]) === key) return i;
  return -1;
}

/**
 * Merge `incoming` into `journal`. Returns `journal` itself when nothing changed.
 *
 * A streaming answer revises one row many times a second, so this mustn't cost the
 * journal's length per revision. `byKey` is the latest journal's own index and is
 * updated in place: the journal passed in is superseded by the one returned (the
 * store always replaces it), and only an empty journal, which may be shared, is
 * copied first. A revised row is put back where it was, found from the end.
 */
export function upsertRows(journal: Journal, incoming: readonly JournalRow[]): Journal {
  const byKey =
    journal.rows.length === 0
      ? { ...journal.byKey }
      : (journal.byKey as Record<string, JournalRow>);
  const addedKeys: string[] = [];
  const revisedKeys: string[] = [];
  let structural = false;
  for (const row of incoming) {
    const key = rowKey(row);
    const current = byKey[key];
    if (current && current.revision >= row.revision) continue;
    if (row.body.kind !== "message") structural = true;
    if (current) revisedKeys.push(key);
    else addedKeys.push(key);
    byKey[key] = row;
  }
  if (addedKeys.length === 0 && revisedKeys.length === 0) return journal;
  let rows: JournalRow[];
  if (revisedKeys.length > FEW) {
    rows = journal.rows.map((r) => byKey[rowKey(r)] ?? r);
  } else {
    rows = journal.rows.slice();
    for (const key of new Set(revisedKeys)) {
      // A row added earlier in this same batch isn't in `rows` yet: it goes on below.
      const at = indexFromEnd(rows, key);
      if (at >= 0) rows[at] = byKey[key];
    }
  }
  const added = addedKeys.map((key) => byKey[key]);
  if (added.length > 0) {
    const last = rows[rows.length - 1];
    const inOrder = added.every(
      (r, i) => r.seq >= (i === 0 ? (last?.seq ?? -1) : added[i - 1].seq)
    );
    rows.push(...added);
    if (!inOrder) rows.sort((a, b) => a.seq - b.seq);
  }
  return { byKey, rows, structure: structural ? ++structureSerial : journal.structure };
}
