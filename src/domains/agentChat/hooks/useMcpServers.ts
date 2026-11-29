import { openUrl } from "@tauri-apps/plugin-opener";
import { useCallback, useEffect, useState } from "react";
import { toast } from "@/app/toast";
import {
  type McpServer,
  mcpAuthenticate,
  mcpClearAuth,
  mcpReconnect,
  mcpStatus,
  mcpSubmitCallback,
  mcpToggle,
} from "@/ipc/chatControl";

/** How often to read the servers again while a sign-in waits on the browser. */
const POLL_MS = 2000;
/** How long a sign-in may wait on the browser before the row stops saying so. */
const SIGN_IN_WAIT_MS = 5 * 60_000;

export interface McpServers {
  /** Null until the first read. */
  servers: McpServer[] | null;
  /** What each server is doing now ("Reconnecting…"), by name. */
  busy: Record<string, string>;
  /** The server whose sign-in waits on the browser. */
  signingIn: string | null;
  refresh: () => Promise<void>;
  signIn: (name: string) => void;
  /** The browser's redirect address, pasted: for when Claude's listener can't be reached. */
  submitCallback: (name: string, url: string) => void;
  reconnect: (name: string) => void;
  toggle: (name: string, enabled: boolean) => void;
  clearAuth: (name: string) => void;
}

// `/mcp`'s state: the session's MCP servers as its Claude reports them, and the
// actions on each. Every action reads the servers again after, whatever Claude
// answered, since its answer and the server's state can disagree (enabling a
// signed-out server enables it, and answers that it needs a sign-in). A sign-in
// opens the browser; Claude itself takes the redirect, stores the tokens in its
// own store (shared by every session on this machine) and reconnects the server,
// so the panel watches the server's state until it changes.
export function useMcpServers(workspaceId: string, running: boolean): McpServers {
  const [servers, setServers] = useState<McpServer[] | null>(null);
  const [busy, setBusy] = useState<Record<string, string>>({});
  const [signingIn, setSigningIn] = useState<string | null>(null);

  const refresh = useCallback(async () => {
    try {
      setServers(await mcpStatus(workspaceId));
    } catch (e) {
      toast.error(`Couldn't read the MCP servers: ${String(e)}`);
    }
  }, [workspaceId]);

  useEffect(() => {
    if (running) void refresh();
  }, [running, refresh]);

  // While a sign-in waits on the browser, read again until that server is past it.
  useEffect(() => {
    if (!signingIn || !running) return;
    const started = Date.now();
    const timer = window.setInterval(async () => {
      const list = await mcpStatus(workspaceId).catch(() => null);
      if (!list) return;
      setServers(list);
      const now = list.find((s) => s.name === signingIn);
      if (now?.status === "connected") toast.success(`Signed in to ${signingIn}.`);
      const waiting = now?.status === "needs-auth" || now?.status === "pending";
      if (!waiting || Date.now() - started > SIGN_IN_WAIT_MS) setSigningIn(null);
    }, POLL_MS);
    return () => window.clearInterval(timer);
  }, [signingIn, running, workspaceId]);

  const act = (name: string, verb: string, work: () => Promise<unknown>) => {
    setBusy((b) => ({ ...b, [name]: verb }));
    void work()
      .catch((e) => toast.error(`${name}: ${String(e)}`))
      .finally(() => {
        setBusy(({ [name]: _, ...rest }) => rest);
        void refresh();
      });
  };

  const signIn = (name: string) =>
    act(name, "Opening…", async () => {
      const started = await mcpAuthenticate(workspaceId, name);
      // Already signed in: Claude has nothing to ask the browser.
      if (!started.authUrl) return;
      if (!/^https?:\/\//i.test(started.authUrl)) {
        throw new Error("Claude's sign-in page isn't a web address.");
      }
      await openUrl(started.authUrl);
      if (started.callbackExpected) setSigningIn(name);
    });

  return {
    servers,
    busy,
    signingIn,
    refresh,
    signIn,
    submitCallback: (name, url) =>
      act(name, "Signing in…", async () => {
        await mcpSubmitCallback(workspaceId, name, url);
        setSigningIn(null);
      }),
    reconnect: (name) => act(name, "Reconnecting…", () => mcpReconnect(workspaceId, name)),
    toggle: (name, enabled) =>
      act(name, enabled ? "Enabling…" : "Disabling…", () =>
        // Enabled, it connects: a server that then needs a sign-in says so in its row.
        mcpToggle(workspaceId, name, enabled).catch((e) => {
          if (!(enabled && String(e).includes("Server status:"))) throw e;
        })
      ),
    clearAuth: (name) => act(name, "Clearing…", () => mcpClearAuth(workspaceId, name)),
  };
}
