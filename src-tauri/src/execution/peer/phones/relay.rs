//! Asking this trace's window to act on an agent for a phone. Starting, messaging and
//! answering already live there (the same functions its own buttons use), so a phone's
//! action goes through them and has every effect a click would.

use std::collections::HashMap;
use std::sync::mpsc::{channel, Sender};
use std::time::Duration;

use parking_lot::Mutex;
use serde::Serialize;
use serde_json::Value;

/// A start can make a worktree first.
const ANSWER_WITHIN: Duration = Duration::from_secs(120);

/// What a phone asked for. `PhoneAction` in `src/ipc/phones.ts`.
#[derive(Serialize, Clone, Debug, PartialEq, Eq)]
#[serde(
    tag = "kind",
    rename_all = "camelCase",
    rename_all_fields = "camelCase"
)]
pub enum Action {
    Send { text: String },
    Answer { request_id: String, answer: Value },
    Choose { ask_id: String, choice: String },
    Interrupt,
    Start,
    Stop,
}

/// `phone-action`'s payload.
#[derive(Serialize, Clone, Debug)]
#[serde(rename_all = "camelCase")]
pub struct Asked {
    pub id: String,
    pub workspace_id: String,
    pub action: Action,
}

type Outcome = Result<(), String>;

/// Actions waiting on the window.
#[derive(Default)]
pub struct Relay(Mutex<HashMap<String, Sender<Outcome>>>);

impl Relay {
    /// Hand `action` to the window with `emit`, and wait for how it went. Blocking.
    pub fn ask(
        &self,
        workspace_id: &str,
        action: Action,
        emit: impl FnOnce(Asked) -> Outcome,
    ) -> Outcome {
        self.ask_within(ANSWER_WITHIN, workspace_id, action, emit)
    }

    fn ask_within(
        &self,
        wait: Duration,
        workspace_id: &str,
        action: Action,
        emit: impl FnOnce(Asked) -> Outcome,
    ) -> Outcome {
        let id = crate::helpers::new_id();
        let (tx, rx) = channel();
        self.0.lock().insert(id.clone(), tx);
        let outcome = emit(Asked {
            id: id.clone(),
            workspace_id: workspace_id.to_string(),
            action,
        })
        .and_then(|()| {
            rx.recv_timeout(wait).unwrap_or_else(|_| {
                Err("trace didn't answer on that computer. Is its window open?".to_string())
            })
        });
        self.0.lock().remove(&id);
        outcome
    }

    /// The window's answer.
    pub fn resolve(&self, id: &str, error: Option<String>) {
        let waiting = self.0.lock().remove(id);
        if let Some(tx) = waiting {
            let _ = tx.send(error.map_or(Ok(()), Err));
        }
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn the_windows_answer_comes_back_to_whoever_asked() {
        let relay = Relay::default();
        let ok = relay.ask("w", Action::Start, |asked| {
            assert_eq!(asked.workspace_id, "w");
            relay.resolve(&asked.id, None);
            Ok(())
        });
        assert_eq!(ok, Ok(()));
        let failed = relay.ask("w", Action::Stop, |asked| {
            relay.resolve(&asked.id, Some("It didn't stop.".into()));
            Ok(())
        });
        assert_eq!(failed, Err("It didn't stop.".into()));
        assert!(relay.0.lock().is_empty());
    }

    #[test]
    fn a_window_that_never_answers_is_an_error_and_leaves_nothing() {
        let relay = Relay::default();
        let wait = Duration::from_millis(10);
        assert!(relay
            .ask_within(wait, "w", Action::Interrupt, |_| Ok(()))
            .is_err());
        assert!(relay.0.lock().is_empty());
    }

    #[test]
    fn an_action_reads_as_the_renderer_expects() {
        let json = serde_json::to_value(Action::Choose {
            ask_id: "a".into(),
            choice: "Allow once".into(),
        })
        .expect("writes");
        assert_eq!(json["kind"], "choose");
        assert_eq!(json["askId"], "a");
    }
}
