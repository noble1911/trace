//! A connection's first message: `hello` with a token that lets it in, or a phone's
//! `pair` with the one-use code on show. Anything else, and anything wrong, is refused:
//! logged with the address that asked and why, never with what it offered.

use std::time::{Duration, Instant};

use tungstenite::Message;

use super::connection::{send, Shared, Socket};
use super::slots::{Paired, Pending};
use crate::execution::peer::backend::{Access, NewPhone};
use crate::execution::peer::protocol::{parse_request, Event, Request, PROTOCOL_VERSION};

/// How long a new connection has for the handshake and its first message together.
pub const HELLO_WITHIN: Duration = Duration::from_secs(5);
/// A refused client waits before it learns so, which blunts guessing.
const REFUSAL_DELAY: Duration = Duration::from_millis(300);

/// A client that was let in.
pub struct Guest {
    pub name: String,
    pub token: String,
    pub access: Access,
    /// Its place among the paired clients, given back when it leaves.
    _place: Paired,
}

/// Why a client wasn't let in.
struct Refusal {
    log: String,
    /// What it's told.
    reason: String,
}

fn refusal(log: impl Into<String>, reason: impl Into<String>) -> Refusal {
    Refusal {
        log: log.into(),
        reason: reason.into(),
    }
}

/// A name a client gave itself, fit for a log line.
fn tidy(name: &str) -> String {
    name.chars()
        .filter(|c| !c.is_control())
        .take(40)
        .collect::<String>()
}

/// Wait for the first message and act on it. The client, when it is let in.
pub fn greet(ws: &mut Socket, shared: &Shared, who: &str, pending: Pending) -> Option<Guest> {
    let deadline = Instant::now() + HELLO_WITHIN;
    let frame = loop {
        match ws.read() {
            Ok(Message::Text(t)) => break t,
            Ok(Message::Ping(_) | Message::Pong(_)) if Instant::now() < deadline => {}
            Ok(_) | Err(_) => {
                eprintln!("trace: peer server: refused {who}: no hello");
                return None;
            }
        }
    };
    let outcome = match parse_request(&frame).map(|env| env.request) {
        Ok(Request::Hello {
            protocol,
            token,
            client_name,
        }) => admit(shared, protocol, token, &client_name, pending).map(Some),
        Ok(Request::Pair {
            protocol,
            code,
            client_name,
            device_id,
        }) => {
            let phone = NewPhone {
                code,
                device_id,
                name: client_name,
            };
            pair(ws, shared, protocol, phone, who).map(|()| None)
        }
        _ => Err(refusal(
            "first message wasn't hello",
            "Pair first: say hello.",
        )),
    };
    match outcome {
        Ok(Some(guest)) => {
            let mut capabilities = shared.backend.capabilities();
            capabilities.phone = matches!(guest.access, Access::Phone(_));
            send(ws, &Event::Welcome { capabilities }).ok()?;
            Some(guest)
        }
        Ok(None) => None,
        Err(Refusal { log, reason }) => {
            eprintln!("trace: peer server: refused {who}: {log}");
            std::thread::sleep(REFUSAL_DELAY);
            let _ = send(ws, &Event::Refused { reason });
            let _ = ws.close(None);
            let _ = ws.flush();
            None
        }
    }
}

fn speaks(protocol: u32) -> Result<(), Refusal> {
    if protocol == PROTOCOL_VERSION {
        return Ok(());
    }
    Err(refusal(
        format!("protocol {protocol}, this trace speaks {PROTOCOL_VERSION}"),
        format!("This trace speaks protocol {PROTOCOL_VERSION}."),
    ))
}

fn admit(
    shared: &Shared,
    protocol: u32,
    token: String,
    name: &str,
    pending: Pending,
) -> Result<Guest, Refusal> {
    let access = shared
        .backend
        .access(&token)
        .map_err(|why| refusal(why, "Not paired with this trace."))?;
    speaks(protocol)?;
    let place = pending.promote().ok_or_else(|| {
        refusal(
            "too many paired clients",
            "Too many computers are connected.",
        )
    })?;
    Ok(Guest {
        name: tidy(name),
        token,
        access,
        _place: place,
    })
}

/// Give a new phone its key. The connection ends here: it says hello with the key next.
fn pair(
    ws: &mut Socket,
    shared: &Shared,
    protocol: u32,
    phone: NewPhone,
    who: &str,
) -> Result<(), Refusal> {
    speaks(protocol)?;
    let name = tidy(&phone.name);
    let key = shared
        .backend
        .pair_phone(phone)
        .map_err(|reason| refusal("a phone's code didn't work", reason))?;
    eprintln!("trace: peer server: gave {name} at {who} a key");
    let _ = send(ws, &Event::Paired { key });
    let _ = ws.close(None);
    let _ = ws.flush();
    Ok(())
}
