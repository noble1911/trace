import { invoke } from "@tauri-apps/api/core";

// Typed wrappers around `chat_agent_control` (commands/agent_chat.rs): what the
// chat's `/mcp` and `/login` ask of a running Claude chat agent, over the same
// stream-json channel as its turns (`agent_session::claude::control`). Each
// waits for Claude's answer; a refusal rejects with Claude's own words.

/** A server's state as Claude Code reports it. */
export type McpServerStatus = "connected" | "failed" | "needs-auth" | "pending" | "disabled";

/** One MCP server of the session. Its config never leaves the backend. */
export interface McpServer {
  name: string;
  status: McpServerStatus;
  /** Why it failed. */
  error?: string;
  /** Where it's configured: `user`, `project`, `local`, `claudeai`, … */
  scope?: string;
  /** `http`, `sse`, `stdio`, `claudeai-proxy`, `sdk`, … */
  transport?: string;
  /** A remote server's host. */
  host?: string;
  /** How many tools it gives, once connected. */
  toolCount?: number;
}

/** A started server sign-in. */
export interface McpSignIn {
  /** The page to open; none when it's already signed in. */
  authUrl?: string;
  /** Claude waits on its own localhost listener for the browser's redirect. */
  callbackExpected: boolean;
}

/** A started Claude account sign-in: two ways to finish it. */
export interface ClaudeSignIn {
  /** Finishes by itself: the page redirects to Claude's own listener. */
  automaticUrl: string;
  /** Shows a code to paste back (`claudeOAuthCode`). */
  manualUrl: string;
}

/** Who's signed in, once a sign-in finishes. */
export interface ClaudeAccount {
  email?: string;
  organization?: string;
  subscriptionType?: string;
}

type Request =
  | { kind: "mcpStatus" }
  | { kind: "mcpReconnect"; serverName: string }
  | { kind: "mcpToggle"; serverName: string; enabled: boolean }
  | { kind: "mcpAuthenticate"; serverName: string }
  | { kind: "mcpCallbackUrl"; serverName: string; callbackUrl: string }
  | { kind: "mcpClearAuth"; serverName: string }
  | { kind: "claudeAuthenticate"; claudeAi: boolean }
  | { kind: "claudeOauthCallback"; authorizationCode: string; state: string }
  | { kind: "claudeOauthWait" };

const STATUSES: readonly string[] = ["connected", "failed", "needs-auth", "pending", "disabled"];

function control(workspaceId: string, request: Request): Promise<unknown> {
  return invoke("chat_agent_control", { workspaceId, request });
}

const record = (v: unknown): Record<string, unknown> =>
  typeof v === "object" && v !== null ? (v as Record<string, unknown>) : {};
const text = (v: unknown): string | undefined => (typeof v === "string" ? v : undefined);

function readServer(v: unknown): McpServer | null {
  const r = record(v);
  const name = text(r.name);
  const status = text(r.status);
  if (!name || !status) return null;
  return {
    name,
    // A state a newer Claude adds reads as still connecting, not as an error.
    status: STATUSES.includes(status) ? (status as McpServerStatus) : "pending",
    error: text(r.error),
    scope: text(r.scope),
    transport: text(r.transport),
    host: text(r.host),
    toolCount: typeof r.toolCount === "number" ? r.toolCount : undefined,
  };
}

/** Every MCP server the session has, in Claude's order. */
export async function mcpStatus(workspaceId: string): Promise<McpServer[]> {
  const raw = record(await control(workspaceId, { kind: "mcpStatus" }));
  const rows = Array.isArray(raw.servers) ? raw.servers : [];
  return rows.map(readServer).filter((s): s is McpServer => s !== null);
}

export async function mcpReconnect(workspaceId: string, serverName: string): Promise<void> {
  await control(workspaceId, { kind: "mcpReconnect", serverName });
}

/** Saved for this project, as the terminal's `/mcp` does. */
export async function mcpToggle(
  workspaceId: string,
  serverName: string,
  enabled: boolean
): Promise<void> {
  await control(workspaceId, { kind: "mcpToggle", serverName, enabled });
}

/** Start a server's sign-in. Claude stores the tokens and reconnects it itself. */
export async function mcpAuthenticate(workspaceId: string, serverName: string): Promise<McpSignIn> {
  const r = record(await control(workspaceId, { kind: "mcpAuthenticate", serverName }));
  return { authUrl: text(r.authUrl), callbackExpected: r.callbackExpected === true };
}

/** The browser's redirect address, for when Claude's listener can't be reached. */
export async function mcpSubmitCallback(
  workspaceId: string,
  serverName: string,
  callbackUrl: string
): Promise<void> {
  await control(workspaceId, { kind: "mcpCallbackUrl", serverName, callbackUrl });
}

/** Forget a server's stored sign-in (every session on this machine shares it). */
export async function mcpClearAuth(workspaceId: string, serverName: string): Promise<void> {
  await control(workspaceId, { kind: "mcpClearAuth", serverName });
}

/** Start a sign-in: a Claude subscription (`claudeAi`), or an Anthropic Console account. */
export async function claudeSignIn(workspaceId: string, claudeAi: boolean): Promise<ClaudeSignIn> {
  const r = record(await control(workspaceId, { kind: "claudeAuthenticate", claudeAi }));
  const automaticUrl = text(r.automaticUrl);
  const manualUrl = text(r.manualUrl);
  if (!automaticUrl || !manualUrl) throw new Error("Claude didn't give a sign-in page.");
  return { automaticUrl, manualUrl };
}

function readAccount(v: unknown): ClaudeAccount {
  const r = record(v);
  return {
    email: text(r.email),
    organization: text(r.organization),
    subscriptionType: text(r.subscriptionType),
  };
}

/** Finish the sign-in with the code its page shows (`code#state`). */
export async function claudeOAuthCode(
  workspaceId: string,
  authorizationCode: string,
  state: string
): Promise<ClaudeAccount> {
  const kind = "claudeOauthCallback";
  return readAccount(await control(workspaceId, { kind, authorizationCode, state }));
}

/** Resolves once the sign-in started finishes in the browser. */
export async function claudeSignInDone(workspaceId: string): Promise<ClaudeAccount> {
  return readAccount(await control(workspaceId, { kind: "claudeOauthWait" }));
}
