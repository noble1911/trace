//! Idle chat agents put to sleep, to give back their memory. Each chat agent is
//! a `claude` process of ~180 MB that sits waiting between turns; after a while
//! with nothing to do (the renderer decides how long: `agentChat/sleep.ts`) its
//! process ends, but the agent stays trace's: still listed, still Ready, its
//! ledger entry kept. The next message (typed, or sent by a tool) starts it
//! again on the same conversation (`--resume`) and then goes through.
//!
//! Only a local agent sleeps: its launch is in the interrupted-agents ledger,
//! which is what it's woken with. A quit while it's asleep leaves that entry,
//! so the next launch offers it back like any agent cut off by a quit.

use std::sync::OnceLock;
use std::time::{Duration, Instant};

use tauri::{AppHandle, Emitter};

use super::registry::Waking;
use super::runtime::{self, StartRequest};
use crate::state::AppState;

/// For reporting a dormant agent's end, which has no process to report it.
static APP: OnceLock<AppHandle> = OnceLock::new();

/// How long a message waits for its agent to wake (or finish falling asleep).
const WAKE_WAIT: Duration = Duration::from_secs(15);

/// Put the workspace's chat agent to sleep. False, changing nothing, when it
/// isn't a local agent that's running and idle.
pub fn hibernate(app: &AppHandle, state: &AppState, workspace_id: &str) -> bool {
    let _ = APP.set(app.clone());
    let Some(wake) = crate::interrupted::entry(workspace_id) else {
        return false;
    };
    state.chat_agents.hibernate(workspace_id, wake)
}

/// Before a message goes to the workspace's agent: start it again if it's
/// asleep, and wait while it's starting or falling asleep. A failed wake ends
/// the agent, reported as any exit is.
pub fn wake(state: &AppState, workspace_id: &str) -> Result<(), String> {
    let deadline = Instant::now() + WAKE_WAIT;
    loop {
        match state.chat_agents.waking(workspace_id) {
            Waking::Ready => return Ok(()),
            Waking::Wait if Instant::now() < deadline => {
                std::thread::sleep(Duration::from_millis(50));
            }
            Waking::Wait => return Err("The agent is taking a while to wake up.".to_string()),
            Waking::Wake(launch) => {
                let Some(app) = APP.get() else {
                    return Err("This agent isn't running.".to_string());
                };
                let req = StartRequest {
                    workspace_id: launch.workspace_id,
                    cli: launch.cli,
                    cwd: launch.cwd,
                    model: launch.model,
                    provider: launch.provider,
                    extra_args: launch.extra_args,
                    initial_prompt: None,
                    resume_prompt: None,
                    remote: None,
                };
                if let Err(e) = runtime::start(app, state, req) {
                    // One that exited as it started has reported that already
                    // (and left the ledger); one that never launched hasn't.
                    if crate::interrupted::entry(workspace_id).is_some() {
                        report_exit(app, workspace_id);
                    }
                    return Err(e);
                }
            }
        }
    }
}

/// A dormant agent was stopped: report its end, as its process would have.
pub fn stopped_dormant(workspace_id: &str) {
    if let Some(app) = APP.get() {
        report_exit(app, workspace_id);
    }
}

/// An agent is over: off the ledger (unless trace is quitting), and the board,
/// fleet and activity log told, as a terminal agent's exit does (`claude::pty`).
pub(super) fn report_exit(app: &AppHandle, workspace_id: &str) {
    crate::interrupted::record_exit(app, workspace_id);
    let _ = app.emit(
        "agent-run-state",
        serde_json::json!({ "workspaceId": workspace_id, "running": false }),
    );
    crate::activity::record_agent(
        app,
        workspace_id,
        crate::activity::ActivityKind::AgentExit,
        "session ended",
        serde_json::Value::Null,
    );
}
