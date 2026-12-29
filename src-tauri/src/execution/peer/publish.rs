//! The three places agents report to the renderer (`pty-output`,
//! `agent-run-state`, `agent-turn`) call these too, so attached peers get the
//! same stream, and a chat's two (`agent-journal`, `agent-session-info`) do for
//! phones. Each is a no-op while no peer is connected.

use tauri::{AppHandle, Manager};

use super::phones::chat;
use super::protocol::Event;
use crate::agent_session::journal::JournalRow;
use crate::state::AppState;

fn send(app: &AppHandle, build: impl FnOnce() -> Event) {
    if let Some(state) = app.try_state::<AppState>() {
        if !state.peer_hub.is_idle() {
            state.peer_hub.publish(&build());
        }
    }
}

/// A chunk of terminal output, already base64.
pub fn output(app: &AppHandle, workspace_id: &str, seq: u64, data: &str) {
    send(app, || Event::Output {
        workspace_id: workspace_id.to_string(),
        seq,
        data: data.to_string(),
    });
}

/// A terminal is another size, or a new run began on it (`fresh`).
pub fn screen(state: &AppState, workspace_id: &str, cols: u16, rows: u16, fresh: bool) {
    if !state.peer_hub.is_idle() {
        state.peer_hub.publish(&Event::Screen {
            workspace_id: workspace_id.to_string(),
            cols,
            rows,
            fresh,
        });
    }
}

pub fn run_state(app: &AppHandle, workspace_id: &str, running: bool, exited: bool) {
    send(app, || Event::RunState {
        workspace_id: workspace_id.to_string(),
        running,
        exited,
    });
}

/// A turn ended or needs a person: the renderer's `agent-turn` payload, which is
/// the protocol's `turn` event without its `type`.
pub fn turn(app: &AppHandle, payload: &impl serde::Serialize) {
    send(app, || {
        let mut value = serde_json::to_value(payload).unwrap_or_default();
        value["type"] = "turn".into();
        serde_json::from_value(value).unwrap_or_else(|e| Event::Error {
            id: None,
            message: format!("A turn couldn't be sent: {e}"),
        })
    });
}

/// How much of a renumbered conversation is sent again; the rest is asked for.
const RESENT: usize = 100;

/// Rows of a chat. `reset`: they are the whole journal, renumbered.
pub fn chat_rows(app: &AppHandle, workspace_id: &str, rows: &[JournalRow], reset: bool) {
    send(app, || {
        let (rows, more) = if reset {
            let page = chat::page(rows, |r| r.seq, None, RESENT);
            (page.rows, Some(page.more))
        } else {
            (rows.iter().map(|r| chat::sendable(r).0).collect(), None)
        };
        Event::Chat {
            id: None,
            workspace_id: workspace_id.to_string(),
            rows,
            reset,
            more,
        }
    });
}

pub fn chat_info(app: &AppHandle, workspace_id: &str, info: &impl serde::Serialize) {
    send(app, || Event::ChatInfo {
        workspace_id: workspace_id.to_string(),
        info: serde_json::to_value(info).unwrap_or_default(),
    });
}
