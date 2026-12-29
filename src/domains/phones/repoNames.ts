import { basename } from "../../platform/paths.ts";

// A repo as a phone names it: never by its path, which says where things are on this
// computer. Pure, so `npm test` can load it.

export interface NamedRepo {
  name: string;
  path: string;
}

/** The folder a repo is in, or "" at the top of a drive (`C:\repo`, `/repo`). */
function parentOf(path: string): string {
  const parts = path.split(/[\\/]+/).filter(Boolean);
  const parent = parts[parts.length - 2] ?? "";
  return /^[a-z]:$/i.test(parent) ? "" : parent;
}

/**
 * Each repo with a name of its own: its folder's, or `parent/folder` when two share one,
 * numbered if that still isn't enough. Names depend on the list's order, so always pass it
 * as `listRepos` gives it: a name a phone was sent then means the same repo when it's used.
 */
export function nameRepos(paths: readonly string[]): NamedRepo[] {
  const count = (name: string) =>
    paths.filter((p) => basename(p).toLowerCase() === name.toLowerCase()).length;
  const taken = new Set<string>();
  return paths.map((path) => {
    const folder = basename(path);
    const parent = parentOf(path);
    const wanted = count(folder) > 1 && parent ? `${parent}/${folder}` : folder;
    let name = wanted;
    for (let n = 2; taken.has(name.toLowerCase()); n++) name = `${wanted} (${n})`;
    taken.add(name.toLowerCase());
    return { name, path };
  });
}

/** The path of the repo a phone named. Throws the sentence it shows when it's gone. */
export function repoPath(paths: readonly string[], name: string): string {
  const repo = nameRepos(paths).find((r) => r.name === name);
  if (!repo) throw new Error(`This computer has no repository called “${name}” any more.`);
  return repo.path;
}

/** The names, with the repo at `last` first when it's one of them. */
export function repoNamesByUse(paths: readonly string[], last: string | null): string[] {
  const repos = nameRepos(paths);
  return [...repos.filter((r) => r.path === last), ...repos.filter((r) => r.path !== last)].map(
    (r) => r.name
  );
}
