//! `/mcp` and `/login` over stream-json: each `ChatControl` as the control
//! request Claude Code takes, and its answer cut down to what the renderer
//! shows. Claude Code doesn't document these; they're what its own Agent SDK
//! sends, and were checked against a real `claude -p` (2.1.332,
//! `fixtures/mcp_login.jsonl`):
//!
//! - `mcp_status` → `{mcpServers: [{name, status, error?, config, scope,
//!   transport, urlHost?, tools?, serverInfo?}]}`. `status` is `connected`,
//!   `failed`, `needs-auth`, `pending` or `disabled`.
//! - `mcp_authenticate` `{serverName}` → `{authUrl, requiresUserAction,
//!   callbackExpected, redirectScheme, state, callbackPort}`. Claude doesn't open
//!   the browser (the host does) but listens on `localhost:callbackPort` itself,
//!   then stores the tokens and reconnects the server: the host only reads
//!   `mcp_status` again. Already signed in: `{requiresUserAction: false}`. A
//!   claude.ai connector: an `authUrl` to its settings, `callbackExpected: false`.
//! - `mcp_oauth_callback_url` `{serverName, callbackUrl}`: the redirect address
//!   pasted, for when that listener can't be reached (a sandbox).
//! - `mcp_toggle` `{serverName, enabled}` → no body; saved per project, as the
//!   TUI's `/mcp` does. Enabling a signed-out server answers
//!   `"Server status: needs-auth"` though it *is* enabled.
//! - `mcp_reconnect` `{serverName}`, `mcp_clear_auth` `{serverName}` (http/sse
//!   only) → `{}` or a refusal naming why.
//! - `claude_authenticate` `{loginWithClaudeAi}` → `{manualUrl, automaticUrl}`.
//!   The automatic one redirects to Claude's own localhost listener; the manual
//!   one shows a code to paste (`claude_oauth_callback` `{authorizationCode,
//!   state}`). `claude_oauth_wait_for_completion` answers once the sign-in is
//!   stored, with `{account: {email, organization, subscriptionType, …}}`.
//!
//! A server's `config` can carry headers (bearer tokens) and a stdio server's
//! env, so nothing of it crosses to the renderer but its host.

use serde_json::{json, Map, Value};

use super::prompts::str_at;
use crate::agent_session::control::ChatControl;

/// The control request's `request` body for one `ChatControl`.
pub fn request_body(c: &ChatControl) -> Value {
    match c {
        ChatControl::McpStatus => json!({"subtype": "mcp_status"}),
        ChatControl::McpReconnect { server_name } => {
            json!({"subtype": "mcp_reconnect", "serverName": server_name})
        }
        ChatControl::McpToggle {
            server_name,
            enabled,
        } => json!({"subtype": "mcp_toggle", "serverName": server_name, "enabled": enabled}),
        ChatControl::McpAuthenticate { server_name } => {
            json!({"subtype": "mcp_authenticate", "serverName": server_name})
        }
        ChatControl::McpCallbackUrl {
            server_name,
            callback_url,
        } => json!({"subtype": "mcp_oauth_callback_url", "serverName": server_name,
                    "callbackUrl": callback_url}),
        ChatControl::McpClearAuth { server_name } => {
            json!({"subtype": "mcp_clear_auth", "serverName": server_name})
        }
        ChatControl::ClaudeAuthenticate { claude_ai } => {
            json!({"subtype": "claude_authenticate", "loginWithClaudeAi": claude_ai})
        }
        ChatControl::ClaudeOauthCallback {
            authorization_code,
            state,
        } => json!({"subtype": "claude_oauth_callback", "authorizationCode": authorization_code,
                    "state": state}),
        ChatControl::ClaudeOauthWait => json!({"subtype": "claude_oauth_wait_for_completion"}),
    }
}

/// Claude's answer to `c`, cut down to what the renderer shows
/// (`src/ipc/chatControl.ts`).
pub fn shape(c: &ChatControl, body: &Value) -> Value {
    match c {
        ChatControl::McpStatus => {
            let rows = body["mcpServers"].as_array().cloned().unwrap_or_default();
            json!({ "servers": rows.iter().map(server).collect::<Vec<_>>() })
        }
        ChatControl::McpAuthenticate { .. } => {
            pick(body, &["authUrl", "requiresUserAction", "callbackExpected"])
        }
        ChatControl::ClaudeAuthenticate { .. } => pick(body, &["manualUrl", "automaticUrl"]),
        ChatControl::ClaudeOauthCallback { .. } | ChatControl::ClaudeOauthWait => {
            let account = &body["account"];
            let org = &account["organization"];
            let mut out = pick(account, &["email", "subscriptionType"]);
            if let Some(name) = org.as_str().or_else(|| str_at(org, "name")) {
                out["organization"] = json!(name);
            }
            out
        }
        _ => json!({}),
    }
}

/// One `mcp_status` row, without its config.
fn server(row: &Value) -> Value {
    let mut out = pick(row, &["name", "status", "error", "scope", "transport"]);
    if let Some(host) = str_at(row, "urlHost") {
        out["host"] = json!(host);
    }
    if let Some(tools) = row["tools"].as_array() {
        out["toolCount"] = json!(tools.len());
    }
    out
}

/// The named fields of `v` that are set.
fn pick(v: &Value, keys: &[&str]) -> Value {
    let mut out = Map::new();
    for key in keys {
        if let Some(found) = v.get(*key).filter(|f| !f.is_null()) {
            out.insert((*key).to_string(), found.clone());
        }
    }
    Value::Object(out)
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::agent_session::claude::translate::{Out, Translator};

    const RECORDED: &str = include_str!("fixtures/mcp_login.jsonl");

    fn names(server_name: &str) -> String {
        server_name.to_string()
    }

    /// The requests the fixture made, in order.
    fn requests() -> Vec<ChatControl> {
        vec![
            ChatControl::McpStatus,
            ChatControl::McpAuthenticate {
                server_name: names("docs"),
            },
            ChatControl::McpToggle {
                server_name: names("docs"),
                enabled: false,
            },
            ChatControl::McpToggle {
                server_name: names("docs"),
                enabled: true,
            },
            ChatControl::McpReconnect {
                server_name: names("paint"),
            },
            ChatControl::McpClearAuth {
                server_name: names("docs"),
            },
            ChatControl::McpClearAuth {
                server_name: names("paint"),
            },
            ChatControl::McpCallbackUrl {
                server_name: names("docs"),
                callback_url: "http://localhost:1/callback?code=x&state=y".into(),
            },
            ChatControl::ClaudeAuthenticate { claude_ai: true },
            ChatControl::ClaudeOauthCallback {
                authorization_code: "bogus".into(),
                state: "bogus".into(),
            },
        ]
    }

    /// Replays the fixture: each `>>> ` line is what trace must write for the
    /// next request; the line after it is Claude's answer, shaped.
    fn replay() -> Vec<(ChatControl, Result<Value, String>)> {
        let mut t = Translator::new(0, || 0);
        let mut asked = requests().into_iter();
        let mut sent: Option<(String, ChatControl)> = None;
        let mut answers = Vec::new();
        for line in RECORDED.lines().filter(|l| !l.trim().is_empty()) {
            if let Some(wrote) = line.strip_prefix(">>> ") {
                let c = asked.next().expect("a request for every line written");
                let (id, out) = t.control(request_body(&c));
                let Out::Reply(v) = out else {
                    panic!("not a line to write")
                };
                assert_eq!(v, serde_json::from_str::<Value>(wrote).unwrap());
                sent = Some((id, c));
                continue;
            }
            let (id, c) = sent.take().expect("an answer follows a request");
            let out = t.line(line);
            let [Out::Control { request_id, result }] = out.as_slice() else {
                panic!("not an answer: {out:?}")
            };
            assert_eq!(request_id, &id);
            answers.push((c.clone(), result.clone().map(|b| shape(&c, &b))));
        }
        assert!(asked.next().is_none(), "every request was made");
        answers
    }

    #[test]
    fn status_lists_each_server_with_its_state_and_no_config() {
        let answers = replay();
        let status = answers[0].1.as_ref().unwrap();
        assert_eq!(
            status["servers"],
            json!([
                {"name": "tracker", "status": "connected", "scope": "user",
                 "transport": "http", "host": "mcp.tracker.example", "toolCount": 2},
                {"name": "paint", "status": "failed", "error": "Connection closed",
                 "scope": "user", "transport": "stdio"},
                {"name": "sprites", "status": "disabled", "scope": "user", "transport": "stdio"},
                {"name": "docs", "status": "needs-auth", "scope": "local",
                 "transport": "http", "host": "docs.example.com"},
                {"name": "claude.ai Drive", "status": "connected", "scope": "claudeai",
                 "transport": "claudeai-proxy", "toolCount": 1},
            ])
        );
    }

    #[test]
    fn a_server_sign_in_hands_back_the_page_to_open() {
        let answers = replay();
        let auth = answers[1].1.as_ref().unwrap();
        assert!(auth["authUrl"]
            .as_str()
            .unwrap()
            .contains("redirect_uri=http%3A%2F%2Flocalhost%3A53942%2Fcallback"));
        assert_eq!(auth["callbackExpected"], json!(true));
        assert_eq!(auth["requiresUserAction"], json!(true));
        // The port and state stay with Claude, which runs the listener.
        assert!(auth.get("callbackPort").is_none());
    }

    #[test]
    fn refusals_come_back_as_claude_words_them() {
        let answers = replay();
        let errors: Vec<&str> = answers
            .iter()
            .filter_map(|(_, r)| r.as_ref().err().map(String::as_str))
            .collect();
        assert_eq!(
            errors,
            [
                "Server status: needs-auth",
                "Connection closed",
                "Cannot clear auth for server type \"stdio\"",
                "No active OAuth flow for server: docs",
                "That code wasn't accepted. It may be incomplete, expired, already used, or from an earlier sign-in attempt. Sign in again to get a new code.",
            ]
        );
        // Disabling and clearing a sign-in answer with nothing but yes.
        assert_eq!(answers[2].1, Ok(json!({})));
        assert_eq!(answers[5].1, Ok(json!({})));
    }

    #[test]
    fn a_claude_sign_in_offers_both_pages() {
        let answers = replay();
        let login = answers[8].1.as_ref().unwrap();
        assert!(login["automaticUrl"]
            .as_str()
            .unwrap()
            .contains("localhost%3A61021"));
        assert!(login["manualUrl"]
            .as_str()
            .unwrap()
            .contains("platform.claude.com"));
    }

    #[test]
    fn a_finished_sign_in_names_the_account_only() {
        let c = ChatControl::ClaudeOauthWait;
        let body = json!({"account": {"email": "me@example.com", "organization": "Acme",
            "subscriptionType": "max", "tokenSource": "x", "apiKeySource": null}});
        assert_eq!(
            shape(&c, &body),
            json!({"email": "me@example.com", "organization": "Acme", "subscriptionType": "max"})
        );
    }

    #[test]
    fn headers_and_env_never_leave() {
        let row = json!({"name": "s", "status": "connected", "transport": "http",
            "config": {"type": "http", "url": "https://x", "headers": {"Authorization": "Bearer t"}}});
        let shaped = shape(&ChatControl::McpStatus, &json!({"mcpServers": [row]}));
        assert!(!shaped.to_string().contains("Bearer"));
    }
}
