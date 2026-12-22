//! Ending the sleeping agents of finished tickets. An agent asleep has no process
//! but still counts as live, so once its ticket was done it stayed on Fleet and in
//! the Inbox for good, and every launch offered it back. Its conversation and
//! worktree stay, as after any stop, and Start carries on from them.
//!
//! Only a ticket's agent, only asleep (one awake may still be at work), and only
//! when the tracker says the ticket is done: one that's unreachable, or doesn't
//! know the ticket, changes nothing. It's asked by key, since a finished ticket
//! has often left its board.

use std::time::Duration;

use tauri::{AppHandle, Manager};

use crate::issues::{IssueProvider, ProviderKind};
use crate::state::AppState;

/// Asks the tracker once per sleeping ticket, and nobody is waiting on it.
const EVERY: Duration = Duration::from_secs(5 * 60);

/// Start the loop. Call once, at app setup.
pub fn start(app: AppHandle) {
    std::thread::spawn(move || loop {
        std::thread::sleep(EVERY);
        sweep(&app);
    });
}

fn sweep(app: &AppHandle) {
    let state = app.state::<AppState>();
    for id in state.chat_agents.dormant() {
        // Checked again as it's ended: a message may have woken it meanwhile.
        if is_ticket(&id) && is_done(&state, &id) && state.chat_agents.end_dormant(&id) {
            super::sleep::report_exit(app, &id);
        }
    }
}

/// Whether a workspace is a ticket's: not a session's, or a companion of one.
fn is_ticket(id: &str) -> bool {
    crate::activity::looks_like_issue_key(id) && !crate::commands::session::is_session(id)
}

fn is_done(state: &AppState, key: &str) -> bool {
    let provider = state
        .providers
        .read()
        .get(&ProviderKind::for_issue_key(key))
        .cloned();
    provider.is_some_and(|p| {
        tauri::async_runtime::block_on(p.status_category(key)).is_ok_and(|c| c == "done")
    })
}
