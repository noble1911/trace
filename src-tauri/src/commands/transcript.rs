//! The formatted view's feed: a workspace's Claude conversation, read
//! incrementally from Claude Code's own transcript (`claude::transcript`).

use std::path::{Path, PathBuf};

use tauri::State;

use crate::claude::conversations::{conversation_path, session_id_for};
use crate::claude::transcript::{self, live, TranscriptPage};
use crate::state::AppState;

/// The file `workspace_id`'s conversation is in now. None until it has one: codex never does.
pub(crate) fn conversation_file(state: &AppState, workspace_id: &str) -> Option<PathBuf> {
    let (cwd, _) = crate::commands::workspace::locate(workspace_id)?;
    let saved = conversation_path(&cwd, &session_id_for(workspace_id)?)?;
    Some(live::current(state, workspace_id, saved))
}

/// Read a conversation file from `offset` on. Not written yet is "no conversation"; there
/// but unreadable is an error, so a reader keeps what it has and tries again.
pub(crate) fn read_file(
    path: &Path,
    session_id: Option<&str>,
    offset: u64,
) -> Result<Option<TranscriptPage>, String> {
    if !path.exists() {
        return Ok(None);
    }
    transcript::read_page(path, session_id, offset)
        .map(Some)
        .ok_or_else(|| "Couldn't read the conversation file.".to_string())
}

/// Read `workspace_id`'s conversation from `offset` on. `session_id` is the
/// conversation the caller's items came from (null on a first read); when the
/// agent has moved to another one (a new start, `/clear`), the page restarts
/// with `reset`. `None` until the agent has a conversation on disk — codex
/// never does.
#[tauri::command]
pub async fn read_transcript(
    state: State<'_, AppState>,
    workspace_id: String,
    session_id: Option<String>,
    offset: u64,
) -> Result<Option<TranscriptPage>, String> {
    let Some(path) = conversation_file(&state, &workspace_id) else {
        return Ok(None);
    };
    tauri::async_runtime::spawn_blocking(move || read_file(&path, session_id.as_deref(), offset))
        .await
        .map_err(|e| e.to_string())?
}
