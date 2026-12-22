import { openUrl } from "@tauri-apps/plugin-opener";
import { toast } from "@/app/toast";
import { I } from "@/components/Icon";
import type { RowAction, RowActionSection } from "@/components/useRowMenu";
import { editorItems } from "@/domains/agent/editorItems";
import { stopFromOutside } from "@/domains/agentChat/switch";
import type { LiveEntry } from "@/domains/live/entries";
import { useSessionsStore } from "@/domains/sessions/store";

interface AgentRowActionsArgs {
  entry: LiveEntry;
  onOpen: () => void;
  /** Its PR, where the row knows it (Fleet). */
  pr?: { number: number | string; url: string } | null;
  /** The row's own frequent actions (Inbox: Dismiss, Open), first and in its bar. */
  lead?: RowAction[];
}

/**
 * Everything a live agent's row offers (Fleet, Inbox), as one list for its ⋯ and its
 * right-click: open it, its PR, and its worktree's "Open in …" editors, the same items
 * as its detail's ⋯ (`editorItems`). A scheduled run has no worktree of its own here,
 * and a sandbox session's files aren't on this computer, so neither gets editors.
 * Stop is here as well as in the agent's detail: a ticket that has left its board has
 * no detail to open, and its agent would be on Fleet for good. A scheduled run is
 * stopped from its prompt's page. Answering stays in the detail and the Inbox's pane.
 */
export function useAgentRowActions({
  entry,
  onOpen,
  pr,
  lead,
}: AgentRowActionsArgs): RowActionSection[] {
  const session = useSessionsStore((s) =>
    entry.source === "session" ? s.sessions.find((x) => x.id === entry.worktreeId) : undefined
  );
  const worktree = entry.source === "scheduled" || session?.host ? null : entry.worktreeId;
  const main: RowAction[] = lead ?? [{ id: "open", label: "Open", onSelect: onOpen }];
  const links: RowAction[] = pr
    ? [
        {
          id: "pr",
          label: `Open PR #${pr.number} on GitHub`,
          glyph: I.External,
          onSelect: () => void openUrl(pr.url),
        },
      ]
    : [];
  const stop: RowAction = {
    id: "stop",
    label: "Stop agent",
    onSelect: () =>
      void stopFromOutside(entry.id).catch((e) =>
        toast.error(`Couldn't stop ${entry.title}: ${String(e)}`)
      ),
  };
  return [
    { items: main },
    { items: links },
    {
      title: session?.folder ? "Folder" : "Worktree",
      items: worktree ? editorItems(worktree) : [],
    },
    { items: entry.source === "scheduled" ? [] : [stop] },
  ];
}
