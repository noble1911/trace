//! Another trace as a host, reached over Tailscale. The server is a full trace:
//! worktrees, hooks, agent tools and transcripts all run there as they do
//! locally, and only the screen and keystrokes travel (`protocol`).

pub mod app_backend;
pub mod backend;
pub mod client;
pub mod discovery;
pub mod hub;
pub mod pairing;
pub mod phone_backend;
pub mod phones;
pub mod probe;
pub mod publish;
pub mod server;
pub mod settings;
pub mod supervisor;
pub mod tailscale;

/// Shared with the phone app, so the two can't drift apart.
pub use trace_peer::{capabilities, protocol};
