//! `phone.rs` where there's no Android: this crate's tests, on a computer.

/// Nothing to ask for, so nothing locks.
pub const HAS_SCREEN_LOCK: Option<bool> = Some(false);

pub fn stay(_: Option<&str>) {}
pub fn raise(_: &str, _: &str, _: &str, _: bool) {}
pub fn lower(_: &str) {}
pub fn name() -> String {
    "Phone".to_string()
}
pub fn log(text: &str) {
    eprintln!("trace-mobile: {text}");
}
