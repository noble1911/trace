import type { ScratchSession } from "./types.ts";

// The repository a session works in, by name: what its row shows in its own
// column and what "Sort by Repository" groups on. Pure (relative `.ts` imports)
// so `npm test` can load it.

/** The last segment of a path or `owner/name` remote. */
function lastSegment(path: string): string {
  const parts = path.split(/[\\/]+/).filter(Boolean);
  return parts[parts.length - 1] ?? path;
}

/**
 * The repo's name, or null for a session in a plain folder. `resolvedRepo` is
 * the repo root the backend reports (`sessionsOverview`), which also names the
 * default repo a session without its own `repo` runs in; until it's read, the
 * session's own `repo` stands in. A sandbox or another computer names its own.
 */
export function repoName(session: ScratchSession, resolvedRepo?: string | null): string | null {
  const host = session.host;
  if (host) {
    const repo = host.kind === "peer" ? host.repo : host.remote;
    return repo ? lastSegment(repo) : null;
  }
  if (session.folder) return null;
  const path = resolvedRepo ?? session.repo;
  return path ? lastSegment(path) : null;
}
