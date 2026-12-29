//! One client's connection: the WebSocket handshake, the pairing check, then the
//! loop that reads requests and writes what the hub streams.
//!
//! Nothing is served until `greet` has let the client in. A peer can start agents with any prompt
//! on this machine, so everything else is refused, loudly, in the log: the
//! address that asked and why, never the token it offered.

use std::io::ErrorKind;
use std::net::TcpStream;
use std::sync::atomic::{AtomicBool, Ordering};
use std::sync::mpsc::{channel, Receiver, TryRecvError};
use std::sync::Arc;
use std::time::{Duration, Instant};

use tungstenite::protocol::WebSocketConfig;
use tungstenite::{Message, WebSocket};

use super::deadline::Deadline;
use super::greet::{greet, Guest, HELLO_WITHIN};
use super::handler::Handler;
use super::slots::Pending;
use crate::execution::peer::backend::{Access, Backend, Requester};
use crate::execution::peer::hub::Hub;
use crate::execution::peer::protocol::{parse_request, Event};

/// How often a connection checks that its token is still the server's, besides
/// before every request: rotating the token hangs up open connections.
const REVALIDATE: Duration = Duration::from_secs(1);
/// How often an idle connection looks for output to send. Reads wake it sooner.
const TICK: Duration = Duration::from_millis(25);
/// A client that won't take a frame for this long is gone.
const WRITE_WITHIN: Duration = Duration::from_secs(10);
/// The largest frame either way: a pasted file, not a download.
const MAX_FRAME: usize = 1024 * 1024;

pub(super) type Socket = WebSocket<Deadline>;

/// What every connection shares.
#[derive(Clone)]
pub struct Shared {
    pub backend: Arc<dyn Backend>,
    pub hub: Arc<Hub>,
    /// Set when the listener stops (Tailscale went, the setting was turned off).
    pub stop: Arc<AtomicBool>,
}

pub(super) fn send(ws: &mut Socket, event: &Event) -> Result<(), String> {
    // Our own events always serialize; the fallback only keeps this infallible.
    let text = serde_json::to_string(event).unwrap_or_else(|_| "{}".to_string());
    ws.send(Message::text(text)).map_err(|e| e.to_string())
}

/// Nothing has arrived yet. Interrupted is a computer that slept, not a lost connection.
fn is_idle(e: &tungstenite::Error) -> bool {
    matches!(e, tungstenite::Error::Io(io)
        if matches!(io.kind(), ErrorKind::WouldBlock | ErrorKind::TimedOut | ErrorKind::Interrupted))
}

/// Serve one accepted connection until it ends. Blocking: runs on its own thread.
pub fn serve(stream: TcpStream, shared: Shared, pending: Pending) {
    let who = stream
        .peer_addr()
        .map_or_else(|_| "unknown".to_string(), |a| a.ip().to_string());
    if stream.set_nonblocking(false).is_err()
        || stream.set_write_timeout(Some(WRITE_WITHIN)).is_err()
    {
        eprintln!("trace: peer server: couldn't set up a connection from {who}");
        return;
    }
    let config = WebSocketConfig {
        max_message_size: Some(MAX_FRAME),
        max_frame_size: Some(MAX_FRAME),
        ..WebSocketConfig::default()
    };
    let mut ws = match tungstenite::accept_with_config(
        Deadline {
            tcp: stream,
            until: Some(Instant::now() + HELLO_WITHIN),
        },
        Some(config),
    ) {
        Ok(ws) => ws,
        Err(e) => {
            eprintln!("trace: peer server: handshake with {who} failed: {e}");
            return;
        }
    };
    let Some(guest) = greet(&mut ws, &shared, &who, pending) else {
        return;
    };
    let name = guest.name.clone();
    eprintln!("trace: peer server: {name} paired from {who}");
    if let Access::Phone(id) = &guest.access {
        shared.backend.phone_here(id, true);
    }
    let why = run(&mut ws, &shared, &guest, who.clone());
    if let Access::Phone(id) = &guest.access {
        shared.backend.phone_here(id, false);
    }
    let _ = ws.close(None);
    eprintln!("trace: peer server: {name} from {who} left: {why}");
}

/// The paired loop. Returns why it ended, for the log.
fn run(ws: &mut Socket, shared: &Shared, guest: &Guest, address: String) -> String {
    let sub = shared.hub.subscribe();
    let (late_tx, late_rx) = channel::<Event>();
    let from = Requester {
        address,
        name: guest.name.clone(),
    };
    let mut handler = Handler::new(shared.backend.clone(), from, late_tx);
    if matches!(guest.access, Access::Phone(_)) {
        handler = handler.for_phone();
    }
    ws.get_mut().until = None;
    if ws.get_mut().tcp.set_read_timeout(Some(TICK)).is_err() {
        return "couldn't set a read timeout".to_string();
    }
    let mut checked = Instant::now();
    loop {
        if shared.stop.load(Ordering::Relaxed) {
            return "the server stopped listening".to_string();
        }
        if checked.elapsed() >= REVALIDATE {
            checked = Instant::now();
            if let Some(why) = unpaired(ws, shared, guest) {
                return why;
            }
        }
        match ws.read() {
            Ok(Message::Text(frame)) => {
                // The token is read afresh for every request.
                if let Some(why) = unpaired(ws, shared, guest) {
                    return why;
                }
                let out = match parse_request(&frame) {
                    Ok(env) => handler.handle(env),
                    Err((id, message)) => vec![Event::Error { id, message }],
                };
                if let Err(e) = write_all(ws, out) {
                    return format!("write failed: {e}");
                }
            }
            Ok(Message::Close(_)) => return "closed by the client".to_string(),
            Ok(Message::Binary(_)) => {
                let e = Event::Error {
                    id: None,
                    message: "Frames are JSON text.".to_string(),
                };
                if write_all(ws, vec![e]).is_err() {
                    return "write failed".to_string();
                }
            }
            Ok(_) => {}
            Err(e) if is_idle(&e) => {}
            Err(tungstenite::Error::ConnectionClosed | tungstenite::Error::AlreadyClosed) => {
                return "closed".to_string();
            }
            Err(e) => return format!("read failed: {e}"),
        }
        // Spawn answers, then whatever the agents printed since the last tick.
        let mut out = drain(&late_rx);
        loop {
            match sub.rx.try_recv() {
                Ok(event) => out.extend(handler.live(event)),
                Err(TryRecvError::Empty) => break,
                Err(TryRecvError::Disconnected) => return "fell behind, dropped".to_string(),
            }
        }
        out.extend(handler.due());
        if let Err(e) = write_all(ws, out) {
            return format!("write failed: {e}");
        }
        // Answers to pings the read queued.
        match ws.flush() {
            Err(e) if !is_idle(&e) => return format!("write failed: {e}"),
            _ => {}
        }
    }
}

/// Whether the token this client came in with still lets it in, as what it was. If not
/// (it was rotated, the phone was removed, its switch went off) the client is told and
/// the reason returned, which ends the connection.
fn unpaired(ws: &mut Socket, shared: &Shared, guest: &Guest) -> Option<String> {
    if shared.backend.access(&guest.token).as_ref() == Ok(&guest.access) {
        return None;
    }
    let _ = send(
        ws,
        &Event::Refused {
            reason: "Not paired with this trace any more.".to_string(),
        },
    );
    Some("it isn't paired any more".to_string())
}

fn drain(rx: &Receiver<Event>) -> Vec<Event> {
    std::iter::from_fn(|| rx.try_recv().ok()).collect()
}

fn write_all(ws: &mut Socket, events: Vec<Event>) -> Result<(), String> {
    for event in &events {
        send(ws, event)?;
    }
    Ok(())
}
