//! Pairing two traces. The server keeps one token; a client that has it can
//! connect. The user moves it across as a pairing code, a single line to paste
//! now and to scan as a QR code from the mobile apps later.
//!
//! Both sides keep what they know in user-only (`0600`) files, like the tracker
//! credentials. Tokens never cross to the renderer and are never logged: the
//! renderer sees a [`PeerSummary`], never a [`PairedPeer`].

use std::path::PathBuf;

use serde::{Deserialize, Serialize};
use uuid::Uuid;

use crate::claude::render_bridge::constant_time_eq;
use crate::helpers::persist::{self, Style};
use crate::helpers::trace_dir;

use trace_peer::code::well_formed;
pub use trace_peer::code::PairingCode;

/// A fresh token: two v4 UUIDs, 244 random bits, as 64 hex digits.
pub(super) fn new_token() -> String {
    format!("{}{}", Uuid::new_v4().simple(), Uuid::new_v4().simple())
}

// ---- server side ------------------------------------------------------------

#[derive(Serialize, Deserialize, Default)]
struct ServerFile {
    token: Option<String>,
}

fn server_file() -> PathBuf {
    trace_dir().join("peer-server.json")
}

/// This trace's pairing token, made the first time it's asked for.
pub fn server_token() -> Result<String, String> {
    persist::update(&server_file(), Style::Compact, |f: &mut ServerFile| {
        f.token.get_or_insert_with(new_token).clone()
    })
}

/// Replace the token. Every paired client has to pair again.
pub fn rotate_server_token() -> Result<String, String> {
    persist::update(&server_file(), Style::Compact, |f: &mut ServerFile| {
        let token = new_token();
        f.token = Some(token.clone());
        token
    })
}

/// Whether a client's `Hello` carries this server's token.
pub fn accepts(expected: &str, given: &str) -> bool {
    well_formed(given) && constant_time_eq(expected.as_bytes(), given.as_bytes())
}

// ---- client side ------------------------------------------------------------

/// A server this trace has paired with. Holds its token, so it stays Rust-side.
#[derive(Serialize, Deserialize, Clone, Debug, PartialEq, Eq)]
#[serde(rename_all = "camelCase")]
pub struct PairedPeer {
    /// Ours, so the user can rename it without re-pairing.
    pub id: String,
    /// The server's host name, from its `Welcome`.
    pub name: String,
    pub address: String,
    pub token: String,
}

/// A paired peer as the renderer sees it: no token.
#[derive(Serialize, Clone, Debug, PartialEq, Eq)]
#[serde(rename_all = "camelCase")]
pub struct PeerSummary {
    pub id: String,
    pub name: String,
    pub address: String,
}

impl From<&PairedPeer> for PeerSummary {
    fn from(p: &PairedPeer) -> Self {
        PeerSummary {
            id: p.id.clone(),
            name: p.name.clone(),
            address: p.address.clone(),
        }
    }
}

fn peers_file() -> PathBuf {
    trace_dir().join("peers.json")
}

/// Every paired peer, tokens included: for the client connecting to them.
pub fn paired_peers() -> Vec<PairedPeer> {
    persist::read_or_log(&peers_file())
}

/// Remember a peer, replacing one already paired at the same address.
pub fn save_peer(code: &PairingCode, name: &str) -> Result<PeerSummary, String> {
    persist::update(
        &peers_file(),
        Style::Pretty,
        |peers: &mut Vec<PairedPeer>| upsert(peers, code, name),
    )
}

/// Forget a peer. Its server keeps running and keeps its token.
pub fn remove_peer(id: &str) -> Result<(), String> {
    persist::update(
        &peers_file(),
        Style::Pretty,
        |peers: &mut Vec<PairedPeer>| {
            peers.retain(|p| p.id != id);
        },
    )
}

fn upsert(peers: &mut Vec<PairedPeer>, code: &PairingCode, name: &str) -> PeerSummary {
    let id = peers
        .iter()
        .find(|p| p.address == code.address)
        .map(|p| p.id.clone())
        .unwrap_or_else(|| Uuid::new_v4().to_string());
    peers.retain(|p| p.address != code.address);
    let peer = PairedPeer {
        id,
        name: name.to_string(),
        address: code.address.clone(),
        token: code.token.clone(),
    };
    let summary = PeerSummary::from(&peer);
    peers.push(peer);
    summary
}

#[cfg(test)]
#[path = "pairing_tests.rs"]
mod tests;
