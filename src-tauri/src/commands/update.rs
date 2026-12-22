//! App self-update commands. The updater plugin polls the `latest.json`
//! asset on the repo's latest GitHub release (endpoint + minisign pubkey in
//! `tauri.conf.json`); these wrappers expose check/install to the frontend.

use serde::Serialize;
use tauri::{AppHandle, Manager};
use tauri_plugin_updater::UpdaterExt;

/// What the frontend needs to offer an update: versions + release notes.
#[derive(Serialize)]
#[serde(rename_all = "camelCase")]
pub struct UpdateInfo {
    pub current_version: String,
    pub version: String,
    pub notes: Option<String>,
    pub date: Option<String>,
}

/// Check the release feed for a newer build. `Ok(None)` means up to date.
#[tauri::command]
pub async fn check_app_update(app: AppHandle) -> Result<Option<UpdateInfo>, String> {
    // A recording build (the homepage's clips) never offers an update, so no
    // "update available" toast lands in a take.
    if cfg!(feature = "recording") {
        return Ok(None);
    }
    // On Windows installing ends this process itself (`std::process::exit`), so
    // nothing after it runs and the app never sees its exit event: without this,
    // chat agents would carry on with no trace. It replaces the plugin's own hook,
    // which only does the cleanup. Never called on macOS or Linux.
    let leaving = app.clone();
    let updater = app
        .updater_builder()
        .on_before_exit(move || {
            crate::shutdown::wind_down(&leaving);
            leaving.cleanup_before_exit();
        })
        .build()
        .map_err(|e| format!("Updater unavailable: {e}"))?;
    let update = updater
        .check()
        .await
        .map_err(|e| format!("Update check failed: {e}"))?;
    Ok(update.map(|u| UpdateInfo {
        current_version: u.current_version.clone(),
        version: u.version.clone(),
        notes: u.body.clone(),
        date: u.date.map(|d| d.to_string()),
    }))
}

/// Every published release's notes, newest first, for the About tab's
/// changelog (the updater's own feed has only the newest one's).
#[tauri::command]
pub async fn list_releases() -> Result<Vec<crate::changelog::Release>, String> {
    crate::changelog::fetch().await
}

/// Download and install the available update, then restart into the new
/// build. Re-checks rather than trusting the frontend's earlier result — the
/// signature is verified against the bundled pubkey during install.
#[tauri::command]
pub async fn install_app_update(app: AppHandle) -> Result<(), String> {
    let updater = app
        .updater()
        .map_err(|e| format!("Updater unavailable: {e}"))?;
    let update = updater
        .check()
        .await
        .map_err(|e| format!("Update check failed: {e}"))?
        .ok_or_else(|| "No update available.".to_string())?;
    update
        .download_and_install(|_, _| {}, || {})
        .await
        .map_err(|e| format!("Update install failed: {e}"))?;
    // The restart kills every agent: remember them as interrupted.
    app.state::<crate::state::AppState>()
        .shutting_down
        .store(true, std::sync::atomic::Ordering::SeqCst);
    app.request_restart();
    Ok(())
}
