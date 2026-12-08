//! Offering back agents interrupted by trace quitting, updating or crashing
//! (`crate::interrupted`).

use serde::Serialize;
use serde_json::json;
use tauri::{AppHandle, Emitter, Manager, State};

use crate::commands::agent::spawn_in;
use crate::interrupted::{self, AgentLaunch};
use crate::state::{AppState, StartGuard};

/// A resumed agent's terminal size until its pane mounts and resizes it.
const COLS: u16 = 120;
const ROWS: u16 = 40;

/// The agents the previous run was cut off from.
#[tauri::command]
pub fn interrupted_agents(state: State<'_, AppState>) -> Vec<AgentLaunch> {
    interrupted::list(&state)
}

/// One resume attempt's outcome.
#[derive(Serialize)]
#[serde(rename_all = "camelCase")]
pub struct Resumed {
    workspace_id: String,
    error: Option<String>,
}

/// How many agents resume at once: each reads its whole conversation and starts a
/// `claude`, so all of them at once would swap a frozen window for a busy machine.
const AT_ONCE: usize = 4;

/// Start the given interrupted agents again, each carrying on its saved
/// conversation — told to continue if it was mid-task. One failing (say, its
/// worktree was cleaned up) doesn't stop the rest.
///
/// Async and off the main thread: a sync command runs on it, and reading every
/// agent's transcript and journal one after another froze the window for all of
/// them. A few resume at a time; the answers come back in the order asked.
#[tauri::command]
pub async fn resume_interrupted_agents(
    app: AppHandle,
    ids: Vec<String>,
) -> Result<Vec<Resumed>, String> {
    tauri::async_runtime::spawn_blocking(move || {
        let state = app.state::<AppState>();
        let mut agents = interrupted::take(&state, &ids).into_iter();
        let mut out = Vec::new();
        loop {
            let group: Vec<AgentLaunch> = agents.by_ref().take(AT_ONCE).collect();
            if group.is_empty() {
                break;
            }
            std::thread::scope(|scope| {
                let running: Vec<_> = group
                    .into_iter()
                    .map(|a| {
                        let workspace_id = a.workspace_id.clone();
                        let app = &app;
                        let handle =
                            scope.spawn(move || resume(app, &app.state::<AppState>(), a).err());
                        (workspace_id, handle)
                    })
                    .collect();
                for (workspace_id, handle) in running {
                    let error = handle
                        .join()
                        .unwrap_or_else(|_| Some("resuming it failed".to_string()));
                    out.push(Resumed {
                        workspace_id,
                        error,
                    });
                }
            });
        }
        out
    })
    .await
    .map_err(|e| e.to_string())
}

fn resume(app: &AppHandle, state: &AppState, a: AgentLaunch) -> Result<(), String> {
    if !std::path::Path::new(&a.cwd).is_dir() {
        return Err("its workspace no longer exists".to_string());
    }
    let Some(_guard) = StartGuard::acquire(state, &a.workspace_id) else {
        return Ok(()); // already being started
    };
    let ws = a.workspace_id.clone();
    let nudge = interrupted::resume_prompt(&a);
    spawn_in(
        app.clone(),
        state,
        a.workspace_id,
        a.cwd,
        a.cli,
        a.model,
        a.extra_args,
        None,
        nudge,
        a.provider,
        Some(a.transport),
        COLS,
        ROWS,
    )?;
    // The renderer learns it's running the way it does for scheduled runs.
    let _ = app.emit(
        "agent-run-state",
        json!({ "workspaceId": ws, "running": true }),
    );
    Ok(())
}

/// Forget the interrupted agents without resuming them.
#[tauri::command]
pub fn dismiss_interrupted_agents(state: State<'_, AppState>) {
    let ids: Vec<String> = interrupted::list(&state)
        .into_iter()
        .map(|a| a.workspace_id)
        .collect();
    interrupted::take(&state, &ids);
}
