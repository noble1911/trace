//! The requests behind the chat's own slash commands (`/mcp`, `/login`): what
//! the TUI does with its built-in screens, a chat agent does through its
//! adapter, and the answer comes back to the one caller that asked.
//!
//! A closed set, so the renderer can't send an arbitrary control request (an
//! `apply_flag_settings`, a `set_permission_mode`) through this door. The
//! Claude adapter turns each into its control request (`claude::control`).

use std::sync::mpsc::Receiver;
use std::time::Duration;

use serde::Deserialize;
use serde_json::Value;

/// One request, as the renderer names it (`src/ipc/chatControl.ts`).
#[derive(Clone, Debug, Deserialize, PartialEq)]
#[serde(
    tag = "kind",
    rename_all = "camelCase",
    rename_all_fields = "camelCase"
)]
pub enum ChatControl {
    /// Every MCP server this session has, with its state.
    McpStatus,
    McpReconnect {
        server_name: String,
    },
    /// Enable or disable a server, for this project (as the TUI's `/mcp` does).
    McpToggle {
        server_name: String,
        enabled: bool,
    },
    /// Start a server's OAuth sign-in. Claude runs the callback listener.
    McpAuthenticate {
        server_name: String,
    },
    /// The browser's redirect address, pasted, when Claude's own listener
    /// can't be reached (a sandbox).
    McpCallbackUrl {
        server_name: String,
        callback_url: String,
    },
    /// Forget a server's stored sign-in.
    McpClearAuth {
        server_name: String,
    },
    /// Start a Claude account sign-in: a Claude subscription, or the Console.
    ClaudeAuthenticate {
        claude_ai: bool,
    },
    /// The code the sign-in page shows, pasted.
    ClaudeOauthCallback {
        authorization_code: String,
        state: String,
    },
    /// Wait for the sign-in started to finish in the browser.
    ClaudeOauthWait,
}

impl ChatControl {
    /// How long to wait for Claude's answer. Sign-ins wait on a person in a
    /// browser; connecting a server can take a while; a status read is quick.
    pub fn timeout(&self) -> Duration {
        let secs = match self {
            Self::McpStatus => 20,
            Self::McpClearAuth { .. } | Self::ClaudeAuthenticate { .. } => 60,
            Self::McpReconnect { .. }
            | Self::McpToggle { .. }
            | Self::McpAuthenticate { .. }
            | Self::McpCallbackUrl { .. } => 120,
            Self::ClaudeOauthCallback { .. } => 300,
            Self::ClaudeOauthWait => 15 * 60,
        };
        Duration::from_secs(secs)
    }
}

/// Where the answer to one request arrives: the shaped reply, or why not.
pub type ControlAnswer = Receiver<Result<Value, String>>;

#[cfg(test)]
mod tests {
    use super::*;
    use serde_json::json;

    #[test]
    fn requests_read_as_the_renderer_writes_them() {
        let read = |v: Value| serde_json::from_value::<ChatControl>(v).unwrap();
        assert_eq!(read(json!({"kind": "mcpStatus"})), ChatControl::McpStatus);
        assert_eq!(
            read(json!({"kind": "mcpToggle", "serverName": "hq", "enabled": false})),
            ChatControl::McpToggle {
                server_name: "hq".into(),
                enabled: false
            }
        );
        assert_eq!(
            read(json!({"kind": "claudeOauthCallback", "authorizationCode": "c", "state": "s"})),
            ChatControl::ClaudeOauthCallback {
                authorization_code: "c".into(),
                state: "s".into()
            }
        );
    }

    #[test]
    fn nothing_outside_the_set_gets_through() {
        let bad = json!({"kind": "applyFlagSettings", "settings": {}});
        assert!(serde_json::from_value::<ChatControl>(bad).is_err());
    }
}
