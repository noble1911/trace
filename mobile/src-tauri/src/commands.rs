//! What the screens can ask for. Thin, like the desktop's.

use std::sync::Arc;

use tauri::{AppHandle, State};
use trace_peer::protocol::Request;

use crate::alerts::{self, Readiness};
use crate::choices::Choices;
use crate::engine::Engine;
use crate::lock::LockState;
use crate::newer::{self, Newer};
use crate::shown::{AgentRef, Snapshot};

#[tauri::command]
pub fn mobile_snapshot(engine: State<'_, Arc<Engine>>) -> Result<Snapshot, String> {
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
pub async fn mobile_leave(app: AppHandle) {
    alerts::leave(&app);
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

/// A newer trace to install, if there is one.
#[tauri::command]
pub async fn mobile_newer(app: AppHandle) -> Option<Newer> {
    tauri::async_runtime::spawn_blocking(move || newer::look(&app))
        .await
        .ok()
        .flatten()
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

/// Which alerts this phone wants.
#[tauri::command]
pub fn mobile_choices(engine: State<'_, Arc<Engine>>) -> Result<Choices, String> {
    engine.choices()
}

#[tauri::command]
pub fn mobile_choose(engine: State<'_, Arc<Engine>>, choices: Choices) -> Result<(), String> {
    engine.choose(choices)
}

#[tauri::command]
pub fn mobile_mute(
    engine: State<'_, Arc<Engine>>,
    agent: AgentRef,
    on: bool,
) -> Result<(), String> {
    engine.mute(agent, on)
}

#[tauri::command]
pub fn mobile_lock(engine: State<'_, Arc<Engine>>) -> LockState {
    engine.lock_state()
}

/// Show Android's prompt, and open the lock if it's passed. Still locked if it's cancelled.
#[tauri::command]
pub async fn mobile_unlock(
    app: AppHandle,
    engine: State<'_, Arc<Engine>>,
) -> Result<LockState, String> {
    let engine = engine.inner().clone();
    // It waits for a person, so not on a thread that serves the screens.
    tauri::async_runtime::spawn_blocking(move || {
        Ok(match alerts::prove(&app, "Unlock trace")? {
            Some(proof) => engine.unlock(proof),
            None => engine.lock_state(),
        })
    })
    .await
    .map_err(|e| e.to_string())?
}

/// Turn the lock on, or off once Android's prompt is passed.
#[tauri::command]
pub async fn mobile_set_lock(
    app: AppHandle,
    engine: State<'_, Arc<Engine>>,
    on: bool,
) -> Result<LockState, String> {
    let engine = engine.inner().clone();
    tauri::async_runtime::spawn_blocking(move || {
        let state = if on {
            engine.turn_lock_on()?
        } else {
            match alerts::prove(&app, "Turn off the lock")? {
                Some(proof) => engine.turn_lock_off(proof)?,
                None => engine.lock_state(),
            }
        };
        alerts::hide(&app, state.hides());
        Ok(state)
    })
    .await
    .map_err(|e| e.to_string())?
}
