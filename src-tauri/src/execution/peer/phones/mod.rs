//! Mobile control: phones that may see and drive every agent this trace has, beside
//! the peer server's other clients (computers, which bring their own sessions).
//!
//! - `keys`: the phones that are paired, each with its own key.
//! - `code`: the one-use code a new phone scans.
//! - `roster`: the agents as the renderer last told them, and the alerts raised.
//! - `relay`: asking the renderer to act on an agent, where starting and answering live.
//! - `chat`: a conversation in pages small enough to send.
//! - `photos`: pictures waiting for the message they go with.
//! - `screen`: a terminal's history, cut and joined the same way.

pub mod chat;
pub mod code;
pub mod keys;
pub mod photos;
pub mod relay;
pub mod roster;
pub mod screen;

use std::collections::HashMap;

use parking_lot::Mutex;

/// What Mobile control keeps in memory, in `AppState`.
#[derive(Default)]
pub struct Phones {
    pub code: code::OneUse,
    pub roster: roster::Roster,
    pub relay: relay::Relay,
    /// Open connections by phone id.
    online: Mutex<HashMap<String, usize>>,
}

impl Phones {
    /// A phone's connection opened or closed.
    pub fn here(&self, id: &str, open: bool) {
        let mut online = self.online.lock();
        let n = online.entry(id.to_string()).or_insert(0);
        *n = if open { *n + 1 } else { n.saturating_sub(1) };
        if *n == 0 {
            online.remove(id);
        }
    }

    pub fn is_online(&self, id: &str) -> bool {
        self.online.lock().contains_key(id)
    }

    /// Mobile control was switched off: nothing of it is kept.
    pub fn clear(&self) {
        self.code.cancel();
        self.roster.clear();
    }
}

/// Unix milliseconds.
pub fn now_ms() -> u64 {
    std::time::SystemTime::now()
        .duration_since(std::time::UNIX_EPOCH)
        .map_or(0, |d| d.as_millis() as u64)
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn a_phone_is_online_until_its_last_connection_closes() {
        let phones = Phones::default();
        phones.here("a", true);
        // It reconnects before the server notices the first line is dead.
        phones.here("a", true);
        phones.here("a", false);
        assert!(phones.is_online("a"));
        phones.here("a", false);
        assert!(!phones.is_online("a"));
    }
}
