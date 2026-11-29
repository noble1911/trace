import { type ReactNode, useState } from "react";
import { I } from "@/components/Icon";
import { IconButton } from "@/components/IconButton";
import { InlineConfirm } from "@/components/InlineConfirm";
import { Spinner } from "@/components/Spinner";
import type { McpServer, McpServerStatus } from "@/ipc/chatControl";
import type { McpServers } from "./hooks/useMcpServers";

const STATUS: Record<McpServerStatus, { word: string; glyph?: ReactNode }> = {
  connected: { word: "Connected", glyph: <I.Check size={12} /> },
  failed: { word: "Failed", glyph: <I.Alert size={12} /> },
  "needs-auth": { word: "Needs sign-in", glyph: <I.Key size={12} /> },
  pending: { word: "Connecting", glyph: <Spinner size={12} /> },
  disabled: { word: "Disabled" },
};

/** Servers that sign in with OAuth: remote ones, and claude.ai's connectors. */
const SIGNS_IN = new Set(["http", "sse", "claudeai-proxy"]);
/** Servers whose sign-in Claude Code stores, so it can forget it. */
const CLEARS = new Set(["http", "sse"]);

interface McpServerRowProps {
  server: McpServer;
  mcp: McpServers;
}

// One server in `/mcp`: its name, state and where it's from, and what can be done
// with it. Log in shows only while it needs a sign-in; Clear sign-in (confirmed in
// place) only on a remote server Claude Code holds a sign-in for. trace's own tools
// (the SDK server) are listed but left alone: they come and go with the agent.
export function McpServerRow({ server, mcp }: McpServerRowProps) {
  const { name, status, transport = "" } = server;
  const busy = mcp.busy[name];
  const waiting = mcp.signingIn === name;
  const ours = transport === "sdk";
  const state = STATUS[status];
  const meta = [
    server.host ?? transport,
    server.scope,
    server.toolCount !== undefined ? `${server.toolCount} tools` : undefined,
  ].filter(Boolean);
  return (
    <div className={`ac-mcp-row ac-mcp-${status}`}>
      <div className="ac-mcp-main">
        <div className="ac-mcp-name">{name}</div>
        <div className="ac-mcp-meta">
          <span className="ac-mcp-state">
            {state.glyph}
            {waiting ? "Waiting for the browser…" : state.word}
          </span>
          {meta.map((m) => (
            <span key={m}>{m}</span>
          ))}
        </div>
        {status === "failed" && server.error && <div className="ac-mcp-error">{server.error}</div>}
        {waiting && <PasteAddress onSubmit={(url) => mcp.submitCallback(name, url)} />}
      </div>
      {!ours && (
        <div className="ac-mcp-actions">
          {busy ? (
            <span className="ac-mcp-busy">{busy}</span>
          ) : (
            <>
              {status === "needs-auth" && SIGNS_IN.has(transport) && (
                <button type="button" className="btn sm" onClick={() => mcp.signIn(name)}>
                  {waiting ? "Open again" : "Log in"}
                </button>
              )}
              {CLEARS.has(transport) && (status === "connected" || status === "failed") && (
                <InlineConfirm
                  className="btn sm"
                  size="sm"
                  label="Clear sign-in"
                  message="Every session on this computer signs out of it."
                  confirmLabel="Clear"
                  onConfirm={() => mcp.clearAuth(name)}
                />
              )}
              <button
                type="button"
                className="btn sm"
                onClick={() => mcp.toggle(name, status === "disabled")}
              >
                {status === "disabled" ? "Enable" : "Disable"}
              </button>
              {status !== "disabled" && (
                <IconButton size="sm" label="Reconnect" onClick={() => mcp.reconnect(name)}>
                  <I.Refresh size={14} />
                </IconButton>
              )}
            </>
          )}
        </div>
      )}
    </div>
  );
}

// Claude takes the browser's redirect on a localhost port of its own. Where the
// browser can't reach it (the agent runs in a sandbox), the redirect fails, and
// the address it was going to is what finishes the sign-in.
function PasteAddress({ onSubmit }: { onSubmit: (url: string) => void }) {
  const [open, setOpen] = useState(false);
  const [url, setUrl] = useState("");
  if (!open) {
    return (
      <button type="button" className="link-btn ac-mcp-paste-toggle" onClick={() => setOpen(true)}>
        The page didn't come back? Paste its address
      </button>
    );
  }
  const send = () => url.trim() && onSubmit(url.trim());
  return (
    <div className="ac-mcp-paste">
      <input
        aria-label="The address the sign-in page went to"
        placeholder="http://localhost:…/callback?code=…"
        value={url}
        onChange={(e) => setUrl(e.target.value)}
        onKeyDown={(e) => e.key === "Enter" && send()}
      />
      <button type="button" className="btn sm" disabled={!url.trim()} onClick={send}>
        Finish
      </button>
    </div>
  );
}
