//! The app's lock: opening trace, or coming back to it after a while, asks for the
//! fingerprint, face or PIN the phone itself is unlocked with. It's kept here rather than
//! with the screens, so while it's locked nothing is handed to them, whatever they ask.
//! Alerts and the connections carry on: only the screens are shut.

use std::path::Path;

use serde::{Deserialize, Serialize};

use crate::engine::Engine;
use crate::machines;

/// Longer out of sight than this and it locks again, in ms.
const AWAY: u64 = 60_000;
/// Sent with a fresh [`LockState`] whenever one changes.
const LOCK: &str = "mobile-lock";
/// Beside the paired machines.
pub const FILE: &str = "lock.json";

/// Android's word that whoever holds the phone could unlock it, and when. Only
/// `alerts::prove` makes one, from its prompt's own result.
#[derive(Clone, Copy)]
pub struct Proof {
    /// By the phone's clock since it started, which nobody can set.
    pub at: u64,
}

/// What the screens are told.
#[derive(Serialize, Clone, Copy, Debug, PartialEq, Eq)]
#[serde(rename_all = "camelCase")]
pub struct LockState {
    /// The setting.
    pub on: bool,
    /// The phone has a PIN, pattern or password. Without one there's nothing to ask for,
    /// so nothing locks.
    pub has_screen_lock: bool,
    pub locked: bool,
}

#[derive(Serialize, Deserialize)]
struct Saved {
    on: bool,
}

/// Times are ms by the phone's clock since it started, passed in.
pub struct Lock {
    is_on: bool,
    away: u64,
    /// None until Android has said, which counts as having one.
    has_screen_lock: Option<bool>,
    is_unlocked: bool,
    /// When the app went out of sight, while it is.
    left_at: Option<u64>,
}

impl Lock {
    /// Locked to begin with, and on unless it was turned off.
    pub fn load(file: &Path, has_screen_lock: Option<bool>) -> Self {
        let saved = std::fs::read(file)
            .ok()
            .and_then(|b| serde_json::from_slice::<Saved>(&b).ok());
        Self::new(saved.is_none_or(|s| s.on), AWAY, has_screen_lock)
    }

    fn new(is_on: bool, away: u64, has_screen_lock: Option<bool>) -> Self {
        Lock {
            is_on,
            away,
            has_screen_lock,
            is_unlocked: false,
            left_at: None,
        }
    }

    pub fn is_locked(&self) -> bool {
        self.is_on && self.has_screen_lock != Some(false) && !self.is_unlocked
    }

    fn state(&self) -> LockState {
        LockState {
            on: self.is_on,
            has_screen_lock: self.has_screen_lock == Some(true),
            locked: self.is_locked(),
        }
    }

    /// The app was opened afresh.
    fn close(&mut self) {
        self.is_unlocked = false;
        self.left_at = None;
    }

    /// It went out of sight.
    fn left(&mut self, at: u64) {
        self.left_at = Some(at);
    }

    /// It's in sight again. The screen lock may have been added or removed meanwhile.
    fn came_back(&mut self, at: u64, has_screen_lock: bool) {
        let left_at = self.left_at.take();
        let was_long = left_at.is_some_and(|left| at.saturating_sub(left) > self.away);
        if was_long || !has_screen_lock {
            self.is_unlocked = false;
        }
        self.has_screen_lock = Some(has_screen_lock);
    }

    fn unlock(&mut self, proof: Proof) {
        self.is_unlocked = true;
        // Older Androids ask for the PIN on a screen of their own, which hides this one:
        // the time that took isn't time away.
        self.left_at = self.left_at.map(|_| proof.at);
    }

    /// Whoever turns it on is already in, so it doesn't shut them out there and then.
    /// Already on, this changes nothing: it's no way round the prompt.
    fn turn_on(&mut self) {
        if !self.is_on {
            self.is_on = true;
            self.is_unlocked = true;
        }
    }

    fn turn_off(&mut self, _: Proof) {
        self.is_on = false;
    }
}

impl Engine {
    pub fn lock_state(&self) -> LockState {
        self.lock.lock().state()
    }

    pub(crate) fn is_locked(&self) -> bool {
        self.lock.lock().is_locked()
    }

    /// Refuse while it's locked. Whatever hands a screen something calls this first.
    pub fn check_unlocked(&self) -> Result<(), String> {
        if self.is_locked() {
            return Err("trace is locked.".to_string());
        }
        Ok(())
    }

    pub fn unlock(&self, proof: Proof) -> LockState {
        self.change_lock(|l| l.unlock(proof))
    }

    pub fn turn_lock_on(&self) -> Result<LockState, String> {
        self.save_lock(true)?;
        Ok(self.change_lock(Lock::turn_on))
    }

    pub fn turn_lock_off(&self, proof: Proof) -> Result<LockState, String> {
        self.save_lock(false)?;
        Ok(self.change_lock(|l| l.turn_off(proof)))
    }

    fn save_lock(&self, on: bool) -> Result<(), String> {
        machines::write(&self.file.with_file_name(FILE), &Saved { on })
    }

    fn change_lock(&self, change: impl FnOnce(&mut Lock)) -> LockState {
        let state = {
            let mut lock = self.lock.lock();
            change(&mut lock);
            lock.state()
        };
        self.emit(LOCK, state);
        state
    }
}

/// What Android says of the app's window (`MainActivity.kt`), not the page.
#[cfg_attr(not(target_os = "android"), allow(dead_code))]
impl Engine {
    pub fn window_opened(&self) {
        self.change_lock(Lock::close);
    }

    pub fn window_left(&self, at: u64) {
        self.lock.lock().left(at);
    }

    pub fn window_shown(&self, at: u64, has_screen_lock: bool) -> LockState {
        self.change_lock(|l| l.came_back(at, has_screen_lock))
    }
}

impl LockState {
    /// Whether to keep the app out of recent apps and screenshots.
    pub fn hides(&self) -> bool {
        self.on && self.has_screen_lock
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    const PROOF: Proof = Proof { at: 1_000 };

    fn lock() -> Lock {
        Lock::new(true, 100, Some(true))
    }

    #[test]
    fn it_starts_locked_and_a_proof_opens_it() {
        let mut lock = lock();
        assert!(lock.is_locked());
        lock.unlock(PROOF);
        assert!(!lock.is_locked());
        lock.close();
        assert!(lock.is_locked());
    }

    #[test]
    fn until_android_says_whether_the_phone_can_lock_it_stays_shut() {
        assert!(Lock::new(true, 100, None).is_locked());
        assert!(!Lock::new(false, 100, None).is_locked());
    }

    #[test]
    fn only_a_long_time_away_locks_it_again() {
        let mut lock = lock();
        lock.unlock(PROOF);
        lock.left(2_000);
        lock.came_back(2_100, true);
        assert!(!lock.is_locked());
        // The first time away doesn't count towards the second.
        lock.left(2_150);
        lock.came_back(2_200, true);
        assert!(!lock.is_locked());
        lock.left(3_000);
        lock.came_back(3_101, true);
        assert!(lock.is_locked());
    }

    #[test]
    fn being_covered_without_leaving_never_locks_it() {
        let mut lock = lock();
        lock.unlock(PROOF);
        lock.came_back(900_000, true);
        assert!(!lock.is_locked());
    }

    #[test]
    fn time_spent_on_androids_own_pin_screen_isnt_time_away() {
        let mut lock = lock();
        lock.left(500);
        lock.unlock(PROOF);
        lock.came_back(1_050, true);
        assert!(!lock.is_locked());
    }

    #[test]
    fn a_phone_with_no_screen_lock_isnt_shut_out() {
        let mut lock = lock();
        lock.came_back(1, false);
        assert!(!lock.is_locked());
        assert!(!lock.state().hides());
        // One added later is asked for.
        lock.left(2);
        lock.came_back(3, true);
        assert!(lock.is_locked());
    }

    #[test]
    fn turning_it_on_again_doesnt_open_it() {
        let mut lock = lock();
        lock.turn_on();
        assert!(lock.is_locked());
        lock.turn_off(PROOF);
        assert!(!lock.is_locked());
        lock.turn_on();
        assert!(!lock.is_locked() && lock.state().hides());
    }

    #[test]
    fn a_locked_engine_hands_nothing_over() {
        let dir = std::env::temp_dir().join(format!("trace-lock-{}", uuid::Uuid::new_v4()));
        let engine = Engine::new(dir.join("machines.json"), Some(true));
        let agent = crate::shown::AgentRef {
            address: "a:1".into(),
            workspace_id: "w".into(),
        };
        engine.look(true, Some(agent.clone()));
        assert!(engine.snapshot().is_err() && engine.choices().is_err());
        let refused = engine.ask("a:1", trace_peer::protocol::Request::Places);
        assert_eq!(refused, Err("trace is locked.".to_string()));
        // Nobody has read it, so its alert still sounds.
        assert!(!engine.is_looking_at(&agent));

        engine.unlock(PROOF);
        assert!(engine.snapshot().is_ok() && engine.choices().is_ok());
        assert!(engine.is_looking_at(&agent));

        // Kept off across a restart.
        engine.turn_lock_off(PROOF).expect("saves");
        assert!(!Lock::load(&dir.join(FILE), Some(true)).is_locked());
        engine.turn_lock_on().expect("saves");
        assert!(Lock::load(&dir.join(FILE), Some(true)).is_locked());
        let _ = std::fs::remove_dir_all(dir);
    }
}
