//! What a phone is told about: an agent that needs a person, or finished.

use serde::{Deserialize, Serialize};

/// Why a phone should buzz.
#[derive(Serialize, Deserialize, Clone, Debug, PartialEq, Eq)]
#[serde(rename_all = "camelCase")]
pub struct Alert {
    /// Goes up with every alert, across the server's restarts too.
    pub seq: u64,
    /// Unix ms.
    pub at: u64,
    pub workspace_id: String,
    pub title: String,
    /// The agent is blocked on a person; otherwise it finished its turn.
    pub needs_you: bool,
    /// What sort it is, for a phone that wants only some. Not said by an older trace.
    #[serde(default)]
    pub kind: Option<AlertKind>,
    pub text: String,
}

/// The sorts of alert a phone can be told about, or not.
#[derive(Serialize, Deserialize, Clone, Copy, Debug, PartialEq, Eq, Hash)]
#[serde(rename_all = "camelCase")]
pub enum AlertKind {
    /// It wants to run or change something.
    Permission,
    Question,
    /// A plan to approve.
    Plan,
    /// It waits for a person, without saying for what.
    Input,
    /// Its turn is over.
    Finished,
    /// Its turn is over, with a dev server or the like left running.
    StillRunning,
    /// One a newer trace has and this side doesn't.
    #[serde(other)]
    Other,
}

impl AlertKind {
    /// Whether the agent is blocked on a person.
    pub fn needs_you(self) -> bool {
        !matches!(self, Self::Finished | Self::StillRunning)
    }
}
