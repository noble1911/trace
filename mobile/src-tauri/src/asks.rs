//! What the screens ask of one machine: queued here, sent by its line's own thread, and
//! answered when the machine says how it went. Nothing waits for a machine that isn't
//! connected, so a message can't go out long after it was typed.

use std::collections::{HashMap, VecDeque};
use std::sync::atomic::{AtomicBool, AtomicU64, Ordering};
use std::sync::mpsc::{channel, Receiver, Sender};

use parking_lot::Mutex;
use serde_json::Value;
use trace_peer::protocol::{Event, Request};

/// Null when there was nothing to say but that it worked.
type Answer = Result<Value, String>;

/// How a computer whose trace doesn't know a request answers it.
const UNKNOWN: &str = "Not a request this trace";

#[derive(Default)]
struct State {
    up: bool,
    queue: VecDeque<(u64, Request)>,
    waiting: HashMap<u64, Sender<Answer>>,
}

#[derive(Default)]
pub struct Asks {
    state: Mutex<State>,
    last: AtomicU64,
    /// Someone is looking at the app, so the line answers quickly rather than cheaply.
    watched: AtomicBool,
}

/// What a screen may ask for. The rest of the protocol is the line's own business.
pub fn is_allowed(request: &Request) -> bool {
    matches!(
        request,
        Request::OpenChat { .. }
            | Request::ChatBefore { .. }
            | Request::CloseChat { .. }
            | Request::Send { .. }
            | Request::Answer { .. }
            | Request::Choose { .. }
            | Request::Interrupt { .. }
            | Request::Start { .. }
            | Request::Stop { .. }
            | Request::Places
            | Request::NewSession { .. }
            | Request::Boards
            | Request::Board { .. }
            | Request::Card { .. }
            | Request::MoveCard { .. }
            | Request::StartCard { .. }
            | Request::AddCard { .. }
    )
}

impl Asks {
    /// Queue `request`. The receiver hears once how it went.
    pub fn ask(&self, request: Request) -> Result<Receiver<Answer>, String> {
        let (tell, told) = channel();
        let mut state = self.state.lock();
        if !state.up {
            return Err("Not connected to that computer.".to_string());
        }
        let id = self.last.fetch_add(1, Ordering::Relaxed) + 1;
        if matches!(request, Request::CloseChat { .. }) {
            // The one request a machine doesn't answer.
            let _ = tell.send(Ok(Value::Null));
        } else {
            state.waiting.insert(id, tell);
        }
        state.queue.push_back((id, request));
        Ok(told)
    }

    /// The next request to send.
    pub fn next(&self) -> Option<(u64, Request)> {
        self.state.lock().queue.pop_front()
    }

    /// Pass on an event's answer, if it is one.
    pub fn settle(&self, event: &Event) {
        let (id, answer) = match event {
            Event::Done { id } | Event::Chat { id: Some(id), .. } => (*id, Ok(Value::Null)),
            Event::Reply { id, data } => (*id, Ok(data.clone())),
            Event::Error {
                id: Some(id),
                message,
            } if message.starts_with(UNKNOWN) => (
                *id,
                Err("That computer needs a newer trace for this.".to_string()),
            ),
            Event::Error {
                id: Some(id),
                message,
            } => (*id, Err(message.clone())),
            _ => return,
        };
        if let Some(tell) = self.state.lock().waiting.remove(&id) {
            let _ = tell.send(answer);
        }
    }

    pub fn open(&self) {
        self.state.lock().up = true;
    }

    /// The line is gone. Whatever was asked may or may not have been done.
    pub fn close(&self) {
        let mut state = self.state.lock();
        state.up = false;
        state.queue.clear();
        for (_, tell) in state.waiting.drain() {
            let _ = tell.send(Err(
                "The connection dropped. Check before trying again.".into()
            ));
        }
    }

    pub fn watch(&self, on: bool) {
        self.watched.store(on, Ordering::Relaxed);
    }

    pub fn is_watched(&self) -> bool {
        self.watched.load(Ordering::Relaxed)
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    fn stop() -> Request {
        Request::Stop {
            workspace_id: "a".into(),
        }
    }

    #[test]
    fn each_answer_reaches_the_one_who_asked() {
        let asks = Asks::default();
        asks.open();
        let (first, second) = (asks.ask(stop()).unwrap(), asks.ask(stop()).unwrap());
        let ids: Vec<u64> = std::iter::from_fn(|| asks.next())
            .map(|(id, _)| id)
            .collect();
        asks.settle(&Event::Error {
            id: Some(ids[1]),
            message: "It isn't running.".into(),
        });
        asks.settle(&Event::Done { id: ids[0] });
        assert_eq!(first.recv().unwrap(), Ok(Value::Null));
        assert_eq!(second.recv().unwrap(), Err("It isn't running.".into()));
    }

    #[test]
    fn nothing_waits_for_a_machine_that_is_away() {
        let asks = Asks::default();
        assert!(asks.ask(stop()).is_err());
        asks.open();
        let told = asks.ask(stop()).unwrap();
        asks.close();
        assert!(told.recv().unwrap().is_err());
        asks.open();
        assert_eq!(asks.next(), None, "an old request isn't sent later");
    }

    #[test]
    fn closing_a_chat_needs_no_answer() {
        let asks = Asks::default();
        asks.open();
        let told = asks
            .ask(Request::CloseChat {
                workspace_id: "a".into(),
            })
            .unwrap();
        assert_eq!(told.recv().unwrap(), Ok(Value::Null));
        assert!(asks.next().is_some());
    }

    #[test]
    fn a_screen_cannot_say_hello_or_pair() {
        assert!(is_allowed(&stop()));
        assert!(!is_allowed(&Request::List));
        assert!(!is_allowed(&Request::Alerts { since: 0 }));
    }
}
