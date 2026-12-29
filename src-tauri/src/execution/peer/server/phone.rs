//! What a phone's requests do, and which live events reach it. The rest of the
//! protocol is `handler`'s; a computer that asks for any of this is refused.

use std::collections::{HashMap, HashSet};
use std::sync::Arc;
use std::time::{Duration, Instant};

use serde_json::Value;

use super::handler::{error, Handler, MAX_TEXT};
use super::tails::{self, Tails};
use crate::execution::peer::backend::Backend;
use crate::execution::peer::phones::photos::Waiting;
use crate::execution::peer::phones::relay::Action;
use crate::execution::peer::protocol::{Event, Request};

/// The most rows one request gets.
const MAX_ROWS: u32 = 400;
/// A reply still being written is sent this often: each revision is the whole text
/// again, and a phone may be on mobile data.
const STREAM_EVERY: Duration = Duration::from_millis(200);
/// Keys pressed in one terminal go in the activity log once in this long, not each.
const TYPING_FOR: Duration = Duration::from_secs(10 * 60);

/// What a phone is watching.
#[derive(Default)]
pub struct PhoneView {
    /// Which phone this is.
    id: String,
    /// Its photos, until the message they go with.
    photos: Waiting,
    /// When it last began typing in each terminal, as far as the activity log says.
    typing: HashMap<String, Instant>,
    agents: bool,
    alerts: bool,
    chats: HashSet<String>,
    /// The latest revision of each row still being written, by workspace and row id.
    held: HashMap<(String, String), Value>,
    flushed: Option<Instant>,
    /// Terminal agents' conversations.
    tails: Tails,
}

/// A row whose text is still arriving.
fn is_streaming(row: &Value) -> bool {
    row["body"]["streaming"] == Value::Bool(true)
}

fn row_id(row: &Value) -> String {
    row["id"].as_str().unwrap_or_default().to_string()
}

impl PhoneView {
    pub fn new(id: &str) -> Self {
        PhoneView {
            id: id.to_string(),
            ..PhoneView::default()
        }
    }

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
            Request::OpenTranscript {
                workspace_id,
                limit,
            } => {
                let limit = limit.clamp(1, MAX_ROWS) as usize;
                let opened = view.tails.open(&*self.backend, id, workspace_id, limit);
                vec![opened.unwrap_or_else(|e| error(id, e))]
            }
            Request::TranscriptBefore {
                workspace_id,
                before_id,
                limit,
            } => {
                let limit = limit.clamp(1, MAX_ROWS) as usize;
                let page = tails::before(&*self.backend, id, workspace_id, &before_id, limit);
                vec![page.unwrap_or_else(|e| error(id, e))]
            }
            Request::CloseTranscript { workspace_id } => {
                view.tails.close(&workspace_id);
                Vec::new()
            }
            Request::Photo {
                workspace_id,
                photo_id,
                data,
            } => match view
                .photos
                .add(workspace_id, photo_id, &data, Instant::now())
            {
                Ok(()) => id.map(|id| Event::Done { id }).into_iter().collect(),
                Err(e) => vec![error(id, e)],
            },
            Request::Send {
                workspace_id,
                text,
                photos,
            } => {
                if text.len() > MAX_TEXT {
                    return vec![error(id, "That message is too long.")];
                }
                if text.trim().is_empty() && photos.is_empty() {
                    return vec![error(id, "Nothing to send.")];
                }
                let photos = match view.photos.take(&workspace_id, &photos, Instant::now()) {
                    Ok(photos) => photos,
                    Err(e) => return vec![error(id, e)],
                };
                self.later(id, move |backend, phone| {
                    let attachments = photos
                        .iter()
                        .zip(1..)
                        .map(|(photo, n)| backend.save_photo(photo, n))
                        .collect::<Result<_, _>>()?;
                    backend.act(phone, &workspace_id, Action::Send { text, attachments })
                })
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

    /// Keys went to a terminal. A computer's own client isn't noted, as at its keyboard.
    pub(super) fn note_typing(&mut self, workspace_id: &str) {
        let Some(view) = self.phone.as_mut() else {
            return;
        };
        let now = Instant::now();
        let last = view.typing.get(workspace_id);
        if last.is_some_and(|at| now.duration_since(*at) < TYPING_FOR) {
            return;
        }
        view.typing.insert(workspace_id.to_string(), now);
        self.backend.typed(&view.id, workspace_id);
    }

    fn act(&self, id: Option<u64>, workspace_id: String, action: Action) -> Vec<Event> {
        self.later(id, move |backend, phone| {
            backend.act(phone, &workspace_id, action)
        })
    }

    /// On its own thread: a start can take a while, and events must keep flowing.
    fn later(
        &self,
        id: Option<u64>,
        run: impl FnOnce(&Arc<dyn Backend>, &str) -> Result<Value, String> + Send + 'static,
    ) -> Vec<Event> {
        let backend = self.backend.clone();
        let late = self.late.clone();
        let phone = self.phone.as_ref().map(|v| v.id.clone());
        std::thread::spawn(move || {
            let reply = match run(&backend, &phone.unwrap_or_default()) {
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

    /// Rows held back until now, and what the open transcripts have gained.
    pub fn due(&mut self) -> Vec<Event> {
        let Some(view) = self.phone.as_mut() else {
            return Vec::new();
        };
        let now = Instant::now();
        view.photos.expire(now);
        let mut out = view.due(now);
        out.extend(view.tails.due(&*self.backend, now));
        out
    }
}

#[cfg(test)]
#[path = "phone_tests.rs"]
mod tests;
