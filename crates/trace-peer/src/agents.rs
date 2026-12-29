//! A trace's agents as a phone shows them: every session and ticket it has, running or
//! not, and what each is doing. Made by the server's renderer, which is where an agent's
//! state is worked out, so the phone and the desktop always say the same thing.

use serde::{Deserialize, Serialize};

/// `AgentEntry::light` when an agent is blocked on a person.
pub const ATTENTION: &str = "attention";
/// `AgentEntry::light` when no agent runs.
pub const STOPPED: &str = "stopped";

/// One agent. Names and state only: no folder, no secret.
#[derive(Serialize, Deserialize, Clone, Debug, Default, PartialEq, Eq)]
#[serde(default, rename_all = "camelCase")]
pub struct AgentEntry {
    pub workspace_id: String,
    /// "session" | "ticket" | "scheduled".
    pub kind: String,
    pub title: String,
    /// The session this agent belongs to, when it's one of several there.
    pub session_id: Option<String>,
    /// "claude", "codex", or the model a third-party one runs.
    pub agent: Option<String>,
    /// "chat" | "terminal".
    pub transport: Option<String>,
    /// The repo's folder name.
    pub repo: Option<String>,
    /// "working" | "attention" | "ready" | "stopped".
    pub light: String,
    /// When `light` last changed, unix ms.
    pub since: Option<u64>,
    /// When it was made, unix ms.
    pub created_at: Option<u64>,
    pub ask: Option<AgentAsk>,
    /// Its closing words for its last turn.
    pub last_message: Option<String>,
    /// What it last told the user it was doing.
    pub update: Option<String>,
    /// A ticket's status on its own board: "In progress".
    pub status: Option<String>,
    /// Its subagents still going.
    pub subagents: u32,
    /// The pull request it raised: "PR #42", with how it ended once it has.
    pub pr: Option<String>,
}

/// What a waiting agent asks.
#[derive(Serialize, Deserialize, Clone, Debug, Default, PartialEq, Eq)]
#[serde(default, rename_all = "camelCase")]
pub struct AgentAsk {
    /// Names this one ask, so an answer can't land on the next.
    pub id: String,
    /// "permission" | "plan" | "question" | "input".
    pub kind: String,
    /// "Permission · Bash".
    pub label: String,
    pub detail: Option<String>,
    /// The answers a terminal agent takes from outside (`Request::Choose`). A chat
    /// agent's are in its conversation.
    pub choices: Vec<String>,
}
