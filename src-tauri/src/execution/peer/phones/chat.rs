//! A conversation as a phone gets it: the last rows first, and older ones as it scrolls
//! back, each page small enough for one frame.

use serde_json::Value;

/// A page stops growing here. A frame may be 1 MB (`server::connection`, `trace_peer::ws`).
const MAX_PAGE: usize = 512 * 1024;
/// A row longer than this has its long texts cut: a diff can hold two whole files.
const MAX_ROW: usize = 128 * 1024;
/// What a cut text keeps.
const KEPT: usize = 8 * 1024;

pub struct Page {
    /// Oldest first.
    pub rows: Vec<Value>,
    /// Whether there are rows before these.
    pub more: bool,
}

/// The last `limit` of `rows` (in `seq` order) that come before `before`.
pub fn page<T: serde::Serialize>(
    rows: &[T],
    seq: impl Fn(&T) -> u64,
    before: Option<u64>,
    limit: usize,
) -> Page {
    let end = before.map_or(rows.len(), |b| rows.partition_point(|r| seq(r) < b));
    page_to(rows, end, limit)
}

/// The last `limit` of the first `end` of `rows`.
pub fn page_to<T: serde::Serialize>(rows: &[T], end: usize, limit: usize) -> Page {
    let mut taken = Vec::new();
    let mut size = 0;
    for row in rows[..end].iter().rev().take(limit.max(1)) {
        let (value, len) = sendable(row);
        if size + len > MAX_PAGE && !taken.is_empty() {
            break;
        }
        size += len;
        taken.push(value);
    }
    taken.reverse();
    Page {
        more: taken.len() < end,
        rows: taken,
    }
}

/// All of `rows`, in as many pages as they need.
pub fn frames<T: serde::Serialize>(rows: &[T]) -> Vec<Vec<Value>> {
    let mut frames = Vec::new();
    let mut size = 0;
    for row in rows {
        let (value, len) = sendable(row);
        if frames.is_empty() || size + len > MAX_PAGE {
            frames.push(Vec::new());
            size = 0;
        }
        size += len;
        if let Some(frame) = frames.last_mut() {
            frame.push(value);
        }
    }
    frames
}

/// A row as JSON, with long texts cut if it's too big to send, and its length.
pub fn sendable(row: &impl serde::Serialize) -> (Value, usize) {
    let mut value = serde_json::to_value(row).unwrap_or_default();
    let len = value.to_string().len();
    if len <= MAX_ROW {
        return (value, len);
    }
    cut(&mut value);
    let len = value.to_string().len();
    (value, len)
}

fn cut(value: &mut Value) {
    match value {
        Value::String(s) if s.len() > KEPT => {
            let kept: String = s.chars().take(KEPT / 4).collect();
            *s = format!("{kept}\n… (the rest is on the computer)");
        }
        Value::Array(items) => items.iter_mut().for_each(cut),
        Value::Object(map) => map.values_mut().for_each(cut),
        _ => {}
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    use serde_json::json;

    fn rows(n: u64, text: &str) -> Vec<Value> {
        (1..=n).map(|s| json!({ "seq": s, "text": text })).collect()
    }

    fn seqs(page: &Page) -> Vec<u64> {
        page.rows.iter().map(seq).collect()
    }

    fn seq(v: &Value) -> u64 {
        v["seq"].as_u64().unwrap_or(0)
    }

    #[test]
    fn a_page_is_the_newest_rows_and_the_next_carries_on_before_it() {
        let all = rows(5, "x");
        let last = page(&all, seq, None, 2);
        assert_eq!(seqs(&last), [4, 5]);
        assert!(last.more);
        let first = page(&all, seq, Some(4), 10);
        assert_eq!(seqs(&first), [1, 2, 3]);
        assert!(!first.more);
        assert!(page(&all, seq, Some(1), 10).rows.is_empty());
    }

    #[test]
    fn a_page_stays_inside_a_frame_and_always_has_a_row() {
        let all = rows(20, &"x".repeat(100 * 1024));
        let last = page(&all, seq, None, 20);
        assert!(last.more && last.rows.len() < 6, "{}", last.rows.len());
        let huge = rows(2, &"é".repeat(2 * 1024 * 1024));
        let cut = page(&huge, seq, None, 1);
        assert_eq!(seqs(&cut), [2]);
        assert!(cut.rows[0].to_string().len() < MAX_ROW);
    }

    #[test]
    fn rows_that_dont_fit_one_frame_go_in_several_in_order() {
        assert!(frames::<Value>(&[]).is_empty());
        let sent = frames(&rows(12, &"x".repeat(100 * 1024)));
        assert!(sent.len() > 1);
        assert!(sent
            .iter()
            .all(|f| Value::from(f.clone()).to_string().len() < 600 * 1024));
        let order: Vec<u64> = sent.iter().flatten().map(seq).collect();
        assert_eq!(order, (1..=12).collect::<Vec<_>>());
    }
}
