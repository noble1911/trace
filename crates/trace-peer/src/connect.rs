//! Opening a paired peer's server and saying hello, and the checks a session
//! needs before it asks that machine to run anything. Every failure is a
//! sentence a person can act on, since it lands in the session's terminal or in
//! a tool's error.

use std::time::{Duration, Instant};

use super::link::{Connector, Link, LinkError};
use crate::capabilities::ServerCapabilities;
use crate::code::{is_tailnet_host, PhoneCode, OUTSIDE_TAILNET};
use crate::protocol::{Event, Request, PROTOCOL_VERSION};

const HELLO_WITHIN: Duration = Duration::from_secs(6);

/// Who we are to the server, for its log. Not a secret, not the user's name.
fn client_name() -> String {
    format!("trace ({})", std::env::consts::OS)
}

/// A paired peer as the client uses it. Holds the token: never log it.
#[derive(Clone)]
pub struct Peer {
    pub id: String,
    pub name: String,
    pub address: String,
    pub token: String,
}

/// Open `peer`'s server and get past `hello`. Returns the live link and what
/// the server says it can do.
pub fn open(
    connector: &dyn Connector,
    peer: &Peer,
) -> Result<(Box<dyn Link>, ServerCapabilities), String> {
    let hello = Request::Hello {
        protocol: PROTOCOL_VERSION,
        token: peer.token.clone(),
        client_name: client_name(),
    };
    greet(
        connector,
        &peer.name,
        &peer.address,
        &hello,
        |event| match event {
            Event::Welcome { capabilities } => Some(Ok(capabilities)),
            Event::Refused { reason } => Some(Err(format!(
                "{} refused this trace: {reason} Pair again in Settings if the token changed.",
                peer.name
            ))),
            _ => None,
        },
    )
}

/// Trade the one-use code a trace is showing for this phone's own key.
pub fn pair_phone(
    connector: &dyn Connector,
    code: &PhoneCode,
    phone_name: &str,
    device_id: &str,
) -> Result<String, String> {
    let ask = Request::Pair {
        protocol: PROTOCOL_VERSION,
        code: code.code.clone(),
        client_name: phone_name.to_string(),
        device_id: device_id.to_string(),
    };
    let (mut link, key) = greet(
        connector,
        "that computer",
        &code.address,
        &ask,
        |event| match event {
            Event::Paired { key } => Some(Ok(key)),
            Event::Refused { reason } => Some(Err(reason)),
            _ => None,
        },
    )?;
    link.close();
    Ok(key)
}

/// Open `address`, say `first`, and wait for the event that settles it.
fn greet<T>(
    connector: &dyn Connector,
    name: &str,
    address: &str,
    first: &Request,
    settles: impl Fn(Event) -> Option<Result<T, String>>,
) -> Result<(Box<dyn Link>, T), String> {
    // Saved peers were never checked: a hand-edited `peers.json` must not send
    // the token to a host outside the tailnet.
    let host = address.rsplit_once(':').map_or(address, |(h, _)| h);
    if !is_tailnet_host(host) {
        return Err(format!("{name}: {OUTSIDE_TAILNET}"));
    }
    let mut link = connector
        .connect(address)
        .map_err(|e| format!("Can't reach {name}: {e}"))?;
    if let Err(e) = link.send(first, Some(1)) {
        link.close();
        return Err(format!("Can't reach {name}: {e}"));
    }
    let until = Instant::now() + HELLO_WITHIN;
    loop {
        let left = until.saturating_duration_since(Instant::now());
        if left.is_zero() {
            link.close();
            return Err(format!("{name} didn't answer hello."));
        }
        match link.recv(left) {
            Ok(Some(event)) => match settles(event) {
                Some(Ok(settled)) => return Ok((link, settled)),
                Some(Err(why)) => {
                    link.close();
                    return Err(why);
                }
                None => {}
            },
            Ok(None) => {}
            Err(LinkError::Unreachable(e) | LinkError::Lost(e)) => {
                link.close();
                return Err(format!("Lost {name} during hello: {e}"));
            }
        }
    }
}

/// Whether `caps` can take a session of `cli` in `repo`: the agent is installed
/// there, it has the repo, and its window is open (agent tools run in the
/// server's renderer, which reports itself as `features.agentTools`).
pub fn check(
    caps: &ServerCapabilities,
    peer_name: &str,
    cli: &str,
    repo: &str,
) -> Result<(), String> {
    if !caps.agents.iter().any(|a| a == cli) {
        return Err(format!("{peer_name} can't run {cli}."));
    }
    if !caps.repos.iter().any(|r| r.name == repo) {
        let have: Vec<&str> = caps.repos.iter().map(|r| r.name.as_str()).collect();
        return Err(format!(
            "{peer_name} doesn't have the repository {repo}. It has: {}.",
            if have.is_empty() {
                "none".to_string()
            } else {
                have.join(", ")
            }
        ));
    }
    if !caps.features.agent_tools {
        return Err(format!(
            "{peer_name}'s trace window is closed: its agents need it open. Open trace there and try again."
        ));
    }
    Ok(())
}
