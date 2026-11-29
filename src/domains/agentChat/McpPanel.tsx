import { goToPage } from "@/app/pageNav";
import { I } from "@/components/Icon";
import { IconButton } from "@/components/IconButton";
import { Modal } from "@/components/Modal";
import { useMcpServers } from "./hooks/useMcpServers";
import { McpServerRow } from "./McpServerRow";

interface McpPanelProps {
  workspaceId: string;
  /** The agent is up: only a running Claude can say what its servers are doing. */
  running: boolean;
  onClose: () => void;
}

// `/mcp` in the chat: the session's MCP servers, as the terminal's `/mcp` shows
// them, with what can be done to each. Sign-ins are Claude Code's own (its token
// store, so one works for every session on this computer), not trace's
// Integrations → MCP servers logins, which are for sandboxes: the foot links there.
export function McpPanel({ workspaceId, running, onClose }: McpPanelProps) {
  const mcp = useMcpServers(workspaceId, running);
  const footer = (
    <>
      <button
        type="button"
        className="link-btn ac-mcp-foot-link"
        onClick={() => {
          onClose();
          goToPage("integrations");
        }}
      >
        Sandbox sign-ins are in Integrations
      </button>
      {running && (
        <IconButton label="Read again" onClick={() => void mcp.refresh()}>
          <I.Refresh size={14} />
        </IconButton>
      )}
    </>
  );
  return (
    <Modal title="MCP servers" onClose={onClose} className="ac-mcp-modal" footer={footer}>
      {!running ? (
        <div className="ib-empty">
          The agent isn't running. Start it to see its MCP servers and sign in to them.
        </div>
      ) : mcp.servers === null ? (
        <div className="ib-empty">Asking Claude about its servers…</div>
      ) : mcp.servers.length === 0 ? (
        <div className="ib-empty">
          This session has no MCP servers. Add them with <code>claude mcp add</code>.
        </div>
      ) : (
        <div className="ac-mcp-list">
          {mcp.servers.map((s) => (
            <McpServerRow key={s.name} server={s} mcp={mcp} />
          ))}
        </div>
      )}
    </Modal>
  );
}
