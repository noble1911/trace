//! Scheduled prompts — thin wrappers over `schedule::*` (prompts, runs, the
//! schedule preview, handing a run off to a session, and sharing prompts).

use std::path::Path;

use tauri::{AppHandle, Emitter};

use crate::commands::session::ScratchSession;
use crate::schedule::conversation::{self, RunConversation};
use crate::schedule::model::{PromptInput, ScheduleRun, ScheduledPrompt, Trigger};
use crate::schedule::share::{self, ImportItem};
use crate::schedule::timing::Schedule;
use crate::schedule::{handoff, now_secs, prompts, run, runner, store};

/// How many upcoming firings the form previews.
const PREVIEW_COUNT: usize = 3;

/// Every scheduled prompt, newest first.
#[tauri::command]
pub fn list_scheduled_prompts() -> Result<Vec<ScheduledPrompt>, String> {
    let mut list = store::try_prompts()?;
    list.sort_by(|a, b| b.created_at.cmp(&a.created_at));
    Ok(list)
}

/// Every run across all prompts, newest first.
#[tauri::command]
pub fn list_schedule_runs() -> Result<Vec<ScheduleRun>, String> {
    let mut runs = store::try_runs()?;
    runs.sort_by(|a, b| b.started_at.cmp(&a.started_at));
    Ok(runs)
}

#[tauri::command]
pub fn save_scheduled_prompt(
    app: AppHandle,
    input: PromptInput,
) -> Result<ScheduledPrompt, String> {
    let saved = prompts::save(input)?;
    let _ = app.emit("schedules-changed", ());
    Ok(saved)
}

#[tauri::command]
pub fn set_scheduled_prompt_enabled(
    app: AppHandle,
    id: String,
    enabled: bool,
) -> Result<ScheduledPrompt, String> {
    let updated = prompts::set_enabled(&id, enabled)?;
    let _ = app.emit("schedules-changed", ());
    Ok(updated)
}

/// Async + spawn_blocking: removing the worktree runs git, which must not block
/// the UI thread.
#[tauri::command]
pub async fn delete_scheduled_prompt(app: AppHandle, id: String) -> Result<(), String> {
    runner::ensure_leader()?;
    let worker = app.clone();
    tauri::async_runtime::spawn_blocking(move || prompts::delete(&worker, &id))
        .await
        .map_err(|e| format!("delete failed: {e}"))??;
    let _ = app.emit("schedules-changed", ());
    Ok(())
}

/// Fire a prompt now, outside its schedule. Returns as soon as the run is
/// recorded — the worktree + spawn happen in the background.
#[tauri::command]
pub fn run_scheduled_prompt_now(app: AppHandle, id: String) -> Result<ScheduleRun, String> {
    runner::ensure_leader()?;
    run::start(&app, &id, Trigger::Manual)
}

#[tauri::command]
pub fn stop_scheduled_run(app: AppHandle, run_id: String) -> Result<(), String> {
    runner::ensure_leader()?;
    run::stop(&app, &run_id)
}

/// Validate a schedule and list its next firings (epoch secs) for the form.
/// `anchor_at` is the prompt's current anchor when editing an unchanged
/// interval; otherwise intervals count from now, as they will once saved.
#[tauri::command]
pub fn preview_schedule(schedule: Schedule, anchor_at: Option<i64>) -> Result<Vec<i64>, String> {
    schedule.validate()?;
    let now = now_secs();
    let anchor = anchor_at.unwrap_or(now);
    let mut out = Vec::with_capacity(PREVIEW_COUNT);
    let mut after = now;
    while out.len() < PREVIEW_COUNT {
        let Some(next) = schedule.next_after(after, anchor) else {
            break;
        };
        out.push(next);
        after = next;
    }
    Ok(out)
}

/// A run's conversation, for reading. Async + spawn_blocking: a long run's file is
/// read and parsed whole, which must not block the UI thread.
#[tauri::command]
pub async fn run_conversation(run_id: String) -> Result<RunConversation, String> {
    tauri::async_runtime::spawn_blocking(move || conversation::read(&run_id))
        .await
        .map_err(|e| e.to_string())?
}

/// Turn a finished run into an exploratory session that resumes its conversation.
#[tauri::command]
pub fn continue_run_as_session(run_id: String) -> Result<ScratchSession, String> {
    handoff::continue_as_session(&run_id)
}

/// Write the chosen prompts to `path` (from a save dialog) as a shareable file.
/// Returns how many were written.
#[tauri::command]
pub fn export_scheduled_prompts(ids: Vec<String>, path: String) -> Result<usize, String> {
    share::export(&ids, Path::new(&path))
}

/// Read a shared file for the import preview: its prompts, each matched to one
/// of this machine's repos. Saves nothing.
#[tauri::command]
pub fn read_scheduled_prompts_file(path: String) -> Result<Vec<ImportItem>, String> {
    share::read(Path::new(&path))
}

/// Save previewed prompts as new, paused prompts — all or nothing.
#[tauri::command]
pub fn import_scheduled_prompts(
    app: AppHandle,
    items: Vec<ImportItem>,
) -> Result<Vec<ScheduledPrompt>, String> {
    let saved = share::import(items)?;
    let _ = app.emit("schedules-changed", ());
    Ok(saved)
}
