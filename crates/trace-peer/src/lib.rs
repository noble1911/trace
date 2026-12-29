//! What two traces, or a phone and a trace, say to each other over Tailscale, and
//! the client side of saying it. Used by the desktop (`src-tauri`) and the phone app
//! (`mobile/src-tauri`): nothing here knows about Tauri, a renderer or an OS.
//!
//! - `protocol`, `agents`, `alert`, `capabilities`, `features`: the messages.
//! - `code`: the pairing code, and which addresses a token may be sent to.
//! - `link`, `ws`, `connect`: opening a connection and getting past `hello`.

pub mod agents;
pub mod alert;
pub mod capabilities;
pub mod code;
pub mod connect;
pub mod features;
pub mod link;
pub mod protocol;
mod steady;
pub mod ws;
