//! What stands between the phone and an alert, and Android's prompts for allowing it.
//! These need a screen, so they go through Tauri (`TracePlugin.kt`); raising an alert
//! doesn't (`phone.rs`). Anywhere but Android they do nothing.

use serde::{Deserialize, Serialize};
use tauri::AppHandle;

/// What stands between the phone and an alert.
#[derive(Serialize, Deserialize, Clone, Copy, Default)]
#[serde(rename_all = "camelCase")]
pub struct Readiness {
    /// It may show notifications.
    pub notifications: bool,
    /// Android won't cut its network while the phone is idle.
    pub unrestricted: bool,
    /// It holds the processor awake (costs battery).
    pub holding_awake: bool,
}

#[cfg(target_os = "android")]
mod imp {
    use super::Readiness;
    use serde::Serialize;
    use serde_json::json;
    use tauri::plugin::{Builder, PluginHandle, TauriPlugin};
    use tauri::{AppHandle, Manager, Wry};

    struct Android(PluginHandle<Wry>);

    pub fn plugin() -> TauriPlugin<Wry> {
        Builder::new("trace-android")
            .setup(|app, api| {
                let handle =
                    api.register_android_plugin("com.obsidianos.trace.mobile", "TracePlugin")?;
                app.manage(Android(handle));
                Ok(())
            })
            .build()
    }

    fn call(app: &AppHandle, command: &str, args: impl Serialize) {
        if let Some(android) = app.try_state::<Android>() {
            let done = android
                .0
                .run_mobile_plugin::<serde_json::Value>(command, args);
            if let Err(e) = done {
                eprintln!("trace-mobile: {command} failed: {e}");
            }
        }
    }

    pub fn ask(app: &AppHandle, command: &str) {
        call(app, command, json!({}));
    }

    pub fn hold_awake(app: &AppHandle, on: bool) {
        call(app, "holdAwake", json!({ "on": on }));
    }

    pub fn readiness(app: &AppHandle) -> Readiness {
        app.try_state::<Android>()
            .and_then(|a| a.0.run_mobile_plugin("readiness", json!({})).ok())
            .unwrap_or_default()
    }
}

#[cfg(not(target_os = "android"))]
mod imp {
    use super::Readiness;
    use tauri::AppHandle;

    pub fn ask(_: &AppHandle, _: &str) {}
    pub fn hold_awake(_: &AppHandle, _: bool) {}
    pub fn readiness(_: &AppHandle) -> Readiness {
        Readiness::default()
    }
}

#[cfg(target_os = "android")]
pub use imp::plugin;

/// Open Android's own prompt for showing notifications.
pub fn ask_notifications(app: &AppHandle) {
    imp::ask(app, "askNotifications");
}

/// Open Android's own prompt for running unrestricted in the background.
pub fn ask_unrestricted(app: &AppHandle) {
    imp::ask(app, "askUnrestricted");
}

pub fn hold_awake(app: &AppHandle, on: bool) {
    imp::hold_awake(app, on);
}

pub fn readiness(app: &AppHandle) -> Readiness {
    imp::readiness(app)
}
