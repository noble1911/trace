//! Whether a newer trace for Android is out. The app isn't in a shop that would say so, so
//! it asks GitHub for the latest release, once a day at most. It says nothing about the
//! phone, its owner or their computers, and any failure is silent: this is never urgent.

use std::path::Path;
use std::time::Duration;

use parking_lot::Mutex;
use semver::Version;
use serde::{Deserialize, Serialize};
use tauri::{AppHandle, Manager};

use crate::line::now_ms;
use crate::machines;

/// The repository the desktop's updater reads (`src-tauri/tauri.conf.json`).
const LATEST: &str = "https://api.github.com/repos/noble1911/trace/releases/latest";
const RELEASES: &str = "https://github.com/noble1911/trace/releases/";

/// Only set when a release is built (`build-android.sh`), so any other build never asks:
/// its version says nothing about how old it is.
const RELEASED_AS: Option<&str> = option_env!("TRACE_MOBILE_VERSION");

const DAY: u64 = 24 * 60 * 60 * 1000;

/// A release with an APK, and the page to get it from.
#[derive(Serialize, Deserialize, Clone, Debug, PartialEq, Eq)]
pub struct Newer {
    pub version: String,
    pub page: String,
}

/// The last answer, saved: Android ends the app often, and that mustn't mean asking again.
#[derive(Serialize, Deserialize, Default)]
#[serde(rename_all = "camelCase", default)]
struct Checked {
    /// Unix ms.
    at: u64,
    latest: Option<Newer>,
}

#[derive(Deserialize)]
struct Release {
    tag_name: String,
    html_url: String,
    #[serde(default)]
    assets: Vec<Asset>,
}

#[derive(Deserialize)]
struct Asset {
    name: String,
}

/// The newer release, if there is one. Waits on the network.
pub fn look(app: &AppHandle) -> Option<Newer> {
    let mine = RELEASED_AS?;
    let file = app.path().app_data_dir().ok()?.join("newer.json");
    // One at a time, or two screens asking together would both go to GitHub.
    static CHECKING: Mutex<()> = Mutex::new(());
    let _one = CHECKING.lock();
    check(&file, mine, now_ms(), ask)
}

fn check(file: &Path, mine: &str, now: u64, ask: impl FnOnce() -> Option<String>) -> Option<Newer> {
    let mut checked: Checked = std::fs::read(file)
        .ok()
        .and_then(|b| serde_json::from_slice(&b).ok())
        .unwrap_or_default();
    // A time still to come was saved before the clock was put right.
    if checked.at > now || now - checked.at >= DAY {
        // Saved before asking, so a failure waits for tomorrow too. If it can't be saved
        // there's no telling when this last asked, so it doesn't.
        checked.at = now;
        machines::write(file, &checked).ok()?;
        if let Some(body) = ask() {
            checked.latest = with_apk(&body);
            let _ = machines::write(file, &checked);
        }
    }
    // Compared every time: the app may have been updated since.
    checked.latest.filter(|l| is_newer(&l.version, mine))
}

/// The release GitHub describes, if a phone can install it: the APK arrives after the
/// release does, or not at all.
fn with_apk(body: &str) -> Option<Newer> {
    let release: Release = serde_json::from_str(body).ok()?;
    let apk = format!("trace-{}-android.apk", release.tag_name);
    let has_apk = release.assets.iter().any(|a| a.name == apk);
    // The page is opened in the browser, so it has to be one of this repository's.
    (has_apk && release.html_url.starts_with(RELEASES)).then(|| Newer {
        version: release.tag_name.trim_start_matches('v').to_string(),
        page: release.html_url,
    })
}

fn is_newer(latest: &str, mine: &str) -> bool {
    match (Version::parse(latest), Version::parse(mine)) {
        (Ok(latest), Ok(mine)) => latest > mine,
        _ => false,
    }
}

fn ask() -> Option<String> {
    let agent: ureq::Agent = ureq::Agent::config_builder()
        .https_only(true)
        .timeout_global(Some(Duration::from_secs(20)))
        // GitHub refuses a request without one.
        .user_agent("trace")
        .build()
        .into();
    let mut response = agent
        .get(LATEST)
        .header("Accept", "application/vnd.github+json")
        .call()
        .ok()?;
    response.body_mut().read_to_string().ok()
}

#[cfg(test)]
#[path = "newer_tests.rs"]
mod tests;
