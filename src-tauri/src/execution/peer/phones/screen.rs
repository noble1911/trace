//! A terminal's history as a phone gets it: the recent part, in a few frames rather than
//! one for each write the agent made.

use base64::engine::general_purpose::STANDARD;
use base64::Engine;

use crate::execution::peer::backend::Replay;

/// Base64 sent at most: a few hundred screens' worth, and a moment on mobile data.
const MAX_REPLAY: usize = 512 * 1024;
/// Bytes joined into one frame. A frame may be 1 MB (`server::connection`).
const MAX_JOINED: usize = 192 * 1024;

/// `replay` cut to its newest part and joined up. Cutting it means starting over, the
/// same as history the server no longer has.
pub fn fit(mut replay: Replay) -> Replay {
    let mut size = 0;
    let kept = replay
        .chunks
        .iter()
        .rev()
        .take_while(|(_, data)| {
            size += data.len();
            size <= MAX_REPLAY
        })
        .count();
    let cut = replay.chunks.len() - kept;
    replay.reset |= cut > 0;
    let mut joined: Vec<(u64, Vec<u8>)> = Vec::new();
    for (seq, data) in replay.chunks.drain(..).skip(cut) {
        // Always base64: this trace encoded it.
        let bytes = STANDARD.decode(data).unwrap_or_default();
        match joined.last_mut() {
            Some((last, held)) if held.len() + bytes.len() <= MAX_JOINED => {
                *last = seq;
                held.extend(bytes);
            }
            _ => joined.push((seq, bytes)),
        }
    }
    replay.chunks = joined
        .into_iter()
        .map(|(seq, bytes)| (seq, STANDARD.encode(bytes)))
        .collect();
    replay
}

#[cfg(test)]
mod tests {
    use super::*;

    fn replay(chunks: Vec<(u64, String)>) -> Replay {
        Replay {
            reset: false,
            cols: 100,
            rows: 30,
            last_seq: chunks.last().map_or(0, |c| c.0),
            chunks,
        }
    }

    #[test]
    fn small_writes_are_joined_whatever_their_padding() {
        let out = fit(replay(vec![
            (1, STANDARD.encode("a")),
            (2, STANDARD.encode("bc")),
        ]));
        assert_eq!(out.chunks, [(2, STANDARD.encode("abc"))]);
        assert!(!out.reset);
    }

    #[test]
    fn a_long_history_starts_over_with_its_newest_part() {
        let chunk = "x".repeat(60 * 1024);
        let all = (1..=20).map(|s| (s, STANDARD.encode(&chunk))).collect();
        let out = fit(replay(all));
        assert!(out.reset);
        assert_eq!(out.chunks.last().map(|c| c.0), Some(20));
        let sent: usize = out.chunks.iter().map(|c| c.1.len()).sum();
        assert!(sent <= MAX_REPLAY && sent > MAX_REPLAY / 2, "{sent}");
        assert!(out.chunks.iter().all(|c| c.1.len() < 512 * 1024));
    }
}
