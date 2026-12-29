//! Asking this trace's window to act on an agent for a phone. Starting, messaging and
//! answering already live there (the same functions its own buttons use), so a phone's
//! action goes through them and has every effect a click would.

use std::collections::HashMap;
use std::sync::mpsc::{channel, Sender};
use std::time::Duration;

use parking_lot::Mutex;
use serde::Serialize;
use serde_json::Value;

use crate::execution::peer::protocol::Request;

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
    Send {
        text: String,
        /// Files on this computer to go with it: the phone's photos, saved.
        attachments: Vec<String>,
    },
    Answer {
        request_id: String,
        answer: Value,
    },
    Choose {
        ask_id: String,
        choice: String,
    },
    Interrupt,
    Start,
    Stop,
    // About no agent in particular: asked with an empty workspace.
    Places,
    NewSession {
        repo: Option<String>,
        agent: Option<String>,
        prompt: String,
    },
    Boards,
    Board {
        board: String,
    },
    Card {
        board: String,
        key: String,
    },
    MoveCard {
        board: String,
        key: String,
        column: String,
    },
    StartCard {
        board: String,
        key: String,
        repo: Option<String>,
    },
    AddCard {
        board: String,
        column: String,
        title: String,
        detail: String,
    },
}

impl Action {
    /// What a request asks the window for, when it's about no agent in particular.
    /// Any other request comes back.
    pub fn of(request: Request) -> Result<Self, Request> {
        Ok(match request {
            Request::Places => Self::Places,
            Request::NewSession {
                repo,
                agent,
                prompt,
            } => Self::NewSession {
                repo,
                agent,
                prompt,
            },
            Request::Boards => Self::Boards,
            Request::Board { board } => Self::Board { board },
            Request::Card { board, key } => Self::Card { board, key },
            Request::MoveCard { board, key, column } => Self::MoveCard { board, key, column },
            Request::StartCard { board, key, repo } => Self::StartCard { board, key, repo },
            Request::AddCard {
                board,
                column,
                title,
                detail,
            } => Self::AddCard {
                board,
                column,
                title,
                detail,
            },
            other => return Err(other),
        })
    }
}

/// `phone-action`'s payload.
#[derive(Serialize, Clone, Debug)]
#[serde(rename_all = "camelCase")]
pub struct Asked {
    pub id: String,
    /// The phone's name, for the activity log.
    pub phone: String,
    pub workspace_id: String,
    pub action: Action,
}

/// What the window answered: null when there was nothing to say but that it worked.
type Outcome = Result<Value, String>;

/// Actions waiting on the window.
#[derive(Default)]
pub struct Relay(Mutex<HashMap<String, Sender<Outcome>>>);

impl Relay {
    /// Hand `action` to the window with `emit`, and wait for how it went. Blocking.
    pub fn ask(
        &self,
        phone: &str,
        workspace_id: &str,
        action: Action,
        emit: impl FnOnce(Asked) -> Result<(), String>,
    ) -> Outcome {
        self.ask_within(ANSWER_WITHIN, phone, workspace_id, action, emit)
    }

    fn ask_within(
        &self,
        wait: Duration,
        phone: &str,
        workspace_id: &str,
        action: Action,
        emit: impl FnOnce(Asked) -> Result<(), String>,
    ) -> Outcome {
        let id = crate::helpers::new_id();
        let (tx, rx) = channel();
        self.0.lock().insert(id.clone(), tx);
        let outcome = emit(Asked {
            id: id.clone(),
            phone: phone.to_string(),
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
    pub fn resolve(&self, id: &str, error: Option<String>, data: Value) {
        let waiting = self.0.lock().remove(id);
        if let Some(tx) = waiting {
            let _ = tx.send(error.map_or(Ok(data), Err));
        }
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    use serde_json::json;

    #[test]
    fn the_windows_answer_comes_back_to_whoever_asked() {
        let relay = Relay::default();
        let ok = relay.ask("Pixel", "w", Action::Start, |asked| {
            assert_eq!((&*asked.phone, &*asked.workspace_id), ("Pixel", "w"));
            relay.resolve(&asked.id, None, json!({ "a": 1 }));
            Ok(())
        });
        assert_eq!(ok, Ok(json!({ "a": 1 })));
        let failed = relay.ask("Pixel", "w", Action::Stop, |asked| {
            relay.resolve(&asked.id, Some("It didn't stop.".into()), Value::Null);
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
            .ask_within(wait, "Pixel", "w", Action::Interrupt, |_| Ok(()))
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
