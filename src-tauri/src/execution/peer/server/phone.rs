//! What a phone's requests do, and which live events reach it. The rest of the
//! protocol is `handler`'s; a computer that asks for any of this is refused.

use std::collections::{HashMap, HashSet};
use std::time::{Duration, Instant};

use serde_json::Value;

use super::handler::{error, Handler, MAX_TEXT};
use crate::execution::peer::phones::relay::Action;
use crate::execution::peer::protocol::{Event, Request};

/// The most rows one request gets.
const MAX_ROWS: u32 = 400;
/// A reply still being written is sent this often: each revision is the whole text
/// again, and a phone may be on mobile data.
const STREAM_EVERY: Duration = Duration::from_millis(200);

/// What a phone is watching.
#[derive(Default)]
pub struct PhoneView {
    agents: bool,
    alerts: bool,
    chats: HashSet<String>,
    /// The latest revision of each row still being written, by workspace and row id.
    held: HashMap<(String, String), Value>,
    flushed: Option<Instant>,
}

/// A row whose text is still arriving.
fn is_streaming(row: &Value) -> bool {
    row["body"]["streaming"] == Value::Bool(true)
}

fn row_id(row: &Value) -> String {
    row["id"].as_str().unwrap_or_default().to_string()
}

impl PhoneView {
    /// A live event, if the phone is watching what it's about.
    pub fn live(&mut self, event: Event) -> Option<Event> {
        match event {
            Event::Agents { .. } | Event::Agent { .. } | Event::AgentGone { .. } => {
                self.agents.then_some(event)
            }
            Event::Alert(_) => self.alerts.then_some(event),
            Event::ChatInfo {
                ref workspace_id, ..
            } => self.chats.contains(workspace_id).then_some(event),
            Event::Chat {
                id,
                workspace_id,
                rows,
                reset,
                more,
            } => {
                if !self.chats.contains(&workspace_id) {
                    return None;
                }
                if reset {
                    self.held.retain(|(ws, _), _| *ws != workspace_id);
                }
                let mut now = Vec::new();
                for row in rows {
                    let key = (workspace_id.clone(), row_id(&row));
                    if is_streaming(&row) && !reset {
                        self.held.insert(key, row);
                    } else {
                        self.held.remove(&key);
                        now.push(row);
                    }
                }
                (reset || !now.is_empty()).then_some(Event::Chat {
                    id,
                    workspace_id,
                    rows: now,
                    reset,
                    more,
                })
            }
            _ => None,
        }
    }

    /// The rows held back, once it's time to send them.
    pub fn due(&mut self, now: Instant) -> Vec<Event> {
        let waiting = self
            .flushed
            .is_some_and(|at| now.duration_since(at) < STREAM_EVERY);
        if self.held.is_empty() || waiting {
            return Vec::new();
        }
        self.flushed = Some(now);
        self.held
            .drain()
            .map(|((workspace_id, _), row)| Event::Chat {
                id: None,
                workspace_id,
                rows: vec![row],
                reset: false,
                more: None,
            })
            .collect()
    }

    fn close(&mut self, workspace_id: &str) {
        self.chats.remove(workspace_id);
        self.held.retain(|(ws, _), _| ws != workspace_id);
    }
}

impl Handler {
    /// A request only a phone may make.
    pub(super) fn phone_request(&mut self, id: Option<u64>, request: Request) -> Vec<Event> {
        let Some(view) = self.phone.as_mut() else {
            return vec![error(
                id,
                "Only a phone paired with this trace can do that.",
            )];
        };
        match request {
            Request::Agents => {
                view.agents = true;
                // Before the window's first list there's nothing to say; it follows.
                self.backend
                    .agents()
                    .map(|agents| Event::Agents { agents })
                    .into_iter()
                    .collect()
            }
            Request::Alerts { since } => {
                view.alerts = true;
                let missed = self.backend.missed_alerts(since);
                missed.into_iter().map(Event::Alert).collect()
            }
            Request::OpenChat {
                workspace_id,
                limit,
            } => {
                // Following starts before the read, so no row falls between the two.
                view.chats.insert(workspace_id.clone());
                let info = self.backend.chat_info(&workspace_id);
                let mut out = self.chat(id, workspace_id.clone(), None, limit);
                out.extend(info.map(|info| Event::ChatInfo { workspace_id, info }));
                out
            }
            Request::ChatBefore {
                workspace_id,
                before_seq,
                limit,
            } => self.chat(id, workspace_id, Some(before_seq), limit),
            Request::CloseChat { workspace_id } => {
                view.close(&workspace_id);
                Vec::new()
            }
            Request::Send { workspace_id, text } => {
                if text.len() > MAX_TEXT {
                    return vec![error(id, "That message is too long.")];
                }
                if text.trim().is_empty() {
                    return vec![error(id, "Nothing to send.")];
                }
                self.act(id, workspace_id, Action::Send { text })
            }
            Request::Answer {
                workspace_id,
                request_id,
                answer,
            } => self.act(id, workspace_id, Action::Answer { request_id, answer }),
            Request::Choose {
                workspace_id,
                ask_id,
                choice,
            } => self.act(id, workspace_id, Action::Choose { ask_id, choice }),
            Request::Interrupt { workspace_id } => self.act(id, workspace_id, Action::Interrupt),
            Request::Start { workspace_id } => self.act(id, workspace_id, Action::Start),
            Request::Stop { workspace_id } => self.act(id, workspace_id, Action::Stop),
            Request::NewSession { ref prompt, .. } if prompt.len() > MAX_TEXT => {
                vec![error(id, "That task is too long.")]
            }
            request => match Action::of(request) {
                Ok(action) => self.act(id, String::new(), action),
                Err(_) => vec![error(id, "Not a request this trace serves.")],
            },
        }
    }

    fn chat(
        &self,
        id: Option<u64>,
        workspace_id: String,
        before: Option<u64>,
        limit: u32,
    ) -> Vec<Event> {
        let limit = limit.clamp(1, MAX_ROWS) as usize;
        match self.backend.chat(&workspace_id, before, limit) {
            Ok(page) => vec![Event::Chat {
                id,
                workspace_id,
                rows: page.rows,
                reset: before.is_none(),
                more: Some(page.more),
            }],
            Err(e) => vec![error(id, e)],
        }
    }

    /// On its own thread: a start can take a while, and events must keep flowing.
    fn act(&self, id: Option<u64>, workspace_id: String, action: Action) -> Vec<Event> {
        let backend = self.backend.clone();
        let late = self.late.clone();
        std::thread::spawn(move || {
            let reply = match backend.act(&workspace_id, action) {
                Ok(Value::Null) => id.map(|id| Event::Done { id }),
                Ok(data) => id.map(|id| Event::Reply { id, data }),
                Err(e) => Some(error(id, e)),
            };
            if let Some(reply) = reply {
                let _ = late.send(reply);
            }
        });
        Vec::new()
    }

    /// Rows held back until now.
    pub fn due(&mut self) -> Vec<Event> {
        self.phone
            .as_mut()
            .map_or_else(Vec::new, |v| v.due(Instant::now()))
    }
}

#[cfg(test)]
#[path = "phone_tests.rs"]
mod tests;
