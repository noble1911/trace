//! What a host offers beside an agent's screen. It crosses the wire inside a
//! server's `Welcome`, so both sides read the same shape.

use serde::{Deserialize, Serialize};

/// What a host can fill besides the agent's screen. The workspace tabs that
/// need something a host can't give are greyed out rather than broken. It
/// crosses the peer protocol, so a field one side doesn't know reads as `false`.
#[derive(Serialize, Deserialize, Clone, Copy, Debug, Default, PartialEq, Eq)]
#[serde(default, rename_all = "camelCase")]
pub struct Capabilities {
    /// Claude Code's Stop/Notification hooks reach trace, so turns are exact
    /// rather than guessed from a quiet screen.
    pub turn_hooks: bool,
    /// The conversation JSONL can be read, for the Transcript view.
    pub transcript: bool,
    /// The worktree can be read: Files and diffs.
    pub files: bool,
    /// A plain shell beside the agent: the Terminal tab.
    pub terminal: bool,
    /// The Tests tab can run the project's tests.
    pub tests: bool,
    /// trace's own MCP tools reach the agent.
    pub agent_tools: bool,
    /// It can run as a chat (headless, structured) as well as in a terminal.
    pub chat: bool,
}

impl Capabilities {
    /// Everything: the agent runs beside trace.
    pub const ALL: Capabilities = Capabilities {
        turn_hooks: true,
        transcript: true,
        files: true,
        terminal: true,
        tests: true,
        agent_tools: true,
        chat: true,
    };
}
