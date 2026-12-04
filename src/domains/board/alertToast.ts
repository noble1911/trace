import { openWorkspace } from "@/app/openWorkspace";
import { pageNav } from "@/app/pageNav";
import { toast, useToastStore } from "@/app/toast";

// The in-app half of an agent alert (`waitingNotify.ts`): whenever the turn-end
// chime or notification fires, a toast in trace names the agent ("Refactor auth
// is ready") with Open, so what the sound was about is on screen. One per agent:
// a newer alert replaces its earlier toast rather than stacking beside it. The
// lasting marks (the Inbox's dot and bold rows, ⌘⇧N) are `live/useUnseen.ts`.

/** The toast showing for each agent, so the next alert replaces it. */
const shown = new Map<string, number>();

/** Show `message` about `workspaceId`, with Open, in place of its last one. */
export function alertToast(workspaceId: string, message: string): void {
  forgetAlertToast(workspaceId);
  const id = toast.notice(message, {
    action: {
      label: "Open",
      run: () => openWorkspace(workspaceId, pageNav() ?? (() => {})),
    },
  });
  shown.set(workspaceId, id);
}

/** Take down this agent's alert toast, if it's still up (it's been dealt with). */
export function forgetAlertToast(workspaceId: string): void {
  const id = shown.get(workspaceId);
  if (id === undefined) return;
  shown.delete(workspaceId);
  useToastStore.getState().dismiss(id);
}

// A hot update would leave subscribers on a stale copy of this state, so reload instead.
import.meta.hot?.accept(() => location.reload());
