//! Whether a connection is alive, and how long the phone went without hearing from
//! it. Two clocks on purpose: Android's monotonic clock stops while the phone
//! sleeps, so "it hasn't answered" is judged on that one (a sleep isn't a dead line),
//! and silence is measured on the wall clock (a sleep is exactly what to notice).

use std::time::{Duration, Instant};

/// How often to ask the machine for its list, which doubles as the heartbeat.
pub const BEAT: Duration = Duration::from_secs(30);
/// How long an answer may take before the line counts as dead.
const ANSWER_WITHIN: Duration = Duration::from_secs(20);

pub struct Pulse {
    /// When the last beat went out, and whether it's still unanswered.
    sent: Option<Instant>,
    waiting: bool,
    /// Wall clock, Unix ms.
    heard_at: u64,
    longest_silence: u64,
}

impl Pulse {
    pub fn new(now_ms: u64) -> Self {
        Pulse {
            sent: None,
            waiting: false,
            heard_at: now_ms,
            longest_silence: 0,
        }
    }

    pub fn is_due(&self, now: Instant) -> bool {
        !self.waiting && self.sent.is_none_or(|s| now.duration_since(s) >= BEAT)
    }

    pub fn sent(&mut self, now: Instant) {
        self.sent = Some(now);
        self.waiting = true;
    }

    /// Something arrived. Returns the silence it ended, in ms.
    pub fn heard(&mut self, now_ms: u64) -> u64 {
        let silence = now_ms.saturating_sub(self.heard_at);
        self.heard_at = now_ms;
        self.waiting = false;
        self.longest_silence = self.longest_silence.max(silence);
        silence
    }

    pub fn is_dead(&self, now: Instant) -> bool {
        self.waiting
            && self
                .sent
                .is_some_and(|s| now.duration_since(s) >= ANSWER_WITHIN)
    }

    pub fn longest_silence(&self) -> u64 {
        self.longest_silence
    }
}

/// How long to wait before the `n`th try in a row (from 0) to reach a machine.
pub fn retry_after(n: u32) -> Duration {
    Duration::from_secs(match n {
        0 => 1,
        1 => 3,
        2 => 10,
        _ => 30,
    })
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn a_beat_is_due_at_once_then_every_interval() {
        let start = Instant::now();
        let mut p = Pulse::new(0);
        assert!(p.is_due(start));
        p.sent(start);
        assert!(!p.is_due(start + BEAT), "one is still unanswered");
        p.heard(10);
        assert!(!p.is_due(start + BEAT / 2));
        assert!(p.is_due(start + BEAT));
    }

    #[test]
    fn only_an_unanswered_beat_makes_a_line_dead() {
        let start = Instant::now();
        let mut p = Pulse::new(0);
        assert!(!p.is_dead(start + BEAT * 10));
        p.sent(start);
        assert!(!p.is_dead(start + ANSWER_WITHIN / 2));
        assert!(p.is_dead(start + ANSWER_WITHIN));
        p.heard(5);
        assert!(!p.is_dead(start + ANSWER_WITHIN));
    }

    #[test]
    fn the_longest_silence_is_kept() {
        let mut p = Pulse::new(1_000);
        assert_eq!(p.heard(31_000), 30_000);
        assert_eq!(p.heard(631_000), 600_000);
        p.heard(661_000);
        assert_eq!(p.longest_silence(), 600_000);
    }

    #[test]
    fn retries_slow_down_and_never_stop() {
        assert!(retry_after(0) < retry_after(1));
        assert_eq!(retry_after(3), retry_after(500));
    }
}
