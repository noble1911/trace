//! What an agent asks its user: leave to use a tool, or questions. Part of the
//! journal contract (re-exported from `journal`, mirrored in
//! `src/domains/agentChat/types.ts`).

use serde::{Deserialize, Serialize};

use super::journal::Answer;

#[derive(Clone, Copy, Debug, Serialize, Deserialize, PartialEq, Eq)]
#[serde(rename_all = "camelCase")]
pub enum ApprovalKind {
    AllowOnce,
    AllowAlways,
    Deny,
}

#[derive(Clone, Debug, Serialize, Deserialize, PartialEq)]
#[serde(rename_all = "camelCase")]
pub struct ApprovalOption {
    pub id: String,
    pub label: String,
    pub kind: ApprovalKind,
}

/// How a prompt ended. `answer` is what was chosen, in the form `Answer` takes.
#[derive(Clone, Debug, Serialize, Deserialize, PartialEq)]
#[serde(tag = "state", rename_all = "camelCase")]
pub enum Resolution {
    Answered {
        answer: Answer,
    },
    /// The agent withdrew it (the turn was interrupted, the agent stopped).
    Cancelled,
}

/// The agent asks to use a tool.
#[derive(Clone, Debug, Serialize, Deserialize, PartialEq)]
#[serde(rename_all = "camelCase")]
pub struct Approval {
    /// What `answer` is called with.
    pub request_id: String,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub call_id: Option<String>,
    /// The subagent asking, by the call that started it. Its own call may not be
    /// in the journal (Claude doesn't report what a nested subagent does), so the
    /// prompt says whose it is itself.
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub parent_call_id: Option<String>,
    pub tool: String,
    /// One line: "Run npm test", "Edit src/app.ts".
    pub title: String,
    /// More context (the full command, a plan), capped.
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub detail: Option<String>,
    pub options: Vec<ApprovalOption>,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub resolution: Option<Resolution>,
}

#[derive(Clone, Debug, Serialize, Deserialize, PartialEq)]
#[serde(rename_all = "camelCase")]
pub struct QuestionOption {
    pub label: String,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub description: Option<String>,
    /// What picking it would look like (a snippet, a mock-up), shown beside the
    /// options while it's pointed at. Claude's AskUserQuestion sends one per option
    /// and words its question as if the user can see them.
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub preview: Option<String>,
}

#[derive(Clone, Debug, Serialize, Deserialize, PartialEq)]
#[serde(rename_all = "camelCase")]
pub struct Question {
    pub id: String,
    /// A short label ("Auth method").
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub header: Option<String>,
    pub text: String,
    pub options: Vec<QuestionOption>,
    #[serde(default)]
    pub multi_select: bool,
    /// Whether a typed answer is accepted besides the options.
    #[serde(default = "yes")]
    pub allow_free_text: bool,
}

fn yes() -> bool {
    true
}

/// The agent asks the user one or more questions (Claude's AskUserQuestion,
/// Codex's request for user input).
#[derive(Clone, Debug, Serialize, Deserialize, PartialEq)]
#[serde(rename_all = "camelCase")]
pub struct QuestionSet {
    pub request_id: String,
    /// The subagent asking, as in [`Approval`].
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub parent_call_id: Option<String>,
    pub questions: Vec<Question>,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub resolution: Option<Resolution>,
}
