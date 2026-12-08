// Each workspace's recent PTY output. Agents run for hours and redraw constantly, so
// this has to stay bounded. It's only a recent tail, read by search and transcripts:
// the terminal keeps its own scrollback, and writes chunks the moment they arrive.

/** One PTY output chunk. */
export interface OutputChunk {
  /** Renderer-assigned and never reused, so it still orders chunks after a trim or a
   * restart. The backend's `seq` can't: it starts again at 1 on every run. */
  id: number;
  /** The backend's counter for this run, for the history replay handoff. */
  seq: number;
  /** Base64 bytes. */
  data: string;
  /** Characters appended to this buffer so far, making its size an O(1) lookup. */
  total: number;
}

/** Per-workspace budget, in base64 characters. Same as the backend's rolling history
 * (`OUTPUT_HISTORY_CAP`): ~2 MiB encoded, ~1.5 MiB raw. */
export const OUTPUT_BUFFER_CAP = 2 * 1024 * 1024;
/** What a trim leaves behind. Well under the cap, so appends don't each trim. */
const OUTPUT_BUFFER_KEEP = (OUTPUT_BUFFER_CAP * 3) / 4;

let lastChunkId = 0;

/** The buffer with a new chunk on the end, dropping the oldest once it's over budget. */
export function appendChunk(prev: OutputChunk[], seq: number, data: string): OutputChunk[] {
  return appendChunks(prev, [{ seq, data }]);
}

/**
 * The buffer with `incoming` on the end, in order, dropping the oldest once it's
 * over budget. One copy for the lot: output arrives in bursts of small chunks, and
 * copying the buffer once per chunk cost its length each time.
 */
export function appendChunks(
  prev: OutputChunk[],
  incoming: readonly { seq: number; data: string }[]
): OutputChunk[] {
  if (incoming.length === 0) return prev;
  const out = prev.slice();
  let total = prev[prev.length - 1]?.total ?? 0;
  for (const { seq, data } of incoming) {
    total += data.length;
    out.push({ id: ++lastChunkId, seq, data, total });
  }
  const first = out[0];
  const held = total - first.total + first.data.length;
  if (held <= OUTPUT_BUFFER_CAP) return out;
  let keepFrom = 0;
  // The newest chunk always stays, however big.
  while (keepFrom < out.length - 1 && out[keepFrom].total <= total - OUTPUT_BUFFER_KEEP) keepFrom++;
  return out.slice(keepFrom);
}

/** The index of the first chunk newer than `lastId`, or the length if there are none.
 * Walks back from the end, so nothing new costs one comparison. */
export function firstUnseenIndex(chunks: OutputChunk[], lastId: number): number {
  let i = chunks.length;
  while (i > 0 && chunks[i - 1].id > lastId) i--;
  return i;
}

/**
 * The board store's buffers and activity with `batch` applied (`outputBatch.ts`).
 * Output means the agent is generating, so each one is marked working;
 * `watchForQuiet` decides when the turn is over. Output deliberately doesn't clear
 * `ackedWaiting` or arm a notification: a repainting idle TUI emits bytes too, and
 * only the user starting a new turn is real news.
 */
export function withOutput(
  buffers: Record<string, OutputChunk[]>,
  activity: Record<string, "working" | "waiting">,
  batch: ReadonlyMap<string, readonly { seq: number; data: string }[]>
): {
  outputBuffers: Record<string, OutputChunk[]>;
  agentActivity?: Record<string, "working" | "waiting">;
} {
  const outputBuffers = { ...buffers };
  let agentActivity: Record<string, "working" | "waiting"> | null = null;
  for (const [workspaceId, chunks] of batch) {
    outputBuffers[workspaceId] = appendChunks(buffers[workspaceId] ?? [], chunks);
    if (activity[workspaceId] !== "working") {
      agentActivity ??= { ...activity };
      agentActivity[workspaceId] = "working";
    }
  }
  return agentActivity ? { outputBuffers, agentActivity } : { outputBuffers };
}
