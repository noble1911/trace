//! The terminal agents' conversations a phone has open: each is read from the file its
//! CLI writes, and what the file gains is sent on. Read here rather than pushed, because
//! nothing says when the CLI has written: the desktop's own view polls too.

use std::collections::HashMap;
use std::time::{Duration, Instant};

use crate::claude::transcript::TranscriptItem;
use crate::execution::peer::backend::PhoneBackend;
use crate::execution::peer::phones::chat::{self, Page};
use crate::execution::peer::protocol::Event;

/// How often an open conversation is read again. A read only parses what's new.
const LOOK_EVERY: Duration = Duration::from_secs(1);

/// How far one has been read. No session until there's a file.
#[derive(Default)]
struct Tail {
    session: Option<String>,
    offset: u64,
    /// How many items a fresh start sends.
    limit: usize,
}

#[derive(Default)]
pub struct Tails {
    open: HashMap<String, Tail>,
    looked: Option<Instant>,
}

fn last(items: &[TranscriptItem], limit: usize) -> Page {
    chat::page_to(items, items.len(), limit)
}

fn id_of(item: &TranscriptItem) -> &str {
    match item {
        TranscriptItem::Prompt { id, .. }
        | TranscriptItem::Reply { id, .. }
        | TranscriptItem::ToolCall { id, .. }
        | TranscriptItem::ToolResult { id, .. }
        | TranscriptItem::Command { id, .. }
        | TranscriptItem::Notice { id, .. }
        | TranscriptItem::TurnEnd { id, .. } => id,
    }
}

/// A conversation from its newest items, replacing what the phone holds.
fn afresh(id: Option<u64>, workspace_id: &str, page: Page) -> Event {
    Event::Transcript {
        id,
        workspace_id: workspace_id.to_string(),
        items: page.rows,
        reset: true,
        older: false,
        more: Some(page.more),
    }
}

impl Tails {
    /// Follow a conversation from its last `limit` items. One with no file yet is empty,
    /// and fills in when there is one.
    pub fn open(
        &mut self,
        backend: &dyn PhoneBackend,
        id: Option<u64>,
        workspace_id: String,
        limit: usize,
    ) -> Result<Event, String> {
        let read = backend.transcript(&workspace_id, None, 0)?;
        let mut tail = Tail {
            limit,
            ..Tail::default()
        };
        let mut items = Vec::new();
        if let Some(read) = read {
            tail.session = Some(read.session_id);
            tail.offset = read.offset;
            items = read.items;
        }
        let event = afresh(id, &workspace_id, last(&items, limit));
        self.open.insert(workspace_id, tail);
        Ok(event)
    }

    pub fn close(&mut self, workspace_id: &str) {
        self.open.remove(workspace_id);
    }

    /// What the open conversations have gained, when it's time to look.
    pub fn due(&mut self, backend: &dyn PhoneBackend, now: Instant) -> Vec<Event> {
        let waiting = self
            .looked
            .is_some_and(|at| now.duration_since(at) < LOOK_EVERY);
        if self.open.is_empty() || waiting {
            return Vec::new();
        }
        self.looked = Some(now);
        let mut out = Vec::new();
        for (workspace_id, tail) in &mut self.open {
            // One that can't be read just now is read next time.
            let Ok(Some(read)) =
                backend.transcript(workspace_id, tail.session.as_deref(), tail.offset)
            else {
                continue;
            };
            tail.session = Some(read.session_id);
            tail.offset = read.offset;
            if read.reset {
                let page = last(&read.items, tail.limit);
                out.push(afresh(None, workspace_id, page));
                continue;
            }
            out.extend(
                chat::frames(&read.items)
                    .into_iter()
                    .map(|items| Event::Transcript {
                        id: None,
                        workspace_id: workspace_id.clone(),
                        items,
                        reset: false,
                        older: false,
                        more: None,
                    }),
            );
        }
        out
    }
}

/// The items before `before_id`. None once the conversation has moved on without it.
pub fn before(
    backend: &dyn PhoneBackend,
    id: Option<u64>,
    workspace_id: String,
    before_id: &str,
    limit: usize,
) -> Result<Event, String> {
    let items = backend
        .transcript(&workspace_id, None, 0)?
        .map_or_else(Vec::new, |read| read.items);
    let end = items.iter().position(|i| id_of(i) == before_id);
    let Page { rows, more } = chat::page_to(&items, end.unwrap_or(0), limit);
    Ok(Event::Transcript {
        id,
        workspace_id,
        items: rows,
        reset: false,
        older: true,
        more: Some(more),
    })
}
