//! A run's conversation, for reading.
//!
//! A finished run's PTY recording only replays its last screen (the TUI paints on
//! the terminal's alternate screen, which has no scrollback). Claude Code keeps the
//! conversation itself on disk, next to the cwd it ran in, so the run's turns are
//! read from there, with the parser the formatted view uses (`claude::transcript`).

use serde::Serialize;

use super::store;
use crate::claude::conversations::conversation_path;
use crate::claude::transcript::{read_page, TranscriptItem};

/// What a run said and did, and where it ran.
#[derive(Serialize)]
#[serde(rename_all = "camelCase")]
pub struct RunConversation {
    /// The prompt's worktree, which paths in the conversation are relative to.
    pub cwd: String,
    pub items: Vec<TranscriptItem>,
}

/// Read a run's whole conversation. The errors are fit to show: Claude prunes old
/// conversations, and a run can end before it starts one.
pub fn read(run_id: &str) -> Result<RunConversation, String> {
    let run = store::runs()
        .into_iter()
        .find(|r| r.id == run_id)
        .ok_or("That run no longer exists.")?;
    let session_id = run
        .claude_session_id
        .ok_or("This run never started a conversation.")?;
    let prompt = store::prompt(&run.prompt_id).ok_or("That scheduled prompt no longer exists.")?;
    let repo = prompt
        .repo
        .clone()
        .or_else(crate::commands::repos::default_repo)
        .ok_or("Add a repository in Settings first.")?;
    let cwd = crate::commands::repos::workspace_dir(&repo, &prompt.id);
    let page = conversation_path(&cwd, &session_id)
        .and_then(|path| read_page(&path, None, 0))
        .ok_or("Claude no longer has this conversation on disk.")?;
    Ok(RunConversation {
        cwd,
        items: page.items,
    })
}
