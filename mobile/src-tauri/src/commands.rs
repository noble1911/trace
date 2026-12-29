//! What the screens can ask for. Thin, like the desktop's.

use std::sync::Arc;

use tauri::{AppHandle, State};
use trace_peer::protocol::Request;

use crate::alerts::{self, Readiness};
use crate::choices::Choices;
use crate::engine::Engine;
use crate::shown::{AgentRef, Snapshot};

#[tauri::command]
pub fn mobile_snapshot(engine: State<'_, Arc<Engine>>) -> Snapshot {
    engine.snapshot()
}

/// Pair with the machine a scanned or pasted code names.
#[tauri::command]
pub async fn mobile_pair(engine: State<'_, Arc<Engine>>, code: String) -> Result<(), String> {
    // It waits on the network, so not on a thread that serves the screens.
    let engine = engine.inner().clone();
    tauri::async_runtime::spawn_blocking(move || engine.pair(&code))
        .await
        .map_err(|e| e.to_string())?
}

#[tauri::command]
pub fn mobile_forget(engine: State<'_, Arc<Engine>>, address: String) -> Result<(), String> {
    engine.forget(&address)
}

#[tauri::command]
pub async fn mobile_readiness(app: AppHandle) -> Readiness {
    alerts::readiness(&app)
}

#[tauri::command]
pub async fn mobile_ask_notifications(app: AppHandle) {
    alerts::ask_notifications(&app);
}

#[tauri::command]
pub async fn mobile_ask_unrestricted(app: AppHandle) {
    alerts::ask_unrestricted(&app);
}

#[tauri::command]
pub async fn mobile_hold_awake(app: AppHandle, on: bool) {
    alerts::hold_awake(&app, on);
}

/// Ask a machine for something: open a chat, send a message, stop an agent. Resolves once
/// it's done, or fails with why it wasn't.
#[tauri::command]
pub async fn mobile_ask(
    engine: State<'_, Arc<Engine>>,
    address: String,
    request: Request,
) -> Result<serde_json::Value, String> {
    let engine = engine.inner().clone();
    tauri::async_runtime::spawn_blocking(move || engine.ask(&address, request))
        .await
        .map_err(|e| e.to_string())?
}

/// What's on the screen, so an alert about it isn't raised and an idle phone rests.
#[tauri::command]
pub fn mobile_look(engine: State<'_, Arc<Engine>>, visible: bool, agent: Option<AgentRef>) {
    engine.look(visible, agent);
}

/// The agent whose alert was tapped, once.
#[tauri::command]
pub fn mobile_opened(engine: State<'_, Arc<Engine>>) -> Option<AgentRef> {
    engine.take_opened()
}

/// Which sorts of alert this phone wants.
#[tauri::command]
pub fn mobile_choices(engine: State<'_, Arc<Engine>>) -> Choices {
    engine.choices()
}

#[tauri::command]
pub fn mobile_choose(engine: State<'_, Arc<Engine>>, choices: Choices) -> Result<(), String> {
    engine.choose(choices)
}
