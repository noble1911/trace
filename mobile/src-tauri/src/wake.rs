//! Ends a connection, or cuts short its wait to try again. One per machine.

use std::time::Duration;

use parking_lot::{Condvar, Mutex};

#[derive(Default)]
struct State {
    stopped: bool,
    nudged: bool,
}

#[derive(Default)]
pub struct Wake {
    state: Mutex<State>,
    changed: Condvar,
}

impl Wake {
    /// For good: the machine was forgotten.
    pub fn stop(&self) {
        self.state.lock().stopped = true;
        self.changed.notify_all();
    }

    pub fn stopped(&self) -> bool {
        self.state.lock().stopped
    }

    /// The network is back: try now rather than when the wait is up.
    #[cfg_attr(not(target_os = "android"), allow(dead_code))]
    pub fn nudge(&self) {
        self.state.lock().nudged = true;
        self.changed.notify_all();
    }

    /// A nudge from before a connection says nothing about the next wait.
    pub fn settle(&self) {
        self.state.lock().nudged = false;
    }

    /// Wait this long, or until stopped or nudged. Returns whether it was a nudge.
    pub fn pause(&self, time: Duration) -> bool {
        let mut state = self.state.lock();
        self.changed
            .wait_while_for(&mut state, |s| !s.stopped && !s.nudged, time);
        std::mem::take(&mut state.nudged)
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    use std::sync::Arc;
    use std::time::Instant;

    const LONG: Duration = Duration::from_secs(20);

    fn cut_short(by: fn(&Wake)) -> (bool, Duration) {
        let wake = Arc::new(Wake::default());
        let other = wake.clone();
        let start = Instant::now();
        let t = std::thread::spawn(move || {
            std::thread::sleep(Duration::from_millis(50));
            by(&other);
        });
        let nudged = wake.pause(LONG);
        t.join().ok();
        (nudged, start.elapsed())
    }

    #[test]
    fn a_nudge_or_a_stop_ends_a_wait_early() {
        let (nudged, took) = cut_short(Wake::nudge);
        assert!(nudged && took < LONG / 2);
        let (nudged, took) = cut_short(Wake::stop);
        assert!(!nudged && took < LONG / 2);
    }

    #[test]
    fn a_nudge_counts_once_and_not_after_connecting() {
        let wake = Wake::default();
        wake.nudge();
        assert!(wake.pause(LONG));
        assert!(!wake.pause(Duration::from_millis(5)));
        wake.nudge();
        wake.settle();
        assert!(!wake.pause(Duration::from_millis(5)));
    }
}
