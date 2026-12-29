//! The code a new phone scans: good once, for a few minutes, and only in memory. The
//! phone trades it for its own key (`keys`), so a photo of the screen is no use later.

use std::time::{Duration, Instant};

use parking_lot::Mutex;
use qrcodegen::{QrCode, QrCodeEcc};
use serde::Serialize;

use crate::claude::render_bridge::constant_time_eq;
use crate::execution::peer::pairing::new_token;

/// How long a code is good for.
pub const GOOD_FOR: Duration = Duration::from_secs(5 * 60);

/// The one code that works now, if any.
#[derive(Default)]
pub struct OneUse(Mutex<Option<(String, Instant)>>);

impl OneUse {
    /// Make a code, replacing the last.
    pub fn issue(&self, now: Instant) -> String {
        let code = new_token();
        *self.0.lock() = Some((code.clone(), now + GOOD_FOR));
        code
    }

    /// Use `given` up. False when it isn't the code, or its time has passed.
    pub fn redeem(&self, given: &str, now: Instant) -> bool {
        let mut current = self.0.lock();
        let good = current.as_ref().is_some_and(|(code, until)| {
            now < *until && constant_time_eq(code.as_bytes(), given.as_bytes())
        });
        if good {
            *current = None;
        }
        good
    }

    pub fn cancel(&self) {
        *self.0.lock() = None;
    }
}

/// A QR code to draw: an SVG path of its dark modules, in a `size`×`size` box that
/// includes the quiet border a reader needs.
#[derive(Serialize, Clone, Debug, PartialEq, Eq)]
pub struct Qr {
    pub size: i32,
    pub path: String,
}

const BORDER: i32 = 4;

pub fn qr(text: &str) -> Result<Qr, String> {
    let code = QrCode::encode_text(text, QrCodeEcc::Medium)
        .map_err(|_| "Couldn't draw the code.".to_string())?;
    let mut path = String::new();
    for y in 0..code.size() {
        let mut x = 0;
        while x < code.size() {
            let start = x;
            while code.get_module(x, y) {
                x += 1;
            }
            if x > start {
                let w = x - start;
                path += &format!("M{} {}h{w}v1h-{w}z", start + BORDER, y + BORDER);
            }
            x += 1;
        }
    }
    Ok(Qr {
        size: code.size() + 2 * BORDER,
        path,
    })
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn a_code_works_once() {
        let (codes, now) = (OneUse::default(), Instant::now());
        let code = codes.issue(now);
        assert!(!codes.redeem("something else", now));
        assert!(codes.redeem(&code, now));
        assert!(!codes.redeem(&code, now));
    }

    #[test]
    fn a_code_stops_working_when_its_time_passes_or_another_is_made() {
        let (codes, now) = (OneUse::default(), Instant::now());
        let late = codes.issue(now);
        assert!(!codes.redeem(&late, now + GOOD_FOR));
        let old = codes.issue(now);
        let new = codes.issue(now);
        assert!(!codes.redeem(&old, now));
        codes.cancel();
        assert!(!codes.redeem(&new, now));
    }

    #[test]
    fn the_drawing_has_a_border_and_starts_with_the_corner_square() {
        let qr = qr("trace-phone:100.64.0.1:47821/abc").expect("draws");
        assert!(qr.path.starts_with("M4 4h7v1h-7z"), "{}", &qr.path[..20]);
        assert!(qr.size > 21 + 8);
    }
}
