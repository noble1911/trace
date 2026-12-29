import { useEffect } from "react";
import { useAgentChatStore } from "@/domains/agentChat/store";
import { hydrateChatState } from "@/domains/agentChat/transport";
import { rememberedIssueTitles } from "@/domains/board/issueBoards";
import { useBoardStore } from "@/domains/board/store";
import { useTicketStatuses } from "@/domains/fleet/ticketStatus";
import { choicesFor } from "@/domains/live/answer";
import { useLiveStore } from "@/domains/live/store";
import { primaryPr } from "@/domains/prs/primaryPr";
import { usePrWatchStore } from "@/domains/prs/watchStore";
import { runIdOf } from "@/domains/schedules/ids";
import { useSchedulesStore } from "@/domains/schedules/store";
import { agentRoster, agentWorkspaceIds } from "@/domains/sessions/agentRoster";
import { useSessionsStore } from "@/domains/sessions/store";
import { onPhoneAction, onPhonesChanged, phoneActionResult, phoneRoster } from "@/ipc/phones";
import { answerPhone } from "./actions";
import { watchDesk } from "./desk";
import { buildRoster } from "./roster";
import { usePhonesStore } from "./store";

/** Changes come in bursts (a turn ends, its light and last words follow): one list each. */
const GATHER_MS = 250;
/** How often to read running tickets' statuses again. */
const STATUS_MS = 5 * 60_000;

function currentRoster() {
  const { prompts, runs } = useSchedulesStore.getState();
  const transports = useAgentChatStore.getState().transport;
  const { statuses } = useTicketStatuses.getState();
  const chats = useAgentChatStore.getState().info;
  const { links, threads } = usePrWatchStore.getState();
  const loaded = useBoardStore.getState().data?.issues ?? [];
  const tickets = rememberedIssueTitles();
  for (const issue of loaded) if (tickets[issue.key]) tickets[issue.key] = issue.summary;
  return buildRoster({
    sessions: useSessionsStore.getState().sessions,
    agentsOf: agentRoster,
    info: useLiveStore.getState().info,
    tickets,
    scheduledTitle: (id) => {
      const runId = runIdOf(id);
      if (!runId) return null;
      const promptId = runs.find((r) => r.id === runId)?.promptId;
      return prompts.find((p) => p.id === promptId)?.title ?? "Scheduled run";
    },
    transportOf: (id) => transports[id] ?? null,
    choicesFor,
    statusOf: (key) => loaded.find((i) => i.key === key)?.statusName ?? statuses[key]?.name ?? null,
    subagentsOf: (id) => chats[id]?.runningSubagents ?? 0,
    prOf: (id) => primaryPr(links[id] ?? [], threads, []),
  });
}

/** Learn how each agent runs, which only its own view asks otherwise. */
function learnTransports() {
  for (const s of useSessionsStore.getState().sessions) {
    if (!s.archivedAt) for (const id of agentWorkspaceIds(s)) hydrateChatState(id);
  }
  for (const key of Object.keys(rememberedIssueTitles())) hydrateChatState(key);
}

/** The chats with subagents going, as one string: a chat's info changes far more often. */
function subagentCounts(info: ReturnType<typeof useAgentChatStore.getState>["info"]): string {
  return Object.entries(info)
    .filter(([, i]) => i.runningSubagents)
    .map(([id, i]) => `${id}:${i.runningSubagents}`)
    .join("\n");
}

/** The tickets with an agent running. */
function runningTickets(): string[] {
  const titles = rememberedIssueTitles();
  return Object.keys(useLiveStore.getState().info).filter((id) => id in titles);
}

/** Read those tickets' statuses now, when others start, and every so often. */
function watchStatuses(): () => void {
  let read = "";
  const refresh = () => {
    const keys = runningTickets();
    read = keys.sort().join("\n");
    void useTicketStatuses.getState().refresh(keys);
  };
  refresh();
  const timer = setInterval(refresh, STATUS_MS);
  const stop = useLiveStore.subscribe((s, prev) => {
    if (s.info !== prev.info && runningTickets().sort().join("\n") !== read) refresh();
  });
  return () => {
    clearInterval(timer);
    stop();
  };
}

/** Keep the phones' list in step with this window's, while Mobile control is on. */
function publishRoster(): () => void {
  let timer: ReturnType<typeof setTimeout> | undefined;
  const send = () => {
    timer = undefined;
    // Before the sessions are read the list would say there are none.
    if (useSessionsStore.getState().loaded) void phoneRoster(currentRoster()).catch(() => {});
  };
  const soon = () => {
    timer ??= setTimeout(send, GATHER_MS);
  };
  learnTransports();
  soon();
  const stops = [
    watchStatuses(),
    useTicketStatuses.subscribe(soon),
    useBoardStore.subscribe((s, prev) => {
      if (s.data !== prev.data) soon();
    }),
    usePrWatchStore.subscribe((s, prev) => {
      if (s.links !== prev.links || s.threads !== prev.threads) soon();
    }),
    useLiveStore.subscribe((s, prev) => {
      if (s.info !== prev.info) soon();
    }),
    useSessionsStore.subscribe((s, prev) => {
      if (s.sessions === prev.sessions && s.loaded === prev.loaded) return;
      learnTransports();
      soon();
    }),
    useAgentChatStore.subscribe((s, prev) => {
      if (s.transport !== prev.transport) soon();
      else if (s.info !== prev.info && subagentCounts(s.info) !== subagentCounts(prev.info)) soon();
    }),
    useSchedulesStore.subscribe((s, prev) => {
      if (s.runs !== prev.runs || s.prompts !== prev.prompts) soon();
    }),
  ];
  return () => {
    clearTimeout(timer);
    for (const stop of stops) stop();
  };
}

/**
 * Mobile control's half that runs in this window: telling the phones about every agent,
 * and doing what they ask. Mounted once, app-wide.
 */
export function usePhones(): void {
  const enabled = usePhonesStore((s) => s.control?.enabled ?? false);

  useEffect(() => {
    const load = () =>
      void usePhonesStore
        .getState()
        .load()
        .catch(() => {});
    load();
    // Same late-registration guard as useAppEvents: a listener that resolves after
    // cleanup must unlisten at once, or every action runs twice.
    let cancelled = false;
    const stops: (() => void)[] = [watchDesk()];
    for (const listening of [
      onPhonesChanged(load),
      onPhoneAction((asked) => void answerPhone(asked, phoneActionResult)),
    ]) {
      void listening.then((stop) => {
        if (cancelled) stop();
        else stops.push(stop);
      });
    }
    return () => {
      cancelled = true;
      for (const stop of stops) stop();
    };
  }, []);

  useEffect(() => (enabled ? publishRoster() : undefined), [enabled]);
}
