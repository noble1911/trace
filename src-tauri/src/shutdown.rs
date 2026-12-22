//! What trace does as it goes away, whichever way it's going.

use std::sync::atomic::Ordering;

use tauri::{AppHandle, Manager};

use crate::state::AppState;

/// End what trace is running. Called when the app exits, and by the updater just
/// before it ends the process itself on Windows, where the exit event never comes
/// (`commands::update`). Agents are marked interrupted rather than finished, so
/// the next launch offers them back.
pub fn wind_down(app: &AppHandle) {
    let state = app.state::<AppState>();
    state.shutting_down.store(true, Ordering::SeqCst);
    // A PTY's agent ends with its pseudo-terminal; a chat agent has to be stopped.
    crate::agent_session::runtime::stop_all_now(&state);
    crate::keep_awake::release_blocking();
}
