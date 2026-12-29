//! Mobile control: the switch, pairing a phone, the paired phones, and the window's
//! side of what they see and do (`execution::peer::phones`). A phone's key never comes
//! here; the one-use code does, since showing it is the point.

use serde::Serialize;
use tauri::{AppHandle, Emitter, State};

use crate::execution::peer::phone_backend::PHONES_CHANGED;
use crate::execution::peer::phones::code::{self, Qr};
use crate::execution::peer::phones::{keys, now_ms};
use crate::execution::peer::supervisor::{self, PeerServer};
use crate::execution::peer::{settings, tailscale};
use crate::state::AppState;
use trace_peer::agents::AgentEntry;
use trace_peer::code::PhoneCode;
use trace_peer::protocol::{AlertKind, Event};

#[derive(Serialize)]
#[serde(rename_all = "camelCase")]
pub struct PhoneView {
    id: String,
    name: String,
    added_at: u64,
    last_seen: Option<u64>,
    connected: bool,
}

/// Mobile control as Settings shows it.
#[derive(Serialize)]
#[serde(rename_all = "camelCase")]
pub struct PhoneControl {
    enabled: bool,
    keep_awake: bool,
    /// Why phones can't reach this computer yet, when it's on.
    waiting_for: Option<String>,
    phones: Vec<PhoneView>,
}

#[tauri::command]
pub fn phone_control(state: State<'_, AppState>, server: State<'_, PeerServer>) -> PhoneControl {
    let phones = keys::list()
        .into_iter()
        .map(|p| PhoneView {
            connected: state.phones.is_online(&p.id),
            id: p.id,
            name: p.name,
            added_at: p.added_at,
            last_seen: p.last_seen,
        })
        .collect();
    PhoneControl {
        enabled: settings::phones_enabled(),
        keep_awake: settings::phones_keep_awake(),
        waiting_for: server.status().waiting_for,
        phones,
    }
}

#[tauri::command]
pub fn set_phone_control(
    app: AppHandle,
    state: State<'_, AppState>,
    server: State<'_, PeerServer>,
    enabled: bool,
) -> Result<(), String> {
    settings::set_phones_enabled(enabled)?;
    if !enabled {
        state.phones.clear();
    }
    server.wake();
    crate::keep_awake::sync_phones();
    let _ = app.emit(PHONES_CHANGED, ());
    Ok(())
}

#[tauri::command]
pub fn set_phone_keep_awake(enabled: bool) -> Result<(), String> {
    settings::set_phones_keep_awake(enabled)?;
    crate::keep_awake::sync_phones();
    Ok(())
}

/// A pairing code on show.
#[derive(Serialize)]
#[serde(rename_all = "camelCase")]
pub struct PairingCard {
    /// The same code as text, for a phone whose camera won't do.
    code: String,
    qr: Qr,
    good_for_secs: u64,
}

/// Make a code for a new phone to scan, replacing the last.
#[tauri::command]
pub async fn phone_pair_code(state: State<'_, AppState>) -> Result<PairingCard, String> {
    if !settings::phones_enabled() {
        return Err("Turn on Mobile control first.".to_string());
    }
    let ip = tauri::async_runtime::spawn_blocking(tailscale::status)
        .await
        .map_err(|e| e.to_string())?
        .device
        .and_then(|d| d.ip)
        .ok_or("Tailscale isn't connected, so this computer has no tailnet address.")?;
    let text = PhoneCode {
        address: format!("{ip}:{}", supervisor::port()),
        code: state.phones.code.issue(std::time::Instant::now()),
    }
    .encode();
    Ok(PairingCard {
        qr: code::qr(&text)?,
        code: text,
        good_for_secs: code::GOOD_FOR.as_secs(),
    })
}

/// The code is off the screen: it stops working.
#[tauri::command]
pub fn phone_pair_cancel(state: State<'_, AppState>) {
    state.phones.code.cancel();
}

/// Remove a phone. Its connection is closed within a second, and its key is no use.
#[tauri::command]
pub fn phone_forget(app: AppHandle, id: String) -> Result<(), String> {
    keys::remove(&id)?;
    let _ = app.emit(PHONES_CHANGED, ());
    Ok(())
}

/// Every agent as the window has them now, for the phones watching.
#[tauri::command]
pub fn phone_roster(state: State<'_, AppState>, agents: Vec<AgentEntry>) {
    if !settings::phones_enabled() {
        return;
    }
    for event in state.phones.roster.replace(agents) {
        state.peer_hub.publish(&event);
    }
}

/// An agent needs a person, or finished.
#[tauri::command]
pub fn phone_alert(
    state: State<'_, AppState>,
    workspace_id: String,
    title: String,
    kind: AlertKind,
    text: String,
) {
    if !settings::phones_enabled() {
        return;
    }
    let alert = state
        .phones
        .roster
        .raise(&workspace_id, &title, kind, &text, now_ms());
    state.peer_hub.publish(&Event::Alert(alert));
}

/// How a `phone-action` went.
#[tauri::command]
pub fn phone_action_result(
    state: State<'_, AppState>,
    id: String,
    error: Option<String>,
    data: Option<serde_json::Value>,
) {
    let data = data.unwrap_or_default();
    state.phones.relay.resolve(&id, error, data);
}
