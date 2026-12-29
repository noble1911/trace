//! trace on a phone: a remote control for the traces on your tailnet. No agent ever
//! runs here. See `docs/MOBILE_PLAN.md`.

mod alerts;
mod asks;
mod choices;
mod commands;
mod engine;
mod follow;
mod line;
mod lock;
mod machines;
mod newer;
#[cfg_attr(not(target_os = "android"), path = "phone_stub.rs")]
mod phone;
mod pulse;
mod shown;
mod wake;
mod watcher;

use tauri::Manager;

#[cfg_attr(mobile, tauri::mobile_entry_point)]
pub fn run() {
    let builder = tauri::Builder::default()
        .plugin(tauri_plugin_clipboard_manager::init())
        .plugin(tauri_plugin_opener::init());
    #[cfg(target_os = "android")]
    let builder = builder
        .plugin(tauri_plugin_barcode_scanner::init())
        .plugin(alerts::plugin());
    let started = builder
        .setup(|app| {
            let file = app.path().app_data_dir()?.join("machines.json");
            // On Android the service has usually started it already, with this same file.
            let engine = engine::Engine::shared(file);
            engine.show_on(app.handle().clone());
            engine.start();
            app.manage(engine);
            Ok(())
        })
        .invoke_handler(tauri::generate_handler![
            commands::mobile_snapshot,
            commands::mobile_pair,
            commands::mobile_forget,
            commands::mobile_leave,
            commands::mobile_readiness,
            commands::mobile_ask_notifications,
            commands::mobile_ask_unrestricted,
            commands::mobile_hold_awake,
            commands::mobile_newer,
            commands::mobile_ask,
            commands::mobile_look,
            commands::mobile_opened,
            commands::mobile_choices,
            commands::mobile_choose,
            commands::mobile_mute,
            commands::mobile_lock,
            commands::mobile_unlock,
            commands::mobile_set_lock,
        ])
        .run(tauri::generate_context!());
    if let Err(e) = started {
        eprintln!("trace-mobile: couldn't start: {e}");
    }
}
