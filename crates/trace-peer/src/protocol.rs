//! What two traces say to each other over a peer connection, and what the
//! mobile apps will say to a trace later (`docs/REMOTE_EXECUTION_PLAN.md`).
//!
//! JSON text frames over a WebSocket, one message per frame, each tagged by
//! `type`. Nothing here is specific to Tauri or the renderer: a phone has to be
//! able to speak it. Terminal bytes travel base64-encoded, exactly as the
//! renderer already gets them in `pty-output`, so ANSI and split multibyte
//! characters survive.
//!
//! A connection opens with [`Request::Hello`] and is refused unless its token
//! matches. A request the server doesn't know gets an error reply rather than a
//! dropped connection, so a newer client can talk to an older trace and find out
//! what it can't do.

use serde::{Deserialize, Serialize};
use serde_json::Value;

use super::agents::AgentEntry;
pub use super::alert::{Alert, AlertKind};
use super::capabilities::ServerCapabilities;

/// Bumped when a message changes meaning. Adding a message type doesn't bump
/// it: an older side answers an unknown one with an error.
pub const PROTOCOL_VERSION: u32 = 1;

/// The port every trace serves on and probes, so peers find each other by address alone.
pub const PEER_PORT: u16 = 47821;

/// A request from a client, with an id the server echoes on what answers it.
#[derive(Serialize, Deserialize, Clone, Debug, PartialEq, Eq)]
#[serde(rename_all = "camelCase")]
pub struct Envelope {
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub id: Option<u64>,
    #[serde(flatten)]
    pub request: Request,
}

/// Client → server.
#[derive(Serialize, Deserialize, Clone, Debug, PartialEq, Eq)]
#[serde(tag = "type", rename_all = "camelCase")]
pub enum Request {
    /// The first message on every connection.
    #[serde(rename_all = "camelCase")]
    Hello {
        protocol: u32,
        /// The pairing token. Never logged or echoed.
        token: String,
        /// Shown on the server, e.g. "Ron's MacBook".
        client_name: String,
    },
    /// The agents running on the server.
    List,
    /// Start a new session on the server, in one of the repos its `Welcome`
    /// listed. Answered with [`Event::Spawned`], then attach to follow it.
    #[serde(rename_all = "camelCase")]
    Spawn {
        /// A name from `capabilities.repos`, never a path.
        repo: String,
        /// "claude" | "codex", one of `capabilities.agents`.
        cli: String,
        #[serde(default)]
        prompt: Option<String>,
        #[serde(default)]
        title: Option<String>,
        cols: u16,
        rows: u16,
    },
    /// Start receiving a workspace's output, replaying what came after
    /// `from_seq` (0 for everything the server still has).
    #[serde(rename_all = "camelCase")]
    Attach { workspace_id: String, from_seq: u64 },
    /// Stop receiving it. The agent keeps running.
    #[serde(rename_all = "camelCase")]
    Detach { workspace_id: String },
    /// Keystrokes or pasted text, base64.
    #[serde(rename_all = "camelCase")]
    Input { workspace_id: String, data: String },
    /// Whoever resizes last sets the size, as in a shared tmux session. Refused from a
    /// phone, which draws the screen at the size it is.
    #[serde(rename_all = "camelCase")]
    Resize {
        workspace_id: String,
        cols: u16,
        rows: u16,
    },
    /// End the agent, for everyone watching it.
    #[serde(rename_all = "camelCase")]
    Stop { workspace_id: String },

    // ---- For a phone ---------------------------------------------------------
    // Served only to a connection made with a phone's key (`capabilities.phone`).
    /// Trade the one-use code a server is showing for a key of this phone's own. Takes
    /// `Hello`'s place: answered with [`Event::Paired`], and the connection ends.
    #[serde(rename_all = "camelCase")]
    Pair {
        protocol: u32,
        /// Never logged or echoed.
        code: String,
        /// Shown on the server, e.g. "Pixel 9a".
        client_name: String,
        /// Made once by the app, so pairing a phone again replaces it.
        device_id: String,
    },
    /// Every agent, running or not: [`Event::Agents`], then each change as it happens.
    Agents,
    /// Be told when an agent needs a person or finishes, starting with what was missed
    /// after alert `since` and still stands (0 for all of it).
    Alerts { since: u64 },
    /// Follow a chat agent's conversation: its last `limit` rows, then live.
    #[serde(rename_all = "camelCase")]
    OpenChat { workspace_id: String, limit: u32 },
    /// The `limit` rows before `before_seq`, for scrolling back.
    #[serde(rename_all = "camelCase")]
    ChatBefore {
        workspace_id: String,
        before_seq: u64,
        limit: u32,
    },
    #[serde(rename_all = "camelCase")]
    CloseChat { workspace_id: String },
    /// Follow a terminal agent's conversation, as its CLI wrote it down: the last `limit`
    /// items, then live. `Attach` is its screen.
    #[serde(rename_all = "camelCase")]
    OpenTranscript { workspace_id: String, limit: u32 },
    /// The `limit` items before the one called `before_id`, for scrolling back.
    #[serde(rename_all = "camelCase")]
    TranscriptBefore {
        workspace_id: String,
        before_id: String,
        limit: u32,
    },
    #[serde(rename_all = "camelCase")]
    CloseTranscript { workspace_id: String },
    /// A message to the agent, which is started first if it's stopped.
    #[serde(rename_all = "camelCase")]
    Send {
        workspace_id: String,
        text: String,
        /// Ids of `Photo`s sent ahead of it on this connection.
        #[serde(default, skip_serializing_if = "Vec::is_empty")]
        photos: Vec<String>,
    },
    /// A picture for a `Send` that follows, on its own because a frame has a size limit.
    /// Kept in memory until then, and dropped with the connection.
    #[serde(rename_all = "camelCase")]
    Photo {
        workspace_id: String,
        /// The phone's own, to name it in `Send`.
        photo_id: String,
        /// Base64.
        data: String,
    },
    /// Answer an approval or question row of a chat.
    #[serde(rename_all = "camelCase")]
    Answer {
        workspace_id: String,
        request_id: String,
        /// The journal's own answer shape (`agent_session::journal::Answer`).
        answer: Value,
    },
    /// Answer a terminal agent's prompt: one of its ask's `choices`.
    #[serde(rename_all = "camelCase")]
    Choose {
        workspace_id: String,
        ask_id: String,
        choice: String,
    },
    /// Stop the running turn; the agent stays up.
    #[serde(rename_all = "camelCase")]
    Interrupt { workspace_id: String },
    /// Start a stopped agent on the conversation it had.
    #[serde(rename_all = "camelCase")]
    Start { workspace_id: String },

    // What the server's window answers with an [`Event::Reply`]. The replies' shapes are
    // the renderer's (`src/ipc/phoneBoards.ts`), passed on as they are.
    /// Where a new session can run and which agents there are.
    Places,
    /// Start a new session on a task. Replies with its workspace.
    #[serde(rename_all = "camelCase")]
    NewSession {
        /// One of `Places`' repos by name; none for an empty folder of its own.
        #[serde(default)]
        repo: Option<String>,
        /// "claude" | "codex"; the server's default when unset.
        #[serde(default)]
        agent: Option<String>,
        prompt: String,
    },
    /// The boards there are, the ones used most lately first.
    Boards,
    /// One board's columns and cards. `board` is its key, "jira:42".
    Board { board: String },
    /// One card's description and comments.
    Card { board: String, key: String },
    MoveCard {
        board: String,
        key: String,
        /// The column's name.
        column: String,
    },
    /// Start a card's agent, moving the card to the first in-progress column. Replies with
    /// its workspace, or with the repos to choose from when it has none.
    StartCard {
        board: String,
        key: String,
        #[serde(default)]
        repo: Option<String>,
    },
    /// Add a card to one of trace's own boards. Replies with its key.
    AddCard {
        board: String,
        column: String,
        title: String,
        #[serde(default)]
        detail: String,
    },
}

/// One agent the server runs, as `List` reports it.
#[derive(Serialize, Deserialize, Clone, Debug, PartialEq, Eq)]
#[serde(rename_all = "camelCase")]
pub struct RemoteSession {
    pub workspace_id: String,
    /// The session's or ticket's title, when the server knows one.
    #[serde(default)]
    pub title: Option<String>,
    /// Whether a turn is in progress, as far as the server's hooks know.
    #[serde(default)]
    pub busy: bool,
}

/// Server → client.
#[derive(Serialize, Deserialize, Clone, Debug, PartialEq, Eq)]
#[serde(tag = "type", rename_all = "camelCase")]
pub enum Event {
    /// The answer to a good `Hello`: what this server is and can do.
    Welcome { capabilities: ServerCapabilities },
    /// A `Spawn` worked; `workspace_id` is what to attach to.
    #[serde(rename_all = "camelCase")]
    Spawned {
        #[serde(default, skip_serializing_if = "Option::is_none")]
        id: Option<u64>,
        workspace_id: String,
    },
    /// The connection is closing: a bad token or an unsupported protocol.
    Refused { reason: String },
    #[serde(rename_all = "camelCase")]
    Sessions {
        #[serde(default, skip_serializing_if = "Option::is_none")]
        id: Option<u64>,
        sessions: Vec<RemoteSession>,
    },
    /// Sent before an attach's replay. `reset` means the server no longer has
    /// everything after `from_seq`, so the client clears its screen first and
    /// replays at `cols`×`rows`, the size the bytes were painted for.
    #[serde(rename_all = "camelCase")]
    Attached {
        #[serde(default, skip_serializing_if = "Option::is_none")]
        id: Option<u64>,
        workspace_id: String,
        reset: bool,
        cols: u16,
        rows: u16,
    },
    /// Terminal bytes, base64. `seq` matches the server's `pty-output` and
    /// restarts at 1 on every run, like it.
    #[serde(rename_all = "camelCase")]
    Output {
        workspace_id: String,
        seq: u64,
        data: String,
    },
    /// An attached terminal is another size now. `fresh`: a new run began on it, so its
    /// screen is blank and `seq` starts again.
    #[serde(rename_all = "camelCase")]
    Screen {
        workspace_id: String,
        cols: u16,
        rows: u16,
        #[serde(default, skip_serializing_if = "std::ops::Not::not")]
        fresh: bool,
    },
    /// The agent started or stopped. `exited` means it ended on its own.
    #[serde(rename_all = "camelCase")]
    RunState {
        workspace_id: String,
        running: bool,
        exited: bool,
    },
    /// A turn ended, or the agent is blocked on a person. The server's
    /// `agent-turn`, so a phone can show what needs you without a terminal.
    #[serde(rename_all = "camelCase")]
    Turn {
        workspace_id: String,
        /// "stop" | "needsInput".
        event: String,
        #[serde(default)]
        background_tasks: u32,
        #[serde(default)]
        notification_type: Option<String>,
        #[serde(default)]
        message: Option<String>,
        #[serde(default)]
        last_message: Option<String>,
    },
    /// The answer to a `Pair`: this phone's key, its token from now on.
    Paired { key: String },
    /// Every agent there is.
    Agents { agents: Vec<AgentEntry> },
    /// One agent, new or changed.
    Agent { agent: Box<AgentEntry> },
    /// An agent that's gone: its session was removed.
    #[serde(rename_all = "camelCase")]
    AgentGone { workspace_id: String },
    /// Something a person should hear about.
    Alert(Alert),
    /// Rows of a conversation. Each is upserted by its `id`; a higher `revision`
    /// replaces a lower one.
    #[serde(rename_all = "camelCase")]
    Chat {
        #[serde(default, skip_serializing_if = "Option::is_none")]
        id: Option<u64>,
        workspace_id: String,
        rows: Vec<Value>,
        /// These replace every row the client holds.
        #[serde(default, skip_serializing_if = "std::ops::Not::not")]
        reset: bool,
        /// Whether there are older rows, when this answers a request for some.
        #[serde(default, skip_serializing_if = "Option::is_none")]
        more: Option<bool>,
    },
    /// A chat agent's model, busy state, limits and so on.
    #[serde(rename_all = "camelCase")]
    ChatInfo { workspace_id: String, info: Value },
    /// Items of a terminal agent's conversation (`src/ipc/transcript.ts`), oldest first.
    /// They follow the ones the client holds unless `reset` or `older` says otherwise.
    #[serde(rename_all = "camelCase")]
    Transcript {
        #[serde(default, skip_serializing_if = "Option::is_none")]
        id: Option<u64>,
        workspace_id: String,
        items: Vec<Value>,
        /// These replace every item the client holds.
        #[serde(default, skip_serializing_if = "std::ops::Not::not")]
        reset: bool,
        /// These come before every item the client holds.
        #[serde(default, skip_serializing_if = "std::ops::Not::not")]
        older: bool,
        /// Whether there are items before these, when they're the oldest held.
        #[serde(default, skip_serializing_if = "Option::is_none")]
        more: Option<bool>,
    },
    /// A request that has no other answer worked.
    Done { id: u64 },
    /// What a request asked for.
    Reply { id: u64, data: Value },
    /// A request failed. `id` is the request's, when it had one.
    #[serde(rename_all = "camelCase")]
    Error {
        #[serde(default, skip_serializing_if = "Option::is_none")]
        id: Option<u64>,
        message: String,
    },
}

/// Read one client frame. A frame that isn't a request this side knows still
/// yields its `id`, so the error can be addressed to it.
pub fn parse_request(frame: &str) -> Result<Envelope, (Option<u64>, String)> {
    serde_json::from_str::<Envelope>(frame).map_err(|e| {
        let id = serde_json::from_str::<serde_json::Value>(frame)
            .ok()
            .and_then(|v| v.get("id").and_then(serde_json::Value::as_u64));
        (id, format!("Not a request this trace understands: {e}"))
    })
}

#[cfg(test)]
#[path = "protocol_tests.rs"]
mod tests;
