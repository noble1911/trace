//! One machine's connection, kept up for as long as it's wanted: connect, say hello,
//! follow its agents, carry what the screens ask, and start again when the line drops.
//! Blocking, on its own thread. It reports through a [`Sink`] and knows nothing about
//! Tauri or Android, so it runs in tests against a scripted machine.

use std::time::{Duration, Instant, SystemTime, UNIX_EPOCH};

use trace_peer::agents::AgentEntry;
use trace_peer::connect::{open, Peer};
use trace_peer::link::{Connector, Link};
use trace_peer::protocol::{Alert, Event, Request};

use crate::asks::Asks;
use crate::follow::{Agents, Change};
use crate::pulse::{retry_after, Pulse};
use crate::wake::Wake;

/// How often the loop looks up from reading: to send a beat, or to stop.
const TICK: Duration = Duration::from_secs(1);
/// The same while someone is looking at the app, so what they tap goes out at once.
const QUICK_TICK: Duration = Duration::from_millis(40);

pub fn now_ms() -> u64 {
    SystemTime::now()
        .duration_since(UNIX_EPOCH)
        .map_or(0, |d| d.as_millis() as u64)
}

/// Who hears about a line.
pub trait Sink {
    fn connecting(&self);
    fn connected(&self, machine: &str);
    /// It dropped, or never opened. It will be tried again.
    fn down(&self, why: &str);
    fn agents(&self, agents: &[AgentEntry]);
    /// Something arrived after `silence` ms; `longest` is the longest yet.
    fn heard(&self, silence: u64, longest: u64);
    /// The last alert this machine sent that was shown (0 for none).
    fn last_alert(&self) -> u64;
    /// Show an alert, and remember its number.
    fn alert(&self, alert: Alert);
    /// These agents aren't waiting on anyone now: take down what was shown about them.
    fn settled(&self, workspace_ids: &[String]);
    /// Part of a conversation or terminal a screen has open.
    fn chat(&self, event: &Event);
}

/// Keep `peer`'s line up until `wake` is stopped.
pub fn keep(connector: &dyn Connector, peer: &Peer, sink: &dyn Sink, asks: &Asks, wake: &Wake) {
    let mut tries = 0;
    while !wake.stopped() {
        sink.connecting();
        match open(connector, peer) {
            Ok((mut link, caps)) => {
                tries = 0;
                wake.settle();
                asks.open();
                sink.connected(&caps.name);
                let why = follow(&mut *link, sink, asks, wake);
                asks.close();
                link.close();
                if wake.stopped() {
                    return;
                }
                sink.down(&why);
            }
            Err(why) => sink.down(&why),
        }
        let nudged = wake.pause(retry_after(tries));
        tries = if nudged { 0 } else { tries + 1 };
    }
}

/// Follow an open line until it ends. Returns why it did.
fn follow(link: &mut dyn Link, sink: &dyn Sink, asks: &Asks, wake: &Wake) -> String {
    let since = sink.last_alert();
    for ask in [Request::Agents, Request::Alerts { since }] {
        if let Err(e) = link.send(&ask, None) {
            return e.to_string();
        }
    }
    let mut agents = Agents::default();
    let mut pulse = Pulse::new(now_ms());
    while !wake.stopped() {
        if pulse.is_dead(Instant::now()) {
            return "It stopped answering.".to_string();
        }
        if pulse.is_due(Instant::now()) {
            // Any answer will do; this one is short.
            if let Err(e) = link.send(&Request::List, None) {
                return e.to_string();
            }
            pulse.sent(Instant::now());
        }
        while let Some((id, request)) = asks.next() {
            if let Err(e) = link.send(&request, Some(id)) {
                return e.to_string();
            }
        }
        let tick = if asks.is_watched() { QUICK_TICK } else { TICK };
        let event = match link.recv(tick) {
            Ok(Some(event)) => event,
            Ok(None) => continue,
            Err(e) => return e.to_string(),
        };
        let silence = pulse.heard(now_ms());
        sink.heard(silence, pulse.longest_silence());
        if let Change::List { settled } = agents.apply(&event) {
            sink.settled(&settled);
            sink.agents(agents.all());
            continue;
        }
        // Rows before the answer they came with, so a screen told its chat is open has it.
        if is_shown(&event) {
            sink.chat(&event);
        }
        asks.settle(&event);
        match event {
            Event::Alert(alert) => sink.alert(alert),
            Event::Refused { reason } => return reason,
            _ => {}
        }
    }
    "Stopped.".to_string()
}

/// Whether an event is for whichever screen has its agent open.
fn is_shown(event: &Event) -> bool {
    matches!(
        event,
        Event::Chat { .. }
            | Event::ChatInfo { .. }
            | Event::Transcript { .. }
            | Event::Attached { .. }
            | Event::Screen { .. }
            | Event::Output { .. }
    )
}

#[cfg(test)]
#[path = "line_tests.rs"]
mod tests;
