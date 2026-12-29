//! This trace's peer settings: whether it serves as a host for other traces, and
//! whether phones may control it. The toggles are only stored here; the server (`peer::server`) reads it.

use std::path::PathBuf;

use serde::{Deserialize, Serialize};

use crate::helpers::persist::{self, Style};
use crate::helpers::trace_dir;

#[derive(Serialize, Deserialize, Default)]
#[serde(default, rename_all = "camelCase")]
struct Settings {
    server_enabled: bool,
    /// Mobile control: paired phones may see and drive every agent here.
    phones_enabled: bool,
    /// Hold idle sleep off while Mobile control is on, so a phone can reach this computer.
    phones_keep_awake: bool,
}

fn file() -> PathBuf {
    trace_dir().join("peer-settings.json")
}

/// Whether Mobile control is on. Off until the user turns it on.
pub fn phones_enabled() -> bool {
    persist::read_or_log::<Settings>(&file()).phones_enabled
}

pub fn set_phones_enabled(on: bool) -> Result<(), String> {
    persist::update(&file(), Style::Pretty, |s: &mut Settings| {
        s.phones_enabled = on;
    })
}

/// The keep-awake option as it's set, whether or not Mobile control is on.
pub fn phones_keep_awake() -> bool {
    persist::read_or_log::<Settings>(&file()).phones_keep_awake
}

pub fn set_phones_keep_awake(on: bool) -> Result<(), String> {
    persist::update(&file(), Style::Pretty, |s: &mut Settings| {
        s.phones_keep_awake = on;
    })
}

/// Whether server mode is on. Off until the user turns it on.
pub fn server_enabled() -> bool {
    persist::read_or_log::<Settings>(&file()).server_enabled
}

pub fn set_server_enabled(on: bool) -> Result<(), String> {
    persist::update(&file(), Style::Pretty, |s: &mut Settings| {
        s.server_enabled = on;
    })
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn a_file_from_before_mobile_control_reads_with_it_off() {
        let old: Settings = serde_json::from_str(r#"{"serverEnabled":true}"#).expect("reads");
        assert!(old.server_enabled && !old.phones_enabled && !old.phones_keep_awake);
    }
}
