import { ErrorBoundary } from "@/components/ErrorBoundary";
import { AgentDetail } from "@/domains/agent/AgentDetail";
import { useBoardStore } from "@/domains/board/store";
import { useIssuesStore } from "@/domains/issues/store";
import { SessionDetail } from "@/domains/sessions/SessionDetail";
import { useSessionsStore } from "@/domains/sessions/store";

// The detail that overlays the page: an open ticket (on the loaded board) or an open
// session. Back returns to the page, so `backLabel` names it.
export function DetailOverlays({ backLabel }: { backLabel: string }) {
  // The open ones only: selecting the whole board or session list re-rendered the
  // open detail whenever any card or session changed.
  const openIssue = useBoardStore((s) =>
    s.selectedIssueKey ? (s.data?.issues.find((i) => i.key === s.selectedIssueKey) ?? null) : null
  );
  const closeIssue = useBoardStore((s) => s.closeIssue);
  const site = useIssuesStore((s) => s.sessions.jira?.site ?? null);
  const openSession = useSessionsStore((s) =>
    s.selectedId ? (s.sessions.find((x) => x.id === s.selectedId) ?? null) : null
  );
  const closeSession = useSessionsStore((s) => s.close);

  return (
    <>
      {openIssue && (
        <ErrorBoundary label={`${openIssue.key} detail crashed`} onBack={closeIssue}>
          <AgentDetail issue={openIssue} site={site} onBack={closeIssue} backLabel={backLabel} />
        </ErrorBoundary>
      )}
      {openSession && (
        <ErrorBoundary label="Session detail crashed" onBack={closeSession}>
          <SessionDetail session={openSession} onBack={closeSession} backLabel={backLabel} />
        </ErrorBoundary>
      )}
    </>
  );
}
