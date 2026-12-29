//! What stands between the phone and an alert, and Android's own prompts: for allowing
//! one, and for proving who's holding the phone. These need a screen, so they go through Tauri (`TracePlugin.kt`); raising an alert
//! doesn't (`phone.rs`). Anywhere but Android they do nothing.

use serde::{Deserialize, Serialize};
use tauri::AppHandle;

use crate::lock::Proof;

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
    use super::{Proof, Readiness};
    use serde::{Deserialize, Serialize};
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

    pub fn hide(app: &AppHandle, on: bool) {
        call(app, "hide", json!({ "on": on }));
    }

    #[derive(Deserialize)]
    struct Proved {
        /// None if it was cancelled.
        at: Option<u64>,
    }

    pub fn prove(app: &AppHandle, title: &str) -> Result<Option<Proof>, String> {
        let android = app
            .try_state::<Android>()
            .ok_or("Android isn't ready yet.")?;
        let proved: Proved = android
            .0
            .run_mobile_plugin("prove", json!({ "title": title }))
            .map_err(|e| e.to_string())?;
        Ok(proved.at.map(|at| Proof { at }))
    }
}

#[cfg(not(target_os = "android"))]
mod imp {
    use super::{Proof, Readiness};
    use tauri::AppHandle;

    pub fn ask(_: &AppHandle, _: &str) {}
    pub fn hold_awake(_: &AppHandle, _: bool) {}
    pub fn readiness(_: &AppHandle) -> Readiness {
        Readiness::default()
    }
    pub fn hide(_: &AppHandle, _: bool) {}
    pub fn prove(_: &AppHandle, _: &str) -> Result<Option<Proof>, String> {
        Err("Only a phone can ask for that.".to_string())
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

/// Put the app away, still running: Back from its first screen.
pub fn leave(app: &AppHandle) {
    imp::ask(app, "leave");
}

/// Keep the app's window out of recent apps, which stops screenshots of it too.
pub fn hide(app: &AppHandle, on: bool) {
    imp::hide(app, on);
}

/// Ask for the fingerprint, face or PIN the phone is unlocked with, which trace never sees.
/// Blocking, until it's passed or cancelled (None).
pub fn prove(app: &AppHandle, title: &str) -> Result<Option<Proof>, String> {
    imp::prove(app, title)
}
